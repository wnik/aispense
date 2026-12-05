// Loads agent definitions from .claude/agents/<name>.md (Claude Code subagent format),
// so the same files work for manual runs in Claude Code and for the orchestrator.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitFrontmatter } from './artifacts.ts';

export interface AgentDef {
  name: string;
  description: string;
  tools: string[];
  model?: string;
  prompt: string;
}

export function loadAgent(repoRoot: string, name: string): AgentDef {
  const file = join(repoRoot, '.claude', 'agents', `${name}.md`);
  const parts = splitFrontmatter(readFileSync(file, 'utf8'));
  if (!parts || typeof parts.meta !== 'object' || parts.meta === null) {
    throw new Error(`${file}: missing YAML frontmatter`);
  }
  const meta = parts.meta as Record<string, unknown>;
  if (meta.name !== name) throw new Error(`${file}: frontmatter name must be "${name}"`);
  if (typeof meta.tools !== 'string') throw new Error(`${file}: frontmatter "tools" must be a comma-separated list`);
  return {
    name,
    description: String(meta.description ?? ''),
    tools: meta.tools.split(',').map((t) => t.trim()).filter(Boolean),
    model: typeof meta.model === 'string' && meta.model !== 'inherit' ? meta.model : undefined,
    prompt: parts.body.trim(),
  };
}
