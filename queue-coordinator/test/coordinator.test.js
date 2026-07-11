import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupIdFor, jobIdFor } from '../src/coordinator.js';

test('group IDs are deterministic and do not expose remoteJid', () => {
  const remoteJid = '120363000000000000@g.us';
  const id = groupIdFor(remoteJid);
  assert.equal(id, groupIdFor(remoteJid));
  assert.equal(id.length, 64);
  assert.equal(id.includes('120363'), false);
});

test('Evolution message ID makes enqueue idempotent', () => {
  const context = { remoteJid: 'group@g.us', messageKey: { id: 'ABC123' }, text: '/status' };
  assert.equal(jobIdFor(context), jobIdFor({ ...context, receivedAt: Date.now() + 1000 }));
});

test('fallback job ID distinguishes separate receptions', () => {
  const base = { remoteJid: 'group@g.us', text: '/status' };
  assert.notEqual(jobIdFor({ ...base, receivedAt: 1 }), jobIdFor({ ...base, receivedAt: 2 }));
});
