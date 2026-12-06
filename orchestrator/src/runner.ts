// Runs one agent session with the Claude Agent SDK and enforces:
// - automatic context handoff once the session reaches the configured share of its context window,
// - write scopes (reviewers cannot touch code, implementers stay in their half of the repo),
// - no git mutations and no reading/writing secrets,
// - artifact validation before the agent is allowed to stop.

import { existsSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import {
  query,
  type HookCallback,
  type HookJSONOutput,
  type Options,
  type SDKAssistantMessage,
  type SDKAssistantMessageError,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type { AgentDef } from './agents.ts';
import { scopePath, type WriteScope } from './pipeline.ts';

export interface RunnerConfig {
  /** Share of the context window (percent) at which the session must hand off. */
  handoffAtPercent: number;
  /** Threshold for implementation stages (be, fe): they must read every design artifact before they start. */
  implHandoffAtPercent: number;
  /** Fixed context window in tokens to measure against; otherwise the SDK's own context_usage is used. */
  contextWindowTokens?: number;
  /** Assistant turns allowed after the handoff request before the session is interrupted. */
  handoffGraceTurns: number;
  maxTurns: number;
  model?: string;
  allowedBash: string[];
}

export interface SessionRequest {
  repoRoot: string;
  feature: string;
  agent: AgentDef;
  writeScope: WriteScope[];
  systemAppend: string;
  prompt: string;
  /** Where this session must write its handoff if it runs out of context budget. */
  handoffPath: string;
  /** Returns the artifact's validation errors ([] = finished and valid). */
  validate: () => string[];
  maxBudgetUsd?: number;
  log: (event: string, data?: Record<string, unknown>) => void;
}

export interface SessionResult {
  sessionId: string;
  endedBy: 'completed' | 'handoff' | 'error';
  contextPercent: number;
  costUsd: number;
  error?: string;
  /** Set when the Claude account stopped the session (usage limit, auth, billing): retrying cannot help. */
  accountError?: string;
}

const DEFAULT_WINDOW = 200_000;
const GIT_MUTATION = /\bgit\s+(commit|push|reset|checkout|switch|rebase|merge|stash|clean|tag|branch\s+-[dDmM]|remote|config)\b/;
const SECRET_PATH = /(^|\/)\.env(\.(?!example$)[^/]*)?$|\.pem$|(^|\/)config\/jwt\//;
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READONLY_TOOLS = new Set(['Read', 'Grep', 'Glob']);

/** Absolute roots an agent may write inside; a file scope (README.md) matches only that file. */
function scopeRoots(repoRoot: string, feature: string, scopes: WriteScope[]): string[] {
  return scopes.map((s) => resolve(repoRoot, scopePath(s, feature)));
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function filePathOf(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const o = input as Record<string, unknown>;
  const p = o.file_path ?? o.notebook_path ?? o.path;
  return typeof p === 'string' ? p : undefined;
}

export function contextPercent(msg: SDKAssistantMessage, windowTokens?: number): number {
  const u = msg.message.usage;
  const used =
    (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0);
  if (windowTokens) return Math.round((used / windowTokens) * 100);
  if (msg.context_usage) return msg.context_usage.percentage;
  return Math.round((used / DEFAULT_WINDOW) * 100);
}

/** Account-level errors that another session cannot fix; transient ones (overloaded, server_error) are not here. */
const ACCOUNT_ERRORS = new Set<SDKAssistantMessageError>([
  'rate_limit',
  'authentication_failed',
  'billing_error',
  'account_on_hold',
  'oauth_org_not_allowed',
  'verification_required',
]);

/** "rate_limit: You've hit your 5-hour limit · resets 8:40pm" for an account-level error message, else undefined. */
export function accountError(msg: SDKAssistantMessage): string | undefined {
  if (!msg.error || !ACCOUNT_ERRORS.has(msg.error)) return undefined;
  const text = msg.message.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join(' ')
    .trim();
  return `${msg.error}: ${text || 'no details'}`;
}

export function handoffInstruction(handoffPath: string, percent: number): string {
  return [
    `CONTEXT HANDOFF REQUIRED: this session has used ~${percent}% of its context window.`,
    'Stop the current task now. Do not start new work and do not change code.',
    `Write the handoff file ${handoffPath} (follow .claude/skills/handoff/SKILL.md) with these sections:`,
    '1. Project goal  2. Current implementation state  3. Completed tasks  4. Changed files',
    '5. Important technical decisions  6. Known bugs  7. Next tasks  8. Exact place where work was interrupted.',
    'Be specific enough that a new session can continue without this conversation. Then end your turn.',
  ].join('\n');
}

/**
 * How a session ended. A session told to hand off that wrote its handoff ended by handoff even
 * when its artifact validates: it stopped mid-task, and the artifact may be a half-updated copy
 * of an earlier version (still marked DONE). A fresh session continues from the handoff.
 */
export function sessionOutcome(s: { handoffWritten: boolean; finished: boolean; error: boolean }): SessionResult['endedBy'] {
  if (s.handoffWritten) return 'handoff';
  if (s.finished) return 'completed';
  return s.error ? 'error' : 'completed';
}

export async function runSession(req: SessionRequest, cfg: RunnerConfig): Promise<SessionResult> {
  const roots = scopeRoots(req.repoRoot, req.feature, req.writeScope);
  // handoffPath is relative to the repo root, like the paths agents write to (not to process.cwd()).
  const handoffAbs = resolve(req.repoRoot, req.handoffPath);
  // A handoff counts only if this session wrote it: a file left by an earlier run must not end
  // the session early or turn an unfinished stage into a finished one.
  const sessionStartMs = Date.now();
  const handoffWritten = (): boolean => existsSync(handoffAbs) && statSync(handoffAbs).mtimeMs >= sessionStartMs;

  let sessionId = '';
  let percent = 0;
  let handoffRequested = false;
  let handoffNotified = false;
  let turnsSinceRequest = 0;
  // One model response arrives as several assistant messages (one per content block, e.g. a batch
  // of parallel tool calls) that share an id: the handoff grace counts responses, not blocks.
  let lastResponseId = '';
  let stopBlocks = 0;
  let costUsd = 0;
  let resultError: string | undefined;
  let accountBlock: string | undefined;

  const preToolUse: HookCallback = async (input): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const deny = (reason: string): HookJSONOutput => {
      req.log('tool-denied', { tool: input.tool_name, reason });
      return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
    };
    const path = filePathOf(input.tool_input);
    const abs = path ? resolve(req.repoRoot, path) : undefined;

    if (handoffRequested) {
      const writingHandoff = WRITE_TOOLS.has(input.tool_name) && abs === handoffAbs;
      if (!writingHandoff && !READONLY_TOOLS.has(input.tool_name)) {
        return deny(`This ${input.tool_name} call was NOT run.\n${handoffInstruction(req.handoffPath, percent)}`);
      }
    }
    if (abs && SECRET_PATH.test(relative(req.repoRoot, abs))) {
      return deny('Secrets (.env, *.pem, config/jwt/) are off-limits to agents.');
    }
    if (WRITE_TOOLS.has(input.tool_name)) {
      if (!abs) return deny('Write tools need a file path.');
      if (abs !== handoffAbs && !roots.some((r) => isInside(r, abs))) {
        return deny(`${req.agent.name} may only write inside: ${roots.map((r) => relative(req.repoRoot, r)).join(', ')}.`);
      }
    }
    if (input.tool_name === 'Bash') {
      const cmd = String((input.tool_input as Record<string, unknown>)?.command ?? '');
      if (GIT_MUTATION.test(cmd)) return deny('The orchestrator owns git: do not commit, push, or switch branches.');
    }
    return {};
  };

  const postToolUse: HookCallback = async (input): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== 'PostToolUse' || !handoffRequested || handoffNotified) return {};
    handoffNotified = true;
    return {
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: handoffInstruction(req.handoffPath, percent) },
    };
  };

  const stop: HookCallback = async (input): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== 'Stop') return {};
    const errors = req.validate();
    if (errors.length === 0) return {};
    if (handoffRequested) {
      if (handoffWritten() || stopBlocks >= 3) return {};
      stopBlocks++;
      return { decision: 'block', reason: handoffInstruction(req.handoffPath, percent) };
    }
    if (stopBlocks >= 2) return {};
    stopBlocks++;
    req.log('stop-blocked', { errors });
    return {
      decision: 'block',
      reason: `Your artifact is not finished. Fix these problems before stopping:\n- ${errors.join('\n- ')}`,
    };
  };

  let closeInput: () => void = () => {};
  const inputClosed = new Promise<void>((r) => (closeInput = r));
  async function* input(): AsyncGenerator<SDKUserMessage> {
    yield { type: 'user', message: { role: 'user', content: req.prompt }, parent_tool_use_id: null };
    await inputClosed; // streaming input mode keeps interrupt() available
  }

  const options: Options = {
    cwd: req.repoRoot,
    tools: req.agent.tools,
    allowedTools: ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'MultiEdit', ...cfg.allowedBash.map((c) => `Bash(${c})`)],
    permissionMode: 'dontAsk',
    settingSources: ['project'],
    systemPrompt: { type: 'preset', preset: 'claude_code', append: req.systemAppend },
    maxTurns: cfg.maxTurns,
    model: cfg.model ?? req.agent.model, // --model / AISPENSE_MODEL overrides the agent's own model
    hooks: {
      PreToolUse: [{ hooks: [preToolUse] }],
      PostToolUse: [{ hooks: [postToolUse] }],
      Stop: [{ hooks: [stop] }],
    },
  };
  if (req.maxBudgetUsd !== undefined) options.maxBudgetUsd = req.maxBudgetUsd;

  const q = query({ prompt: input(), options });
  try {
    for await (const msg of q) {
      if (msg.type === 'system' && msg.subtype === 'init') {
        sessionId = msg.session_id;
        req.log('session-start', { sessionId });
      } else if (msg.type === 'assistant' && msg.parent_tool_use_id === null) {
        accountBlock ??= accountError(msg);
        percent = contextPercent(msg, cfg.contextWindowTokens);
        const newResponse = msg.message.id !== lastResponseId;
        lastResponseId = msg.message.id;
        if (!handoffRequested && percent >= cfg.handoffAtPercent) {
          handoffRequested = true;
          req.log('handoff-requested', { percent, handoffPath: req.handoffPath });
        } else if (handoffRequested && newResponse && ++turnsSinceRequest > cfg.handoffGraceTurns && !handoffWritten()) {
          req.log('handoff-timeout', { percent });
          await q.interrupt();
        }
      } else if (msg.type === 'result') {
        costUsd = msg.total_cost_usd;
        if (msg.subtype !== 'success') resultError = `${msg.subtype}: ${msg.errors.join('; ')}`;
        break;
      }
    }
  } catch (err) {
    resultError = err instanceof Error ? err.message : String(err);
  } finally {
    closeInput();
    q.close();
  }

  const endedBy = sessionOutcome({
    handoffWritten: handoffRequested && handoffWritten(),
    finished: req.validate().length === 0,
    error: resultError !== undefined,
  });
  req.log('session-end', { sessionId, endedBy, percent, costUsd, error: resultError, accountError: accountBlock });
  return { sessionId, endedBy, contextPercent: percent, costUsd, error: resultError, accountError: accountBlock };
}
