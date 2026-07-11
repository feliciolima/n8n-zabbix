import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createClient } from 'redis';
import { Coordinator } from '../src/coordinator.js';

const redisUrl = process.env.TEST_REDIS_URL;
const integration = redisUrl ? test : test.skip;
let redis;
let worker;
let workerUrl;
let behavior;
let events;

const baseConfig = {
  redisUrl,
  token: 'test-token',
  keyPrefix: 'ztq-test:',
  maxQueuePerGroup: 20,
  maxWaitMs: 10_000,
  leaseMs: 1_000,
  jobTimeoutMs: 1_000,
  jobTtlSeconds: 60,
  dlqTtlSeconds: 60,
  maxAttempts: 3,
  maxParallelGroups: 10,
  pollMs: 10,
  retryDelaysMs: [20, 30, 40],
};

before(async () => {
  if (!redisUrl) return;
  redis = createClient({ url: redisUrl });
  await redis.connect();
  worker = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const job = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    events.push({ type: 'start', text: job.commandContext.text, at: Date.now() });
    const result = await behavior(job);
    events.push({ type: 'end', text: job.commandContext.text, at: Date.now() });
    response.writeHead(result.status || 200);
    response.end('{}');
  });
  await new Promise((resolve) => worker.listen(0, '127.0.0.1', resolve));
  workerUrl = `http://127.0.0.1:${worker.address().port}`;
});

after(async () => {
  if (!redisUrl) return;
  await redis.flushDb();
  await redis.quit();
  await new Promise((resolve) => worker.close(resolve));
});

async function waitFor(predicate, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('condition timeout');
}

function context(remoteJid, id, text) {
  return { remoteJid, messageKey: { id }, command: 'all', text, receivedAt: Date.now() };
}

integration('serializes each remoteJid while processing groups in parallel', async () => {
  await redis.flushDb();
  events = [];
  behavior = async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    return { status: 200 };
  };
  const coordinator = new Coordinator(redis, { ...baseConfig, workerUrl });
  await coordinator.enqueue(context('group-a', 'a1', 'a1'));
  await coordinator.enqueue(context('group-a', 'a2', 'a2'));
  await coordinator.enqueue(context('group-b', 'b1', 'b1'));
  await coordinator.start();
  await waitFor(() => coordinator.metrics.completed === 3);
  await coordinator.stop();

  const a1End = events.find((event) => event.type === 'end' && event.text === 'a1').at;
  const a2Start = events.find((event) => event.type === 'start' && event.text === 'a2').at;
  const b1Start = events.find((event) => event.type === 'start' && event.text === 'b1').at;
  assert.ok(a2Start >= a1End, 'same group overlapped');
  assert.ok(b1Start < a1End, 'different group did not run in parallel');
});

integration('deduplicates messages and rejects the 21st waiting job', async () => {
  await redis.flushDb();
  events = [];
  behavior = async () => ({ status: 200 });
  const coordinator = new Coordinator(redis, { ...baseConfig, workerUrl });
  const first = await coordinator.enqueue(context('group-a', 'same', 'same'));
  const duplicate = await coordinator.enqueue(context('group-a', 'same', 'same'));
  assert.equal(first.status, 'queued');
  assert.equal(duplicate.status, 'duplicate');
  for (let index = 1; index < 20; index += 1) {
    await coordinator.enqueue(context('group-a', `id-${index}`, `job-${index}`));
  }
  const rejected = await coordinator.enqueue(context('group-a', 'overflow', 'overflow'));
  assert.equal(rejected.status, 'queue_full');
});

integration('retries three times and sends the job to DLQ', async () => {
  await redis.flushDb();
  events = [];
  behavior = async () => ({ status: 500 });
  const coordinator = new Coordinator(redis, { ...baseConfig, workerUrl });
  const queued = await coordinator.enqueue(context('group-a', 'fail', 'fail'));
  await coordinator.start();
  await waitFor(() => coordinator.metrics.dead === 1);
  await coordinator.stop();
  const job = await redis.hGetAll(`${baseConfig.keyPrefix}job:${queued.jobId}`);
  assert.equal(job.status, 'dead');
  assert.equal(job.attempt, '3');
  assert.equal(await redis.lLen(`${baseConfig.keyPrefix}dlq`), 1);
});

integration('recovers an active job after its lease expires', async () => {
  await redis.flushDb();
  events = [];
  behavior = async () => ({ status: 200 });
  const coordinator = new Coordinator(redis, { ...baseConfig, workerUrl, leaseMs: 40 });
  const queued = await coordinator.enqueue(context('group-a', 'recover', 'recover'));
  const groupId = (await redis.hGetAll(`${baseConfig.keyPrefix}job:${queued.jobId}`)).groupId;
  const claimed = await coordinator.claim(groupId);
  assert.equal(claimed.jobId, queued.jobId);
  await new Promise((resolve) => setTimeout(resolve, 60));
  await coordinator.recoverExpired();
  assert.equal(await redis.lLen(`${baseConfig.keyPrefix}queue:${groupId}`), 1);
  const job = await redis.hGetAll(`${baseConfig.keyPrefix}job:${queued.jobId}`);
  assert.equal(job.status, 'queued');
  assert.equal(job.lastError, 'lease_expired');
});

integration('expires stale queued jobs and releases the group count', async () => {
  await redis.flushDb();
  events = [];
  behavior = async () => ({ status: 200 });
  const coordinator = new Coordinator(redis, { ...baseConfig, workerUrl, maxWaitMs: 10 });
  const queued = await coordinator.enqueue(context('group-a', 'stale', 'stale'));
  const jobBefore = await redis.hGetAll(`${baseConfig.keyPrefix}job:${queued.jobId}`);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(await coordinator.claim(jobBefore.groupId), null);
  const jobAfter = await redis.hGetAll(`${baseConfig.keyPrefix}job:${queued.jobId}`);
  assert.equal(jobAfter.status, 'stale');
  assert.equal(await redis.exists(`${baseConfig.keyPrefix}count:${jobBefore.groupId}`), 0);
  assert.equal(await redis.lLen(`${baseConfig.keyPrefix}dlq`), 1);
  assert.match(await coordinator.metricsText(), /zerotouch_queue_stale_total 1/);
});
