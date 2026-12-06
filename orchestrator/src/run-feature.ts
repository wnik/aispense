#!/usr/bin/env node
// aispense orchestrator: drives research → … → docs as a deterministic state machine.
//
//   npm run feature -- <feature> --task "<description>" [--repo-context "<text>"] [--auto] [--commit] [--max-cost 50]
//   npm run feature -- <feature> --resume [--approve | --revise "<changes>" [--from <stage>]] [--reset-limits]
//   npm run feature -- <feature> --status
//
// Exit codes: 0 done, 1 halted or error, 2 waiting for a human (approval or answers).

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadAgent } from './agents.ts';
import {
  contractFor,
  evidenceErrors,
  matrixErrors,
  outcomeOf,
  readmeDiagramErrors,
  sectionBody,
  validateArtifact,
  type ArtifactMeta,
} from './artifacts.ts';
import { renderReadmeDiagram } from './diagram.ts';
import { commitStage, ensureFeatureBranch } from './git.ts';
import {
  APPROVAL_CHECKPOINTS,
  LAST_DESIGN_STAGE,
  LIMITS,
  handoffLimit,
  handoffLimitExceeded,
  ORDER,
  isStageId,
  pendingCheckpoint,
  route,
  scopePath,
  stage,
  type StageId,
} from './pipeline.ts';
import { runSession, type RunnerConfig } from './runner.ts';
import { featureDir, loadState, newState, saveState, type StageRun, type State } from './state.ts';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');
const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

const DEFAULT_BASH = [
  'docker compose *',
  'composer *',
  'php *',
  'vendor/bin/*',
  'bin/console *',
  'npm *',
  'npx playwright*',
  'git status*',
  'git diff*',
  'git log*',
  'git show*',
  'ls*',
  'mkdir *',
];

function envNumber(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  return n;
}

function runnerConfig(model?: string): RunnerConfig {
  const windowTokens = process.env.AISPENSE_CONTEXT_WINDOW;
  return {
    handoffAtPercent: envNumber('AISPENSE_HANDOFF_AT', 50),
    implHandoffAtPercent: envNumber('AISPENSE_HANDOFF_AT_IMPL', 70),
    contextWindowTokens: windowTokens ? envNumber('AISPENSE_CONTEXT_WINDOW', 0) : undefined,
    handoffGraceTurns: envNumber('AISPENSE_HANDOFF_GRACE_TURNS', 8),
    maxTurns: envNumber('AISPENSE_MAX_TURNS', 300),
    model: model ?? process.env.AISPENSE_MODEL,
    allowedBash: process.env.AISPENSE_ALLOWED_BASH
      ? process.env.AISPENSE_ALLOWED_BASH.split(',').map((s) => s.trim()).filter(Boolean)
      : DEFAULT_BASH,
  };
}

function makeLogger(feature: string) {
  const dir = featureDir(REPO_ROOT, feature);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'orchestrator.log.jsonl');
  return (event: string, data: Record<string, unknown> = {}) => {
    const entry = { ts: new Date().toISOString(), event, ...data };
    appendFileSync(file, JSON.stringify(entry) + '\n');
    const detail = Object.entries(data)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' ');
    console.log(`[${entry.ts.slice(11, 19)}] ${event}${detail ? ' ' + detail : ''}`);
  };
}

/**
 * The human changes the requirements or the design: the run restarts at a design stage (research
 * up to architecture) with the changes as input, every later stage runs again, and the design
 * needs approval again. The task records the change so every later agent sees it.
 */
function reviseFrom(state: State, from: StageId, changes: string, log: (event: string, data?: Record<string, unknown>) => void): void {
  state.queue = ORDER.slice(ORDER.indexOf(from));
  // Approvals of checkpoints before `from` stand; the restarted stages need approval again.
  state.approved = state.approved.filter((c) => ORDER.indexOf(c) < ORDER.indexOf(from));
  state.pendingHandoff = {};
  state.status = 'running';
  state.task = `${state.task}\n\nChanged by the human reviewer on ${new Date().toISOString().slice(0, 10)}:\n${changes}`;
  appendInput(
    state,
    from,
    [
      'The human reviewer changed the requirements or the design:',
      changes,
      `Revise docs/features/${state.feature}/${stage(from).artifact} so that it covers them (and the README diagram if it changes). Every later stage runs again after your revision.`,
    ].join('\n'),
  );
  log('revision-requested', { from });
}

/** Tells the human what to review at a checkpoint, with the questions the stage left for them. */
function printApprovalRequest(feature: string, checkpoint: StageId): void {
  const artifact = `docs/features/${feature}/${stage(checkpoint).artifact}`;
  const path = join(REPO_ROOT, artifact);
  const questions = existsSync(path) ? sectionBody(readFileSync(path, 'utf8'), 'Questions for the human').trim() : '';
  const what = checkpoint === 'research' ? 'the requirements' : 'the design';
  console.log(`\nReview ${what} in ${artifact}.`);
  if (questions !== '' && questions.toLowerCase() !== 'none') console.log(`\nQuestions for you:\n${questions}`);
  console.log(
    `\nApprove: npm run feature -- ${feature} --resume --approve\nOr ask for changes: npm run feature -- ${feature} --resume --revise "<changes>" [--from <stage>]`,
  );
}

function appendInput(state: State, id: StageId, text: string): void {
  const prev = state.pendingInput[id];
  state.pendingInput[id] = prev ? `${prev}\n\n${text}` : text;
}

function questionsPath(feature: string): string {
  return join(featureDir(REPO_ROOT, feature), 'questions.md');
}

function writeQuestions(state: State, id: StageId, reason: string): void {
  const st = stage(id);
  const body = [
    `# Questions — ${state.feature}`,
    '',
    `- Stage: ${id} (${st.agent})`,
    `- Asked: ${new Date().toISOString()}`,
    `- Context: docs/features/${state.feature}/${st.artifact}`,
    '',
    '## Question',
    '',
    reason,
    '',
    '## Answers',
    '',
    `<!-- Write your answers below, then run: npm run feature -- ${state.feature} --resume -->`,
    '',
  ].join('\n');
  writeFileSync(questionsPath(state.feature), body);
}

function readAnswers(feature: string): string | null {
  const p = questionsPath(feature);
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8');
  const idx = text.indexOf('## Answers');
  if (idx < 0) return null;
  const answers = text.slice(idx + '## Answers'.length).replace(/<!--[\s\S]*?-->/g, '').trim();
  if (!answers) return null;
  const question = text.slice(0, idx).trim();
  renameSync(p, join(featureDir(REPO_ROOT, feature), `questions-answered-${Date.now()}.md`));
  return `${question}\n\n## Answers from the human\n\n${answers}`;
}

function halt(state: State, reason: string, log: ReturnType<typeof makeLogger>): number {
  state.status = 'halted';
  state.haltReason = reason;
  saveState(REPO_ROOT, state);
  log('halted', { reason });
  return 1;
}

interface StageOutcome {
  meta?: ArtifactMeta;
  error?: string;
}

async function runStage(state: State, id: StageId, cfg: RunnerConfig, maxCost: number | undefined, log: ReturnType<typeof makeLogger>): Promise<StageOutcome> {
  const st = stage(id);
  const agent = loadAgent(REPO_ROOT, st.agent);
  const dir = featureDir(REPO_ROOT, state.feature);
  const artifactPath = join(dir, st.artifact);

  // Reuse an unfinished run of the same stage (process restarted mid-stage), so freshness checks still hold.
  const last = state.history.at(-1);
  let run: StageRun;
  if (last && last.stage === id && !last.finishedAt) {
    run = last;
  } else {
    run = { stage: id, agent: st.agent, iteration: state.iteration, startedAt: new Date().toISOString(), sessions: [] };
    state.history.push(run);
  }
  const startMs = Date.parse(run.startedAt);
  const input = state.pendingInput[id];
  saveState(REPO_ROOT, state);

  const validate = (): string[] => {
    if (!existsSync(artifactPath)) return [`${st.artifact} has not been written yet.`];
    if (statSync(artifactPath).mtimeMs < startMs) return [`${st.artifact} was not updated in this run of the ${id} stage.`];
    const text = readFileSync(artifactPath, 'utf8');
    const result = validateArtifact(text, st, state.feature);
    const status = result.meta?.status;
    if (id === 'architecture' && status === 'DONE') {
      const readme = join(REPO_ROOT, 'README.md');
      const diagramErrors = readmeDiagramErrors(existsSync(readme) ? readFileSync(readme, 'utf8') : '');
      if (diagramErrors.length > 0) return [...result.errors, ...diagramErrors];
      return [...result.errors, ...renderReadmeDiagram(REPO_ROOT)];
    }
    if (id === 'matrix' && status === 'DONE') return [...result.errors, ...matrixErrors(text)];
    if (id === 'verify' && status === 'PASS') {
      const docs = dirname(artifactPath);
      const matrix = join(docs, 'correctness-matrix.md');
      const matrixText = existsSync(matrix) ? readFileSync(matrix, 'utf8') : '';
      // A linked folder (e.g. evidence/e2e) exists but has no text; only files are read.
      const read = (p: string) => {
        const file = join(docs, p);
        if (!existsSync(file)) return undefined;
        return statSync(file).isDirectory() ? '' : readFileSync(file, 'utf8');
      };
      return [...result.errors, ...evidenceErrors(text, matrixText, read)];
    }
    return result.errors;
  };

  const rel = (p: string) => relative(REPO_ROOT, p);
  const scopes = st.writeScope.map((s) => scopePath(s, state.feature));
  const systemAppend = [
    agent.prompt,
    '',
    '# Orchestrator runtime (generated)',
    '',
    `- Feature: ${state.feature}`,
    `- Artifact folder: docs/features/${state.feature}/`,
    `- Your artifact: docs/features/${state.feature}/${st.artifact}`,
    `- You may write only inside: ${scopes.join(', ')} (enforced).`,
    '- Git: never commit, push or switch branches. The orchestrator commits after your stage is approved.',
    '- Secrets: .env files, *.pem and config/jwt/ are off-limits (enforced).',
    `- Bash runs without prompts only for: ${cfg.allowedBash.map((c) => `\`${c}\``).join(', ')}. Every part of a compound command must be on that list, so run one command per call: do not chain with \`;\`, \`&&\` or \`|\`, and do not append \`echo "EXIT=$?"\` (the tool already reports a non-zero exit code); write paths out instead of using shell variables such as \`$PWD\`. Use Read, Grep and Glob instead of cat, grep and find. Anything else is denied; deleting files is not possible.`,
    '- Context handoff: the orchestrator measures your context usage. When you are told "CONTEXT HANDOFF REQUIRED", follow that instruction at once.',
    `- Pipeline progress (fix iterations, earlier outcomes): docs/features/${state.feature}/progress.md`,
    '',
    '## Artifact contract',
    '',
    contractFor(st, state.feature),
  ].join('\n');

  let validationRetries = 0;
  let note: string | undefined;
  for (;;) {
    if (maxCost !== undefined && state.totalCostUsd >= maxCost) {
      return { error: `Cost limit reached ($${state.totalCostUsd.toFixed(2)} of $${maxCost}).` };
    }
    // Number past any handoff an earlier run left, so none is overwritten or mistaken for this one.
    let n = (state.handoffCount[id] ?? 0) + 1;
    const handoffFile = (k: number): string => join(dir, 'handoffs', `HANDOFF-${state.feature}-${st.agent}-${String(k).padStart(2, '0')}.md`);
    while (existsSync(handoffFile(n))) n++;
    const handoffPath = handoffFile(n);
    mkdirSync(join(dir, 'handoffs'), { recursive: true });
    const resumeFrom = state.pendingHandoff[id];

    const prompt = [
      `Run the "${id}" stage for feature "${state.feature}".`,
      '',
      '## Task description',
      '',
      state.task,
      state.repoContext ? `\n## Repository context\n\n${state.repoContext}` : '',
      st.kind !== 'doc' ? `\nFix iteration: ${state.iteration} (0 = first implementation).` : '',
      input ? `\n## Input from the orchestrator\n\n${input}` : '',
      resumeFrom
        ? [
            '',
            '## Resume after context handoff',
            '',
            `This stage was handed off by a previous session. Before doing anything else, read ${resumeFrom}.`,
            'Check it against the current artifacts and code; where they disagree, trust the artifacts and the code, and say so in your first message.',
            'Continue from its "Next tasks" and "Exact place where work was interrupted". Do not redo completed tasks.',
          ].join('\n')
        : '',
      note ? `\n## Previous attempt\n\n${note}` : '',
      '',
      `Finish by writing docs/features/${state.feature}/${st.artifact} according to the artifact contract.`,
    ]
      .filter((l) => l !== '')
      .join('\n');

    log('session-begin', { stage: id, agent: st.agent, handoffIn: resumeFrom, iteration: state.iteration });
    const result = await runSession(
      {
        repoRoot: REPO_ROOT,
        feature: state.feature,
        agent,
        writeScope: st.writeScope,
        systemAppend,
        prompt,
        handoffPath: rel(handoffPath),
        validate,
        maxBudgetUsd: maxCost !== undefined ? Math.max(maxCost - state.totalCostUsd, 0.01) : undefined,
        log: (event, data) => log(event, { stage: id, ...data }),
      },
      st.kind === 'impl' ? { ...cfg, handoffAtPercent: cfg.implHandoffAtPercent } : cfg,
    );
    run.sessions.push({ sessionId: result.sessionId, endedBy: result.endedBy, contextPercent: result.contextPercent, costUsd: result.costUsd });
    state.totalCostUsd += result.costUsd;
    if (result.accountError) {
      saveState(REPO_ROOT, state);
      return { error: `The Claude account stopped the session (${result.accountError}). Run --resume once that is resolved, e.g. after the usage limit resets.` };
    }

    if (result.endedBy === 'handoff') {
      state.handoffCount[id] = n;
      state.pendingHandoff[id] = rel(handoffPath);
      saveState(REPO_ROOT, state);
      if (handoffLimitExceeded(run, st.kind)) {
        return { error: `Stage ${id} handed off more than ${handoffLimit(st.kind)} times; it is probably too large for one stage. Inspect the last handoff, then --resume --reset-limits.` };
      }
      continue;
    }
    delete state.pendingHandoff[id];
    saveState(REPO_ROOT, state);

    if (result.error?.startsWith('error_max_budget_usd')) return { error: 'Cost limit reached during the session.' };

    const errors = validate();
    if (errors.length === 0) {
      const meta = validateArtifact(readFileSync(artifactPath, 'utf8'), st, state.feature).meta!;
      delete state.pendingInput[id];
      run.finishedAt = new Date().toISOString();
      run.outcome = meta.status;
      saveState(REPO_ROOT, state);
      return { meta };
    }
    if (++validationRetries > LIMITS.maxValidationRetries) {
      run.finishedAt = new Date().toISOString();
      run.outcome = 'INVALID';
      saveState(REPO_ROOT, state);
      return { error: `${st.artifact} is still invalid after ${LIMITS.maxValidationRetries} retries: ${errors.join(' ')}${result.error ? ` (last session: ${result.error})` : ''}` };
    }
    note = [
      `The previous session ended without a valid ${st.artifact}${result.error ? ` (${result.error})` : ''}. Problems:`,
      ...errors.map((e) => `- ${e}`),
      'Inspect what was already done (artifact, code, git diff) and finish the stage.',
    ].join('\n');
    log('validation-retry', { stage: id, errors });
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      task: { type: 'string' },
      'repo-context': { type: 'string' },
      auto: { type: 'boolean', default: false },
      commit: { type: 'boolean', default: false },
      resume: { type: 'boolean', default: false },
      approve: { type: 'boolean', default: false },
      revise: { type: 'string' },
      from: { type: 'string' },
      'reset-limits': { type: 'boolean', default: false },
      status: { type: 'boolean', default: false },
      'max-cost': { type: 'string' },
      model: { type: 'string' },
    },
  });
  const feature = positionals[0];
  if (!feature || !SLUG.test(feature)) {
    console.error('Usage: npm run feature -- <feature-slug> --task "<description>" | --resume | --status');
    console.error('The slug must be lowercase letters, digits and dashes (e.g. expense-report).');
    return 1;
  }

  if (values.status) {
    const p = join(featureDir(REPO_ROOT, feature), 'progress.md');
    console.log(existsSync(p) ? readFileSync(p, 'utf8') : `No run for ${feature}.`);
    return 0;
  }

  if (values.revise !== undefined && (values.approve || values.revise.trim() === '')) {
    console.error('--revise needs a description of the changes and cannot be combined with --approve.');
    return 1;
  }
  const revisable = ORDER.slice(0, ORDER.indexOf(LAST_DESIGN_STAGE) + 1);
  if (values.from !== undefined && (values.revise === undefined || !isStageId(values.from) || !revisable.includes(values.from))) {
    console.error(`--from goes with --revise and names a design stage: ${revisable.join(', ')}.`);
    return 1;
  }

  const maxCost = values['max-cost'] !== undefined ? Number(values['max-cost']) : undefined;
  if (maxCost !== undefined && !(maxCost > 0)) {
    console.error('--max-cost must be a positive number of USD.');
    return 1;
  }

  let state = loadState(REPO_ROOT, feature);
  if (!state) {
    if (values.resume || !values.task) {
      console.error(`No run for "${feature}" yet. Start one with --task "<description>".`);
      return 1;
    }
    state = newState(feature, values.task, values['repo-context'] ?? '');
  } else if (!values.resume) {
    console.error(`A run for "${feature}" already exists (status: ${state.status}). Use --resume or --status.`);
    return 1;
  }

  const log = makeLogger(feature);
  const cfg = runnerConfig(values.model);

  if (values.revise !== undefined) {
    const from = values.from ?? (state.status === 'awaiting-approval' ? state.awaitingCheckpoint : undefined);
    if (state.status === 'done' || from === undefined || !isStageId(from)) {
      console.error(state.status === 'done' ? `Feature "${feature}" is done; start a new feature instead.` : 'Outside an approval, --revise needs --from <stage>.');
      return 1;
    }
    reviseFrom(state, from, values.revise, log);
  }

  switch (state.status) {
    case 'done':
      console.log(`Feature "${feature}" is already done.`);
      return 0;
    case 'awaiting-approval': {
      const checkpoint = state.awaitingCheckpoint ?? pendingCheckpoint(state.queue[0], state.approved);
      if (!values.approve) {
        if (checkpoint) printApprovalRequest(feature, checkpoint);
        return 2;
      }
      if (checkpoint && !state.approved.includes(checkpoint)) state.approved.push(checkpoint);
      state.awaitingCheckpoint = undefined;
      log('approved', { stage: checkpoint });
      break;
    }
    case 'awaiting-answer': {
      const answers = readAnswers(feature);
      if (!answers) {
        console.log(`Waiting for answers in docs/features/${feature}/questions.md (section "## Answers").`);
        return 2;
      }
      appendInput(state, state.queue[0], answers);
      log('answers-received', { stage: state.queue[0] });
      break;
    }
    case 'halted':
      if (values['reset-limits']) {
        state.iteration = 0;
        state.escalations = 0;
        // An unfinished stage run continues on resume: its earlier handoffs stop counting.
        const last = state.history.at(-1);
        if (last && !last.finishedAt) last.handoffsCountFrom = last.sessions.length;
      }
      break;
  }
  if (values.auto) state.approved = [...APPROVAL_CHECKPOINTS];
  state.status = 'running';
  state.haltReason = undefined;
  saveState(REPO_ROOT, state);

  if (values.commit) log('branch', { branch: ensureFeatureBranch(REPO_ROOT, feature) });

  while (state.queue.length > 0) {
    const id = state.queue[0];

    const checkpoint = pendingCheckpoint(id, state.approved);
    if (checkpoint) {
      state.status = 'awaiting-approval';
      state.awaitingCheckpoint = checkpoint;
      saveState(REPO_ROOT, state);
      log('awaiting-approval', { stage: checkpoint, artifact: `docs/features/${feature}/${stage(checkpoint).artifact}` });
      printApprovalRequest(feature, checkpoint);
      return 2;
    }

    const { meta, error } = await runStage(state, id, cfg, maxCost, log);
    if (error || !meta) return halt(state, error ?? 'unknown error', log);

    const outcome = outcomeOf(meta);
    log('stage-finished', { stage: id, status: meta.status, findings: meta.findings, responsible: meta.responsible });
    if (values.commit && meta.status !== 'BLOCKED' && commitStage(REPO_ROOT, feature, id, state.iteration)) {
      log('committed', { stage: id });
    }
    // A checkpoint stage that ran again needs a fresh approval (unless --auto).
    if (APPROVAL_CHECKPOINTS.includes(id) && meta.status === 'DONE') {
      state.approved = state.approved.filter((c) => c !== id);
      if (values.auto) state.approved.push(id);
    }

    const decision = route(id, outcome, state.queue.slice(1));
    switch (decision.kind) {
      case 'continue':
        state.queue = decision.queue;
        break;
      case 'fix': {
        state.queue = decision.queue;
        state.iteration++;
        if (state.iteration > LIMITS.maxIterations) {
          return halt(state, `Fix loop exceeded ${LIMITS.maxIterations} iterations (last failing gate: ${id}). Inspect the reviews, then --resume --reset-limits.`, log);
        }
        for (const impl of decision.implementers) {
          appendInput(
            state,
            impl,
            [
              `Gate "${id}" FAILED (fix iteration ${state.iteration}).`,
              `Read docs/features/${feature}/${stage(id).artifact} and fix every critical and high finding that concerns the ${impl === 'be' ? 'backend' : 'frontend'}.`,
              `Update docs/features/${feature}/${stage(impl).artifact}: describe the fixes under "## Changed files" and "## Tests".`,
            ].join('\n'),
          );
        }
        log('fix-loop', { gate: id, iteration: state.iteration, implementers: decision.implementers });
        break;
      }
      case 'escalate': {
        state.escalations++;
        if (state.escalations > LIMITS.maxEscalations) {
          state.queue = [id, ...state.queue.slice(1)];
          writeQuestions(state, id, `Automatic escalations are exhausted. Last blocker from ${stage(id).agent}: ${outcome.status === 'BLOCKED' ? outcome.reason : ''}`);
          state.status = 'awaiting-answer';
          saveState(REPO_ROOT, state);
          console.log(`\nAnswer docs/features/${feature}/questions.md, then run: npm run feature -- ${feature} --resume`);
          return 2;
        }
        state.queue = decision.queue;
        appendInput(
          state,
          decision.target,
          `Escalation from ${stage(id).agent} (stage ${id}): ${outcome.status === 'BLOCKED' ? outcome.reason : ''}\nRevise docs/features/${feature}/${stage(decision.target).artifact} to resolve it. All later stages will re-run.`,
        );
        log('escalated', { from: id, to: decision.target });
        break;
      }
      case 'human':
        writeQuestions(state, id, decision.reason);
        state.status = 'awaiting-answer';
        saveState(REPO_ROOT, state);
        log('awaiting-answer', { stage: id });
        console.log(`\nAnswer docs/features/${feature}/questions.md, then run: npm run feature -- ${feature} --resume`);
        return 2;
    }
    saveState(REPO_ROOT, state);
  }

  state.status = 'done';
  saveState(REPO_ROOT, state);
  log('done', { totalCostUsd: Number(state.totalCostUsd.toFixed(2)) });
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
