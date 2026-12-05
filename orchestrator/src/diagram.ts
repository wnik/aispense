// Renders the README architecture diagram (Mermaid) to an SVG image shown in README.md.
// The Mermaid block stays the source of truth; the image is regenerated from it.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readmeDiagram } from './artifacts.ts';

/** Repository-relative path of the rendered diagram. */
export const DIAGRAM_IMAGE = 'docs/architecture.svg';
const MERMAID_CLI = '@mermaid-js/mermaid-cli@12.2.0';

/** Renders README.md's Mermaid diagram to DIAGRAM_IMAGE. Returns errors; empty on success. */
export function renderReadmeDiagram(repoRoot: string): string[] {
  const readme = join(repoRoot, 'README.md');
  const diagram = readmeDiagram(existsSync(readme) ? readFileSync(readme, 'utf8') : '');
  if ('error' in diagram) return [diagram.error];

  const tmp = mkdtempSync(join(tmpdir(), 'aispense-diagram-'));
  try {
    const input = join(tmp, 'architecture.mmd');
    const output = join(repoRoot, DIAGRAM_IMAGE);
    writeFileSync(input, diagram.source);
    mkdirSync(dirname(output), { recursive: true });
    execFileSync('npx', ['-y', MERMAID_CLI, '-i', input, '-o', output, '-b', 'white'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return [];
  } catch (e) {
    // Keep mermaid's message (e.g. "Parse error on line 2: …") and drop the stack trace after it.
    const lines = ((e as { stderr?: string }).stderr || String(e)).trim().split('\n');
    const stack = lines.findIndex((l) => /^\s*at |\(\S+:\d+:\d+\)$/.test(l));
    const detail = lines.slice(0, stack === -1 ? 8 : Math.min(stack, 8)).join('\n');
    return [`The Mermaid diagram in README.md could not be rendered to ${DIAGRAM_IMAGE}; fix its syntax:\n${detail}`];
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
