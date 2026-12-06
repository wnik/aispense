import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SDKAssistantMessage } from '@anthropic-ai/claude-agent-sdk';
import { accountError, sessionOutcome } from '../src/runner.ts';

function assistant(text: string, error?: SDKAssistantMessage['error']): SDKAssistantMessage {
  return {
    type: 'assistant',
    message: { content: [{ type: 'text', text }] },
    parent_tool_use_id: null,
    ...(error ? { error } : {}),
  } as unknown as SDKAssistantMessage;
}

test('a usage limit is an account error that names the reset time', () => {
  const msg = assistant("You've hit your 5-hour limit · resets 8:40pm (Europe/Warsaw)", 'rate_limit');
  assert.equal(accountError(msg), "rate_limit: You've hit your 5-hour limit · resets 8:40pm (Europe/Warsaw)");
});

test('ordinary and transient messages are not account errors', () => {
  assert.equal(accountError(assistant('I hit your limit of patience')), undefined);
  assert.equal(accountError(assistant('Overloaded', 'overloaded')), undefined);
});

test('a session that wrote its handoff ended by handoff, even if a stale artifact validates', () => {
  assert.equal(sessionOutcome({ handoffWritten: true, finished: true, error: false }), 'handoff');
  assert.equal(sessionOutcome({ handoffWritten: true, finished: false, error: true }), 'handoff');
});

test('without a handoff, a valid artifact completes and an error is reported', () => {
  assert.equal(sessionOutcome({ handoffWritten: false, finished: true, error: true }), 'completed');
  assert.equal(sessionOutcome({ handoffWritten: false, finished: false, error: true }), 'error');
  assert.equal(sessionOutcome({ handoffWritten: false, finished: false, error: false }), 'completed');
});
