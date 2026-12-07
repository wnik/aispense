import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DIAGRAM_END,
  DIAGRAM_START,
  evidenceErrors,
  matrixErrors,
  outcomeOf,
  readmeDiagram,
  readmeDiagramErrors,
  validateArtifact,
} from '../src/artifacts.ts';
import { stage } from '../src/pipeline.ts';

const sections = (names: string[]) => names.map((n, i) => `## ${i + 1}. ${n}\n\nContent for ${n}.\n`).join('\n');

const gateDoc = (front: string, body = sections(stage('security').sections)) =>
  `---\nfeature: expense-report\nstage: security\n${front}\n---\n\n${body}`;

test('a complete gate artifact with PASS is valid', () => {
  const r = validateArtifact(gateDoc('status: PASS\nfindings: { critical: 0, high: 0, medium: 2, low: 1 }'), stage('security'), 'expense-report');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(outcomeOf(r.meta!), { status: 'PASS' });
});

test('PASS with a high finding is rejected', () => {
  const r = validateArtifact(gateDoc('status: PASS\nfindings: { critical: 0, high: 1, medium: 0, low: 0 }'), stage('security'), 'expense-report');
  assert.ok(r.errors.some((e) => e.includes('PASS is not allowed')));
});

test('FAIL requires a responsible side', () => {
  const r = validateArtifact(gateDoc('status: FAIL\nfindings: { critical: 1, high: 0, medium: 0, low: 0 }'), stage('security'), 'expense-report');
  assert.ok(r.errors.some((e) => e.includes('responsible')));
  const ok = validateArtifact(gateDoc('status: FAIL\nresponsible: fe\nfindings: { critical: 1, high: 0, medium: 0, low: 0 }'), stage('security'), 'expense-report');
  assert.deepEqual(outcomeOf(ok.meta!), { status: 'FAIL', responsible: 'fe' });
});

test('missing sections, wrong feature and placeholders are reported', () => {
  const doc = `---\nfeature: other\nstage: plan\nstatus: DONE\n---\n\n## Scope summary\n\nTBD\n`;
  const r = validateArtifact(doc, stage('plan'), 'expense-report');
  assert.ok(r.errors.some((e) => e.includes('"feature"')));
  assert.ok(r.errors.some((e) => e.includes('## Tasks')));
  assert.ok(r.errors.some((e) => e.includes('Placeholder')));
});

test('placeholders inside code are allowed', () => {
  const body = sections(stage('plan').sections) + '\n```php\n// TODO in quoted code\n```\nThe finding mentions `TODO` inline.\n';
  const r = validateArtifact(`---\nfeature: f1\nstage: plan\nstatus: DONE\n---\n${body}`, stage('plan'), 'f1');
  assert.deepEqual(r.errors, []);
});

test('research with open questions must be BLOCKED for a human', () => {
  const body = sections(stage('research').sections);
  const done = validateArtifact(`---\nfeature: f1\nstage: research\nstatus: DONE\nopen_questions: 2\n---\n${body}`, stage('research'), 'f1');
  assert.ok(done.errors.some((e) => e.includes('Open questions remain')));
  const blocked = validateArtifact(
    `---\nfeature: f1\nstage: research\nstatus: BLOCKED\nopen_questions: 2\nescalate_to: human\nblocked_reason: Which currencies must reports support?\n---\npartial`,
    stage('research'),
    'f1',
  );
  assert.deepEqual(blocked.errors, []);
  assert.deepEqual(outcomeOf(blocked.meta!), { status: 'BLOCKED', escalateTo: 'human', reason: 'Which currencies must reports support?' });
});

test('a file without frontmatter is rejected', () => {
  assert.equal(validateArtifact('# research', stage('research'), 'f1').ok, false);
});

test('the README architecture diagram must be one non-empty Mermaid block between the markers', () => {
  const block = (body: string) => `# App\n\n${DIAGRAM_START}\n${body}\n${DIAGRAM_END}\n`;
  assert.deepEqual(readmeDiagramErrors(block('```mermaid\nflowchart LR\n  A --> B\n```')), []);
  assert.equal(readmeDiagramErrors('# App\n').length, 1);
  assert.equal(readmeDiagramErrors(block('```mermaid\n\n```')).length, 1);
  assert.equal(readmeDiagramErrors(block('```text\nA -> B\n```')).length, 1);
  assert.equal(readmeDiagramErrors(`${DIAGRAM_END}\n${DIAGRAM_START}\n`).length, 1);
  assert.equal(readmeDiagramErrors(block('```mermaid\nflowchart LR\n```') + block('```mermaid\nflowchart LR\n```')).length, 1);
});

test('the README architecture diagram must stay high-level', () => {
  const block = (body: string) => `# App\n\n${DIAGRAM_START}\n\`\`\`mermaid\nflowchart TB\n${body}\n\`\`\`\n${DIAGRAM_END}\n`;
  const overview = [
    'user(["User (browser)"])',
    'subgraph API["Backend: Symfony REST API, every context of the system in one box"]',
    '  identity["Identity: users and sign-in"]',
    'end',
    'db[("MySQL")]',
    'user -->|"HTTPS /api"| identity',
    'identity --> db',
  ].join('\n');
  assert.deepEqual(readmeDiagramErrors(block(overview)), []);

  const many = Array.from({ length: 16 }, (_, i) => `n${i}["Node ${i}"]`).join('\n');
  assert.equal(readmeDiagramErrors(block(many)).length, 1);
  assert.equal(readmeDiagramErrors(block(`a["${'x'.repeat(51)}"]`)).length, 1);
  assert.equal(readmeDiagramErrors(block(`a["A"]\nb["B"]\na -->|"${'y'.repeat(26)}"| b`)).length, 1);
});

test('the README architecture diagram source is the Mermaid block between the markers', () => {
  const readme = `# App\n\n${DIAGRAM_START}\n\`\`\`mermaid\nflowchart LR\n  A --> B\n\`\`\`\n${DIAGRAM_END}\n`;
  assert.deepEqual(readmeDiagram(readme), { source: 'flowchart LR\n  A --> B\n' });
  assert.ok('error' in readmeDiagram('# App\n'));
});

const matrix = (rows: string) =>
  `## Matrix\n\n| ID | requirement | priority | component | task | test type | verification criterion |\n|---|---|---|---|---|---|---|\n${rows}\n\n## Gap analysis\n\nNone.\n`;

test('the matrix accepts only tests against the running application', () => {
  assert.deepEqual(
    matrixErrors(matrix('| FR-1 | Sign in | P0 | BE | T-1 | integration | 204 + cookie |\n| FR-2 | Form | P0 | FE | T-2 | E2E | alert shown |')),
    [],
  );
  const errors = matrixErrors(matrix('| FR-1 | Sign in | P0 | BE | T-1 | unit | reducer state |'));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /FR-1: test type "unit" is not allowed/);
  assert.equal(matrixErrors('## Matrix\n\nNo table.\n').length, 1);
});

test('a PASS verification proves every requirement with existing evidence', () => {
  const m = matrix('| FR-1 | Sign in | P0 | BE | T-1 | integration | x |\n| FR-2 | Form | P0 | FE | T-2 | e2e | y |');
  const files = new Map([
    ['evidence/e2e/html/index.html', '<html>'],
    ['evidence/backend-junit.xml', '<testsuites/>'],
    ['evidence/prod-smoke.txt', 'PASS  GET / serves the app\nAll production smoke checks passed.\n'],
  ]);
  const read = (p: string) => files.get(p);
  const smoke = ' — smoke `evidence/prod-smoke.txt`';
  const verification = (lines: string) => `## Test results\n\nok\n\n## Evidence\n\n${lines}\n\n## Decision\n\nPASS\n`;

  const complete = verification(
    `- FR-1 PASS — SessionTest::signingIn… — \`evidence/backend-junit.xml\`\n- FR-2 PASS — users.spec.ts — [report](evidence/e2e/html/index.html)${smoke}`,
  );
  assert.deepEqual(evidenceErrors(complete, m, read), []);

  files.set('evidence/prod-smoke.txt', 'PASS  GET / serves the app\nFAIL  signing in is 204\n');
  assert.ok(evidenceErrors(complete, m, read).some((e) => e.includes('production smoke test failed')));
  files.set('evidence/prod-smoke.txt', 'All production smoke checks passed.\n');

  const missing = evidenceErrors(verification('- FR-1 PASS — `evidence/missing.xml`'), m, read);
  assert.ok(missing.some((e) => e.includes('no PASS line for FR-2')));
  assert.ok(missing.some((e) => e.includes('evidence/missing.xml, which does not exist')));

  assert.ok(evidenceErrors(verification('- FR-1 PASS\n- FR-2 PASS'), m, read).some((e) => e.includes('must link')));
  assert.ok(
    evidenceErrors(verification('- FR-1 PASS `evidence/backend-junit.xml`\n- FR-2 PASS'), m, read).some((e) => e.includes('must link evidence/prod-smoke.txt')),
  );
  assert.ok(evidenceErrors(verification(`- FR-1 FAIL \`evidence/backend-junit.xml\`\n- FR-2 PASS${smoke}`), m, read).some((e) => e.includes('FR-1')));
});
