// Artifact contract: YAML frontmatter + required sections, and its validation.
// Pure module (parsing/validation take strings), so it can be unit-tested.

import { parse as parseYaml } from 'yaml';
import type { EscalationTarget, Outcome, Responsible, Stage } from './pipeline.ts';

export interface Findings {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface ArtifactMeta {
  feature: string;
  stage: string;
  status: 'DONE' | 'PASS' | 'FAIL' | 'BLOCKED';
  findings?: Findings;
  responsible?: Responsible;
  escalate_to?: EscalationTarget;
  blocked_reason?: string;
  open_questions?: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  meta?: ArtifactMeta;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const PLACEHOLDER = /\b(TODO|TBD|FIXME|XXX)\b|lorem ipsum|<placeholder>|\[\s*fill in[^\]]*\]/i;
const RESPONSIBLE: readonly string[] = ['be', 'fe', 'both'];
const ESCALATE: readonly string[] = ['researcher', 'planner', 'architect', 'human'];

export function splitFrontmatter(text: string): { meta: unknown; body: string } | null {
  const m = FRONTMATTER.exec(text);
  if (!m) return null;
  return { meta: parseYaml(m[1]), body: m[2] };
}

/** Removes fenced and inline code so quoted code (e.g. a finding about a TODO) is not flagged. */
function proseOnly(body: string): string {
  return body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

function hasSection(body: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // "## Goal", "## 1. Goal", "## Goal (P0)" all count.
  return new RegExp(`^##\\s+(\\d+\\.\\s*)?${escaped}\\b`, 'im').test(body);
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

export function validateArtifact(text: string, stage: Stage, feature: string): ValidationResult {
  const errors: string[] = [];
  const parts = splitFrontmatter(text);
  if (!parts || typeof parts.meta !== 'object' || parts.meta === null) {
    return { ok: false, errors: ['Missing or invalid YAML frontmatter (the file must start with a --- block).'] };
  }
  const meta = parts.meta as Record<string, unknown>;
  const allowed = stage.kind === 'gate' ? ['PASS', 'FAIL', 'BLOCKED'] : ['DONE', 'BLOCKED'];

  if (meta.feature !== feature) errors.push(`frontmatter "feature" must be "${feature}".`);
  if (meta.stage !== stage.id) errors.push(`frontmatter "stage" must be "${stage.id}".`);
  if (typeof meta.status !== 'string' || !allowed.includes(meta.status)) {
    errors.push(`frontmatter "status" must be one of ${allowed.join(', ')}.`);
  }

  if (meta.status === 'BLOCKED') {
    if (typeof meta.escalate_to !== 'string' || !ESCALATE.includes(meta.escalate_to)) {
      errors.push(`BLOCKED requires "escalate_to": one of ${ESCALATE.join(', ')}.`);
    }
    if (typeof meta.blocked_reason !== 'string' || meta.blocked_reason.trim().length < 10) {
      errors.push('BLOCKED requires "blocked_reason": the specific question or blocker.');
    }
  }

  if (stage.kind === 'gate' && meta.status !== 'BLOCKED') {
    const f = meta.findings as Record<string, unknown> | undefined;
    if (!f || !['critical', 'high', 'medium', 'low'].every((k) => isCount(f[k]))) {
      errors.push('Gates require "findings" with integer critical, high, medium and low counts.');
    } else if (meta.status === 'PASS' && ((f.critical as number) > 0 || (f.high as number) > 0)) {
      errors.push('status PASS is not allowed with critical or high findings.');
    }
    if (meta.status === 'FAIL' && (typeof meta.responsible !== 'string' || !RESPONSIBLE.includes(meta.responsible))) {
      errors.push('FAIL requires "responsible": be, fe or both.');
    }
  }

  if (stage.id === 'research') {
    if (!isCount(meta.open_questions)) {
      errors.push('research requires "open_questions": number of unresolved questions (0 if none).');
    } else if (meta.open_questions > 0 && meta.status !== 'BLOCKED') {
      errors.push('Open questions remain: set status BLOCKED with escalate_to human.');
    }
  }

  // A blocked artifact may be partial; the contract is only enforced on finished work.
  if (meta.status !== 'BLOCKED') {
    for (const name of stage.sections) {
      if (!hasSection(parts.body, name)) errors.push(`Missing section "## ${name}".`);
    }
    const ph = PLACEHOLDER.exec(proseOnly(parts.body));
    if (ph) errors.push(`Placeholder text found: "${ph[0]}". Artifacts must be fully filled in.`);
  }

  return { ok: errors.length === 0, errors, meta: errors.length === 0 ? (meta as unknown as ArtifactMeta) : undefined };
}

export const DIAGRAM_START = '<!-- architecture-diagram:start -->';
export const DIAGRAM_END = '<!-- architecture-diagram:end -->';

/**
 * Reads the architecture diagram the architect maintains in README.md: exactly one block
 * between DIAGRAM_START and DIAGRAM_END markers, holding a non-empty Mermaid diagram.
 * Returns its Mermaid source, or the reason it is missing or malformed.
 */
export function readmeDiagram(readme: string): { source: string } | { error: string } {
  const where = `README.md must contain one architecture diagram between "${DIAGRAM_START}" and "${DIAGRAM_END}"`;
  const starts = readme.split(DIAGRAM_START).length - 1;
  const ends = readme.split(DIAGRAM_END).length - 1;
  if (starts !== 1 || ends !== 1) return { error: `${where} (found ${starts} start and ${ends} end markers).` };
  const start = readme.indexOf(DIAGRAM_START);
  const end = readme.indexOf(DIAGRAM_END);
  if (start > end) return { error: `${where}: the start marker must come first.` };
  const block = readme.slice(start + DIAGRAM_START.length, end);
  const mermaid = /```mermaid\r?\n([\s\S]*?)```/.exec(block);
  if (!mermaid || mermaid[1].trim() === '') return { error: `${where}, as a non-empty \`\`\`mermaid code block.` };
  return { source: mermaid[1] };
}

/** The README diagram is a high-level overview: these limits keep it from growing into a design document. */
export const DIAGRAM_MAX_NODES = 15;
export const DIAGRAM_MAX_NODE_LABEL = 50;
export const DIAGRAM_MAX_EDGE_LABEL = 25;

/** Labelled node definitions (`id["label"]`, `id(["label"])`, `id[("label")]`, …), subgraph titles excluded. */
const NODE_DEF = /(?:^|[\s;&>-])([A-Za-z_][\w]*)\s*(?:\[\[|\[\(|\(\[|\(\(|\{\{|\[|\(|\{|>)\s*"([^"]*)"/g;
const EDGE_LABEL = /\|\s*"?([^|"]*)"?\s*\|/g;

/** Problems that make the diagram too detailed for a high-level overview. */
function diagramDetailErrors(source: string): string[] {
  const nodes = new Map<string, string>();
  const edgeLabels: string[] = [];
  for (const line of source.split('\n')) {
    if (/^\s*(subgraph|%%)/.test(line)) continue;
    for (const m of line.matchAll(NODE_DEF)) nodes.set(m[1], m[2]);
    for (const m of line.matchAll(EDGE_LABEL)) edgeLabels.push(m[1].trim());
  }
  const errors: string[] = [];
  const hint = 'The README diagram is a high-level overview (see "Architecture diagram" in AGENTS.md); put the detail in architecture.md.';
  if (nodes.size > DIAGRAM_MAX_NODES) {
    errors.push(`The README diagram has ${nodes.size} nodes; at most ${DIAGRAM_MAX_NODES} are allowed. ${hint}`);
  }
  for (const [id, label] of nodes) {
    if (label.length > DIAGRAM_MAX_NODE_LABEL) {
      errors.push(`Node "${id}" has a ${label.length}-character label; at most ${DIAGRAM_MAX_NODE_LABEL} are allowed. ${hint}`);
    }
  }
  for (const label of edgeLabels) {
    if (label.length > DIAGRAM_MAX_EDGE_LABEL) {
      errors.push(`Edge label "${label}" is longer than ${DIAGRAM_MAX_EDGE_LABEL} characters. ${hint}`);
    }
  }
  return errors;
}

/** The README diagram's problems; empty when it is present, well-formed and high-level. */
export function readmeDiagramErrors(readme: string): string[] {
  const diagram = readmeDiagram(readme);
  return 'error' in diagram ? [diagram.error] : diagramDetailErrors(diagram.source);
}

/** Test types a requirement may be verified with: the real application, never unit tests. */
export const TEST_TYPES: readonly string[] = ['integration', 'e2e', 'architecture', 'static'];
const REQUIREMENT_ID = /^[A-Z]+-\d+$/;

/** The text of one level-2 section, without its heading; '' when the section is missing. */
export function sectionBody(text: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const heading = new RegExp(`^##\\s+(\\d+\\.\\s*)?${escaped}\\b.*$`, 'im').exec(text);
  if (!heading) return '';
  const rest = text.slice(heading.index + heading[0].length);
  const next = /^##\s/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** Requirement rows of the "## Matrix" table: their ID and test type. */
export function matrixRows(matrix: string): { id: string; testType: string }[] {
  const lines = sectionBody(matrix, 'Matrix').split('\n').filter((l) => l.trim().startsWith('|'));
  const header = lines.find((l) => /test type/i.test(l));
  if (!header) return [];
  const typeColumn = cells(header).findIndex((c) => /^test type$/i.test(c));
  return lines
    .map(cells)
    .filter((row) => REQUIREMENT_ID.test(row[0] ?? ''))
    .map((row) => ({ id: row[0], testType: (row[typeColumn] ?? '').toLowerCase() }));
}

/** Every requirement is verified by the running application: integration, e2e, architecture or static checks. */
export function matrixErrors(matrix: string): string[] {
  const rows = matrixRows(matrix);
  if (rows.length === 0) {
    return ['"## Matrix" must be a table with an ID column (e.g. FR-1) and a "test type" column, one row per requirement.'];
  }
  return rows
    .filter((r) => !TEST_TYPES.includes(r.testType))
    .map((r) => `${r.id}: test type "${r.testType}" is not allowed; use ${TEST_TYPES.join(', ')} (no unit tests).`);
}

const EVIDENCE_LINK = /(?:\]\(|`)(evidence\/[^)`\s]+)/g;
export const SMOKE_REPORT = 'evidence/prod-smoke.txt';
export const SMOKE_PASSED = 'All production smoke checks passed.';

/**
 * A PASS verification proves every requirement: "## Evidence" has a PASS line for each matrix ID,
 * links files under evidence/ (test reports, screenshots) that exist, and the production smoke
 * report shows a passed run. `read` returns a file under the feature folder, or undefined.
 */
export function evidenceErrors(verification: string, matrix: string, read: (path: string) => string | undefined): string[] {
  const exists = (path: string) => read(path) !== undefined;
  const evidence = sectionBody(verification, 'Evidence');
  const lines = evidence.split('\n');
  const errors = matrixRows(matrix)
    .filter(({ id }) => !lines.some((l) => new RegExp(`\\b${id}\\b`).test(l) && /\bPASS\b/.test(l)))
    .map(({ id }) => `"## Evidence" has no PASS line for ${id}.`);
  const links = [...evidence.matchAll(EVIDENCE_LINK)].map((m) => m[1]);
  if (links.length === 0) errors.push('"## Evidence" must link the test reports and screenshots under evidence/.');
  for (const link of links) {
    if (!exists(link)) errors.push(`"## Evidence" links ${link}, which does not exist.`);
  }
  if (!links.includes(SMOKE_REPORT)) errors.push(`"## Evidence" must link ${SMOKE_REPORT}.`);
  const smoke = read(SMOKE_REPORT);
  if (smoke !== undefined && !smoke.trimEnd().endsWith(SMOKE_PASSED)) {
    errors.push(`${SMOKE_REPORT} does not end with "${SMOKE_PASSED}": the production smoke test failed or did not finish.`);
  }
  return errors;
}

export function outcomeOf(meta: ArtifactMeta): Outcome {
  switch (meta.status) {
    case 'DONE':
    case 'PASS':
      return { status: meta.status };
    case 'FAIL':
      return { status: 'FAIL', responsible: meta.responsible as Responsible };
    case 'BLOCKED':
      return { status: 'BLOCKED', escalateTo: meta.escalate_to as EscalationTarget, reason: meta.blocked_reason ?? '' };
  }
}

/** Human- and agent-readable description of the contract for one stage. */
export function contractFor(stage: Stage, feature: string): string {
  const statuses = stage.kind === 'gate' ? 'PASS | FAIL | BLOCKED' : 'DONE | BLOCKED';
  const lines = [
    '---',
    `feature: ${feature}`,
    `stage: ${stage.id}`,
    `status: ${statuses}`,
  ];
  if (stage.kind === 'gate') {
    lines.push('findings: { critical: 0, high: 0, medium: 0, low: 0 }');
    lines.push('responsible: be | fe | both        # required when status is FAIL');
  }
  if (stage.id === 'research') lines.push('open_questions: 0                 # > 0 requires status BLOCKED, escalate_to human');
  lines.push('escalate_to: researcher | planner | architect | human   # only when BLOCKED');
  lines.push('blocked_reason: "<the specific question>"             # only when BLOCKED');
  lines.push('---');
  return [
    `Write docs/features/${feature}/${stage.artifact} starting with this YAML frontmatter:`,
    '',
    '```yaml',
    ...lines,
    '```',
    '',
    `Then these level-2 sections (any order): ${stage.sections.map((s) => `"## ${s}"`).join(', ')}.`,
    stage.kind === 'gate' ? 'PASS is only valid with zero critical and zero high findings.' : '',
    stage.id === 'matrix'
      ? `Every requirement row has an ID (e.g. FR-1) and a "test type" of ${TEST_TYPES.join(', ')}: no unit tests (checked when status is DONE).`
      : '',
    stage.id === 'verify'
      ? `"## Evidence": one line per matrix ID with PASS and its test, and links to the reports under evidence/ (e.g. \`evidence/e2e/html/index.html\`), which must exist, including ${SMOKE_REPORT} ending with "${SMOKE_PASSED}" (checked when status is PASS).`
      : '',
    stage.id === 'architecture'
      ? `Create or update the high-level Mermaid architecture diagram in README.md between "${DIAGRAM_START}" and "${DIAGRAM_END}": at most ${DIAGRAM_MAX_NODES} nodes, node labels up to ${DIAGRAM_MAX_NODE_LABEL} and edge labels up to ${DIAGRAM_MAX_EDGE_LABEL} characters (checked when status is DONE).`
      : '',
    'No placeholders (TODO, TBD, FIXME, lorem ipsum) outside code blocks.',
  ]
    .filter(Boolean)
    .join('\n');
}
