import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { loadAgent } from '../src/agents.ts';
import { readmeDiagramErrors } from '../src/artifacts.ts';
import { ORDER, STAGES, handoffLimitExceeded, pendingCheckpoint, route, scopePath, type StageId } from '../src/pipeline.ts';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');
const after = (id: StageId) => ORDER.slice(ORDER.indexOf(id) + 1);

test('PASS and DONE continue with the remaining queue', () => {
  assert.deepEqual(route('research', { status: 'DONE' }, after('research')), { kind: 'continue', queue: after('research') });
  assert.deepEqual(route('verify', { status: 'PASS' }, ['docs']), { kind: 'continue', queue: ['docs'] });
});

test('BE review FAIL sends work back to the BE implementer only', () => {
  const d = route('be-review', { status: 'FAIL', responsible: 'be' }, after('be-review'));
  assert.equal(d.kind, 'fix');
  if (d.kind !== 'fix') return;
  assert.deepEqual(d.implementers, ['be']);
  assert.deepEqual(d.queue, ['be', 'be-review', 'fe', 'fe-review', 'security', 'quality-gate', 'verify', 'docs']);
});

test('security FAIL on the backend re-runs BE, its review and every later gate, but not FE', () => {
  const d = route('security', { status: 'FAIL', responsible: 'be' }, after('security'));
  assert.equal(d.kind, 'fix');
  if (d.kind !== 'fix') return;
  assert.deepEqual(d.queue, ['be', 'be-review', 'security', 'quality-gate', 'verify', 'docs']);
});

test('verify FAIL on both sides re-runs both implementers and all gates', () => {
  const d = route('verify', { status: 'FAIL', responsible: 'both' }, ['docs']);
  assert.equal(d.kind, 'fix');
  if (d.kind !== 'fix') return;
  assert.deepEqual(d.implementers, ['be', 'fe']);
  assert.deepEqual(d.queue, ['be', 'be-review', 'fe', 'fe-review', 'security', 'quality-gate', 'verify', 'docs']);
});

test('escalation to an upstream agent re-runs everything from that stage', () => {
  const d = route('be', { status: 'BLOCKED', escalateTo: 'architect', reason: 'contract cannot express pagination' }, after('be'));
  assert.deepEqual(d, { kind: 'escalate', queue: ORDER.slice(ORDER.indexOf('architecture')), target: 'architecture' });
});

test('escalation to self, downstream or a human goes to a human', () => {
  assert.equal(route('architecture', { status: 'BLOCKED', escalateTo: 'architect', reason: 'x'.repeat(12) }, []).kind, 'human');
  assert.equal(route('research', { status: 'BLOCKED', escalateTo: 'planner', reason: 'x'.repeat(12) }, []).kind, 'human');
  assert.equal(route('plan', { status: 'BLOCKED', escalateTo: 'human', reason: 'x'.repeat(12) }, []).kind, 'human');
});

test('a non-gate stage cannot FAIL', () => {
  assert.equal(route('be', { status: 'FAIL', responsible: 'be' }, after('be')).kind, 'human');
});

test('every stage has an agent definition that documents its required sections', () => {
  for (const s of STAGES) {
    const agent = loadAgent(REPO_ROOT, s.agent);
    assert.ok(agent.tools.includes('Write'), `${s.agent} must be able to write its artifact`);
    for (const section of s.sections) {
      assert.ok(agent.prompt.includes(`\`## ${section}\``), `${s.agent}.md must list "## ${section}"`);
    }
    assert.ok(agent.prompt.includes(s.artifact), `${s.agent}.md must name ${s.artifact}`);
  }
});

test('AGENTS.md lists every artifact', () => {
  const agentsMd = readFileSync(join(REPO_ROOT, 'AGENTS.md'), 'utf8');
  for (const s of STAGES) assert.ok(agentsMd.includes(s.artifact), `AGENTS.md must list ${s.artifact}`);
});

test('only the architect may write README.md, and implementers only their half of the repository', () => {
  const writers = (path: string) => STAGES.filter((s) => s.writeScope.some((w) => scopePath(w, 'f') === path)).map((s) => s.agent);
  assert.deepEqual(writers('README.md'), ['architect']);
  assert.deepEqual(writers('backend/'), ['be-implementer']);
  assert.deepEqual(writers('frontend/'), ['fe-implementer']);
  assert.deepEqual(writers('smoke/'), ['be-implementer']);
  assert.deepEqual(writers('docker-compose.e2e.yml'), ['be-implementer']);
});

test('the README contains a valid architecture diagram', () => {
  assert.deepEqual(readmeDiagramErrors(readFileSync(join(REPO_ROOT, 'README.md'), 'utf8')), []);
});

test('the run waits for the requirements approval after research and for the design approval after architecture', () => {
  assert.equal(pendingCheckpoint('research', []), undefined);
  assert.equal(pendingCheckpoint('plan', []), 'research');
  assert.equal(pendingCheckpoint('plan', ['research']), undefined);
  assert.equal(pendingCheckpoint('architecture', ['research']), undefined);
  assert.equal(pendingCheckpoint('be', ['research']), 'architecture');
  assert.equal(pendingCheckpoint('be', ['research', 'architecture']), undefined);
  assert.equal(pendingCheckpoint('be', ['architecture']), 'research');
});

test('implementation stages may hand off 20 times, other stages 6', () => {
  const run = (n: number) => ({ sessions: Array.from({ length: n }, () => ({ endedBy: 'handoff' })) });
  assert.equal(handoffLimitExceeded(run(7), 'doc'), true);
  assert.equal(handoffLimitExceeded(run(7), 'impl'), false);
  assert.equal(handoffLimitExceeded(run(20), 'impl'), false);
  assert.equal(handoffLimitExceeded(run(21), 'impl'), true);
});

test('handoffs before a reset do not count', () => {
  const sessions = Array.from({ length: 7 }, () => ({ endedBy: 'handoff' }));
  assert.equal(handoffLimitExceeded({ sessions, handoffsCountFrom: 7 }, 'doc'), false);
  assert.equal(handoffLimitExceeded({ sessions, handoffsCountFrom: 0 }, 'doc'), true);
});
