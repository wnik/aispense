// Stage definitions and routing rules of the feature pipeline.
// Pure module: no I/O, so routing can be unit-tested.

export type StageId =
  | 'research'
  | 'plan'
  | 'matrix'
  | 'architecture'
  | 'be'
  | 'be-review'
  | 'fe'
  | 'fe-review'
  | 'security'
  | 'quality-gate'
  | 'verify'
  | 'docs';

export type StageKind = 'doc' | 'impl' | 'gate';
export type Responsible = 'be' | 'fe' | 'both';
export type EscalationTarget = 'researcher' | 'planner' | 'architect' | 'human';

/**
 * Where an agent may create or modify files (paths relative to the repository root).
 * 'readme' is the single file README.md (the architect keeps its architecture diagram current).
 * 'smoke' (the production smoke test) and 'e2e-stack' (docker-compose.e2e.yml, whose healthcheck
 * calls the API) change with the API, so the backend implementer keeps them in step.
 */
export type WriteScope = 'feature-docs' | 'backend' | 'frontend' | 'readme' | 'smoke' | 'e2e-stack';

/** Repository-relative path of a write scope: a directory, or README.md for 'readme'. */
export function scopePath(scope: WriteScope, feature: string): string {
  if (scope === 'feature-docs') return `docs/features/${feature}/`;
  if (scope === 'readme') return 'README.md';
  if (scope === 'e2e-stack') return 'docker-compose.e2e.yml';
  return `${scope}/`;
}

export interface Stage {
  id: StageId;
  agent: string;
  artifact: string;
  kind: StageKind;
  /** Level-2 headings ("## <name>") the artifact must contain, in any order. */
  sections: string[];
  writeScope: WriteScope[];
}

export const STAGES: readonly Stage[] = [
  {
    id: 'research',
    agent: 'researcher',
    artifact: 'research.md',
    kind: 'doc',
    sections: [
      'Goal',
      'Domain model',
      'Functional requirements',
      'Non-functional requirements',
      'Constraints and risks',
      'Code context',
      'Questions for the human',
      'Open questions',
    ],
    writeScope: ['feature-docs'],
  },
  {
    id: 'plan',
    agent: 'planner',
    artifact: 'plan.md',
    kind: 'doc',
    sections: ['Scope summary', 'Tasks', 'Execution sequence', 'Completion criteria', 'Risks and mitigations'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'matrix',
    agent: 'matrix-builder',
    artifact: 'correctness-matrix.md',
    kind: 'doc',
    sections: ['Matrix', 'Gap analysis', 'Coverage summary'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'architecture',
    agent: 'architect',
    artifact: 'architecture.md',
    kind: 'doc',
    sections: ['Overview', 'Architecture diagram', 'Backend components', 'Frontend components', 'Data contracts', 'Data flow', 'Scalability and performance', 'Architectural decisions', 'Risks and mitigations'],
    writeScope: ['feature-docs', 'readme'],
  },
  {
    id: 'be',
    agent: 'be-implementer',
    artifact: 'be-changes.md',
    kind: 'impl',
    sections: ['Summary', 'Changed files', 'Tests', 'Static analysis', 'Task coverage'],
    writeScope: ['feature-docs', 'backend', 'smoke', 'e2e-stack'],
  },
  {
    id: 'be-review',
    agent: 'code-reviewer-be',
    artifact: 'code-review-be.md',
    kind: 'gate',
    sections: ['Summary', 'Findings', 'Task coverage'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'fe',
    agent: 'fe-implementer',
    artifact: 'fe-changes.md',
    kind: 'impl',
    sections: ['Summary', 'Changed files', 'Tests', 'Static analysis', 'Task coverage'],
    writeScope: ['feature-docs', 'frontend'],
  },
  {
    id: 'fe-review',
    agent: 'code-reviewer-fe',
    artifact: 'code-review-fe.md',
    kind: 'gate',
    sections: ['Summary', 'Findings', 'Task coverage'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'security',
    agent: 'security-reviewer',
    artifact: 'security-review.md',
    kind: 'gate',
    sections: ['Summary', 'Findings'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'quality-gate',
    agent: 'quality-gate',
    artifact: 'quality-gate.md',
    kind: 'gate',
    sections: ['Metrics', 'Findings', 'Decision'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'verify',
    agent: 'verifier',
    artifact: 'verification.md',
    kind: 'gate',
    sections: ['Test results', 'Evidence', 'Code review', 'Matrix coverage', 'Regressions', 'Decision', 'Iteration log'],
    writeScope: ['feature-docs'],
  },
  {
    id: 'docs',
    agent: 'doc-writer',
    artifact: 'implementation.md',
    kind: 'doc',
    sections: ['Summary', 'Architecture as-built', 'Setup and usage', 'Decisions', 'Known limitations'],
    writeScope: ['feature-docs'],
  },
];

export const ORDER: readonly StageId[] = STAGES.map((s) => s.id);

export function stage(id: StageId): Stage {
  const s = STAGES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown stage: ${id}`);
  return s;
}

export function isStageId(value: string): value is StageId {
  return (ORDER as readonly string[]).includes(value);
}

/**
 * Stages after which a human approves before the pipeline goes on (skipped with --auto): the
 * requirements after research, so a scope change costs one stage, and the design after architecture.
 */
export const APPROVAL_CHECKPOINTS: readonly StageId[] = ['research', 'architecture'];

/** The last design stage: --revise can restart at any stage up to and including it. */
export const LAST_DESIGN_STAGE: StageId = 'architecture';

/** The first checkpoint before `next` that is not approved yet, i.e. where the run must wait. */
export function pendingCheckpoint(next: StageId, approved: readonly StageId[]): StageId | undefined {
  return APPROVAL_CHECKPOINTS.find((c) => ORDER.indexOf(c) < ORDER.indexOf(next) && !approved.includes(c));
}

export const LIMITS = {
  /** Fix loops: each time a gate FAIL sends work back to an implementer. */
  maxIterations: 5,
  /** Automatic escalations to researcher/planner/architect. */
  maxEscalations: 2,
  /** Sessions per stage run that end in a context handoff. */
  maxHandoffsPerStage: 6,
  /** The same for implementation stages (be, fe), which build a whole feature in one stage. */
  maxImplHandoffsPerStage: 20,
  /** Extra sessions to repair an artifact that fails validation. */
  maxValidationRetries: 2,
} as const;

const ESCALATION_STAGE: Record<Exclude<EscalationTarget, 'human'>, StageId> = {
  researcher: 'research',
  planner: 'plan',
  architect: 'architecture',
};

/** Stages re-run when a gate fails, keyed by who must fix it. */
function fixPath(gate: StageId, responsible: Responsible): StageId[] {
  if (gate === 'be-review') return ['be', 'be-review'];
  if (gate === 'fe-review') return ['fe', 'fe-review'];
  const tail: StageId[] = ['security', 'quality-gate', 'verify'];
  switch (responsible) {
    case 'be':
      return ['be', 'be-review', ...tail];
    case 'fe':
      return ['fe', 'fe-review', ...tail];
    case 'both':
      return ['be', 'be-review', 'fe', 'fe-review', ...tail];
  }
}

function sortedUnique(ids: StageId[]): StageId[] {
  const set = new Set(ids);
  return ORDER.filter((id) => set.has(id));
}

export type Outcome =
  | { status: 'DONE' | 'PASS' }
  | { status: 'FAIL'; responsible: Responsible }
  | { status: 'BLOCKED'; escalateTo: EscalationTarget; reason: string };

export type RouteDecision =
  | { kind: 'continue'; queue: StageId[] }
  | { kind: 'fix'; queue: StageId[]; implementers: StageId[] }
  | { kind: 'escalate'; queue: StageId[]; target: StageId }
  | { kind: 'human'; reason: string };

/**
 * Decide what runs next after `current` finished with `outcome`.
 * `remaining` is the queue without `current`.
 */
export function route(current: StageId, outcome: Outcome, remaining: StageId[]): RouteDecision {
  switch (outcome.status) {
    case 'DONE':
    case 'PASS':
      return { kind: 'continue', queue: [...remaining] };
    case 'FAIL': {
      if (stage(current).kind !== 'gate') {
        return { kind: 'human', reason: `Stage ${current} reported FAIL, but only gates may fail.` };
      }
      const path = fixPath(current, outcome.responsible);
      return {
        kind: 'fix',
        queue: sortedUnique([...path, ...remaining]),
        implementers: path.filter((id) => stage(id).kind === 'impl'),
      };
    }
    case 'BLOCKED': {
      if (outcome.escalateTo === 'human') return { kind: 'human', reason: outcome.reason };
      const target = ESCALATION_STAGE[outcome.escalateTo];
      // Escalating to yourself or downstream cannot resolve anything automatically.
      if (ORDER.indexOf(target) >= ORDER.indexOf(current)) {
        return { kind: 'human', reason: `${current} escalated to ${outcome.escalateTo}, which is not upstream: ${outcome.reason}` };
      }
      // Everything from the target onward depends on its artifact, so it all re-runs.
      return { kind: 'escalate', queue: ORDER.slice(ORDER.indexOf(target)), target };
    }
  }
}

/** The handoff limit of a stage kind, and whether a stage run has gone past it. */
export function handoffLimit(kind: Stage['kind']): number {
  return kind === 'impl' ? LIMITS.maxImplHandoffsPerStage : LIMITS.maxHandoffsPerStage;
}

export function handoffLimitExceeded(
  run: { sessions: { endedBy: string }[]; handoffsCountFrom?: number },
  kind: Stage['kind'],
): boolean {
  const counted = run.sessions.slice(run.handoffsCountFrom ?? 0).filter((s) => s.endedBy === 'handoff');
  return counted.length > handoffLimit(kind);
}
