---
name: handoff
description: Write a context handoff for an aispense pipeline agent. Use when told "CONTEXT HANDOFF REQUIRED", or when running an agent manually and about 50% of the context window is used.
---

# Handoff

A handoff lets a fresh session continue a stage without this conversation. The next
session reads the handoff file, not your memory.

## When

- **Under the orchestrator (automatic):** the orchestrator measures context usage after
  every model response. When a session reaches the threshold (`AISPENSE_HANDOFF_AT`,
  default 50% of the context window; `AISPENSE_HANDOFF_AT_IMPL`, default 70%, for the
  implementation stages), it sends `CONTEXT HANDOFF REQUIRED` with the exact
  file path, blocks every tool except reading and writing that file, and will not let
  the session end until the file exists. It then starts a new session of the same agent
  with the handoff as input.
- **Manual run:** do the same yourself once about 50% of your context window is used (70% in the implementation stages).
  Write to `docs/features/<feature>/handoffs/HANDOFF-<feature>-<agent>-<NN>.md`, where
  `NN` is the next free two-digit number for that agent (01, 02, …).

## What to write

Do not change code. Write only the handoff file, with these sections:

1. **Project goal**: the feature and what this stage must deliver.
2. **Current implementation state**: what exists now.
3. **Completed tasks**: by task ID from `plan.md`.
4. **Changed files**: paths, one line each on what changed.
5. **Important technical decisions**: and why.
6. **Known bugs**: failing tests, open findings.
7. **Next tasks**: in order.
8. **Exact place where work was interrupted**: file, function, test, or the step you were on.

Be specific: names, paths, commands, test output. "Continue the work" is not a handoff.

## How the next session starts

1. Read the handoff before doing anything else. The orchestrator passes its path. When
   running manually, use the highest-numbered `HANDOFF-<feature>-<agent>-NN.md` for your
   agent. The number orders the handoffs; file modification times are not reliable after
   a git checkout.
2. Check it against the current artifacts and code. Where they disagree, trust the
   artifacts and the code, and say so in your first message.
3. Continue from **Next tasks** and **Exact place where work was interrupted**, not from
   "Current implementation state", which may be stale.
