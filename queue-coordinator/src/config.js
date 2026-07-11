function integer(name, fallback, minimum = 1) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${name} must be an integer >= ${minimum}`);
  }
  return value;
}

export function loadConfig() {
  const token = process.env.QUEUE_COORDINATOR_TOKEN || '';
  const workerUrl = process.env.N8N_QUEUE_WORKER_URL || '';
  if (!token) throw new Error('QUEUE_COORDINATOR_TOKEN is required');
  if (!workerUrl) throw new Error('N8N_QUEUE_WORKER_URL is required');

  return {
    port: integer('PORT', 8080),
    redisUrl: process.env.REDIS_URL || 'redis://redis:6379',
    token,
    workerUrl,
    keyPrefix: process.env.QUEUE_KEY_PREFIX || 'ztq:',
    maxQueuePerGroup: integer('QUEUE_MAX_PER_GROUP', 20),
    maxWaitMs: integer('QUEUE_MAX_WAIT_MS', 10 * 60 * 1000),
    leaseMs: integer('QUEUE_LEASE_MS', 5 * 60 * 1000),
    jobTimeoutMs: integer('QUEUE_JOB_TIMEOUT_MS', 4 * 60 * 1000),
    jobTtlSeconds: integer('QUEUE_JOB_TTL_SECONDS', 24 * 60 * 60),
    dlqTtlSeconds: integer('QUEUE_DLQ_TTL_SECONDS', 7 * 24 * 60 * 60),
    maxAttempts: integer('QUEUE_MAX_ATTEMPTS', 3),
    maxParallelGroups: integer('QUEUE_MAX_PARALLEL_GROUPS', 10),
    pollMs: integer('QUEUE_POLL_MS', 250),
    retryDelaysMs: String(process.env.QUEUE_RETRY_DELAYS_MS || '5000,15000')
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0),
  };
}
