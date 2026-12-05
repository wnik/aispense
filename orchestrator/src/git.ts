// Git helpers. Only the orchestrator commits (agents are denied git mutations),
// and only when run with --commit.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DIAGRAM_IMAGE } from './diagram.ts';
import type { StageId } from './pipeline.ts';

function git(repoRoot: string, args: string[]): string {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Switches to feature/<feature> (creating it if needed) so nothing lands on main directly. */
export function ensureFeatureBranch(repoRoot: string, feature: string): string {
  const branch = `feature/${feature}`;
  const current = git(repoRoot, ['symbolic-ref', '--short', 'HEAD']);
  if (current === branch) return branch;
  const exists = git(repoRoot, ['branch', '--list', branch]) !== '';
  git(repoRoot, exists ? ['switch', branch] : ['switch', '-c', branch]);
  return branch;
}

const MESSAGES: Record<StageId, (f: string) => string> = {
  research: (f) => `docs(${f}): add research`,
  plan: (f) => `docs(${f}): add implementation plan`,
  matrix: (f) => `docs(${f}): add correctness matrix`,
  architecture: (f) => `docs(${f}): add architecture`,
  be: (f) => `feat(${f}): implement backend`,
  'be-review': (f) => `docs(${f}): add backend code review`,
  fe: (f) => `feat(${f}): implement frontend`,
  'fe-review': (f) => `docs(${f}): add frontend code review`,
  security: (f) => `docs(${f}): add security review`,
  'quality-gate': (f) => `docs(${f}): add quality gate report`,
  verify: (f) => `docs(${f}): add verification report`,
  docs: (f) => `docs(${f}): add implementation docs`,
};

export function commitStage(repoRoot: string, feature: string, stage: StageId, iteration: number): boolean {
  const paths = [`docs/features/${feature}`, 'backend', 'frontend', 'smoke', 'docker-compose.e2e.yml', 'README.md', DIAGRAM_IMAGE];
  git(repoRoot, ['add', '-A', '--', ...paths.filter((p) => existsSync(join(repoRoot, p)))]);
  const staged = git(repoRoot, ['diff', '--cached', '--name-only']);
  if (!staged) return false;
  let message = MESSAGES[stage](feature);
  if (iteration > 0 && (stage === 'be' || stage === 'fe')) {
    message = `fix(${feature}): address review findings in ${stage === 'be' ? 'backend' : 'frontend'} (iteration ${iteration})`;
  }
  git(repoRoot, ['commit', '-m', message]);
  return true;
}
