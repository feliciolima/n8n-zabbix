import { createHash } from 'node:crypto';
import {
  claimScript,
  completeScript,
  enqueueScript,
  failScript,
  promoteDelayedScript,
  recoverExpiredScript,
  renewLeaseScript,
} from './lua.js';

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function groupIdFor(remoteJid) {
  return digest(remoteJid);
}

export function jobIdFor(commandContext) {
  const messageId = commandContext.messageKey?.id || commandContext.messageKey?.key?.id;
  const fallback = `${commandContext.receivedAt || Date.now()}|${commandContext.text || ''}`;
  return digest(`${commandContext.remoteJid}|${messageId || fallback}`);
}

function sanitizeError(error) {
  return String(error?.message || error || 'unknown_error').replace(/[\r\n]+/g, ' ').slice(0, 500);
}

export class Coordinator {
  constructor(redis, config, logger = console) {
    this.redis = redis;
    this.config = config;
    this.logger = logger;
    this.running = false;
    this.activeGroups = new Set();
    this.activeTasks = new Map();
    this.metrics = {
      enqueued: 0,
      duplicate: 0,
      rejected: 0,
      completed: 0,
      retries: 0,
      dead: 0,
      failedDispatches: 0,
    };
  }

  key(suffix) {
    return `${this.config.keyPrefix}${suffix}`;
  }

  async enqueue(commandContext) {
    const remoteJid = String(commandContext?.remoteJid || '');
    if (!remoteJid || remoteJid === 'unknown' || !commandContext?.command) {
      throw new Error('commandContext.remoteJid and command are required');
    }
    const groupId = groupIdFor(remoteJid);
    const jobId = jobIdFor(commandContext);
    const now = Date.now();
    const result = await this.redis.eval(enqueueScript, {
      keys: [
        this.key(`job:${jobId}`), this.key(`queue:${groupId}`),
        this.key('groups'), this.key(`count:${groupId}`),
      ],
      arguments: [
        String(this.config.maxQueuePerGroup), jobId, groupId,
        JSON.stringify(commandContext), String(now), String(this.config.jobTtlSeconds),
      ],
    });
    const status = String(result[0]);
    const position = Number(result[2]);
    if (status === 'queued') this.metrics.enqueued += 1;
    else if (status === 'duplicate') this.metrics.duplicate += 1;
    else if (status === 'queue_full') this.metrics.rejected += 1;
    return { jobId, status, jobStatus: String(result[1]), position };
  }

  async start() {
    this.running = true;
    this.loopPromise = this.loop();
  }

  async stop() {
    this.running = false;
    await this.loopPromise;
    await Promise.allSettled(this.activeTasks.values());
  }

  async loop() {
    while (this.running) {
      try {
        await this.recoverExpired();
        await this.promoteDelayed();
        await this.dispatchAvailableGroups();
      } catch (error) {
        this.logger.error(JSON.stringify({ event: 'coordinator_loop_error', error: sanitizeError(error) }));
      }
      await new Promise((resolve) => setTimeout(resolve, this.config.pollMs));
    }
  }

  async promoteDelayed() {
    await this.redis.eval(promoteDelayedScript, {
      keys: [this.key('delayed'), this.key('groups')],
      arguments: [String(Date.now()), '100', this.key('queue:')],
    });
  }

  async recoverExpired() {
    await this.redis.eval(recoverExpiredScript, {
      keys: [this.key('leases'), this.key('groups')],
      arguments: [
        String(Date.now()), '100', this.key('active:'),
        this.key('job:'), this.key('queue:'),
      ],
    });
  }

  async dispatchAvailableGroups() {
    if (this.activeGroups.size >= this.config.maxParallelGroups) return;
    const groups = await this.redis.sMembers(this.key('groups'));
    for (const groupId of groups) {
      if (this.activeGroups.size >= this.config.maxParallelGroups) break;
      if (this.activeGroups.has(groupId)) continue;
      const claimed = await this.claim(groupId);
      if (!claimed) continue;
      this.activeGroups.add(groupId);
      const task = this.process(groupId, claimed).finally(() => {
        this.activeGroups.delete(groupId);
        this.activeTasks.delete(groupId);
      });
      this.activeTasks.set(groupId, task);
    }
  }

  async claim(groupId) {
    const result = await this.redis.eval(claimScript, {
      keys: [
        this.key(`queue:${groupId}`), this.key(`active:${groupId}`),
        this.key('groups'), this.key('dlq'), this.key('leases'),
        this.key(`count:${groupId}`), this.key('metrics'),
      ],
      arguments: [
        this.key('job:'), groupId, String(Date.now()), String(this.config.maxWaitMs),
        String(this.config.dlqTtlSeconds), String(this.config.leaseMs),
      ],
    });
    if (!result) return null;
    return { jobId: String(result[0]), attempt: Number(result[1]), commandContext: JSON.parse(result[2]) };
  }

  async process(groupId, job) {
    const activeKey = this.key(`active:${groupId}`);
    const leaseAbort = new AbortController();
    const heartbeat = setInterval(() => {
      void this.redis.eval(renewLeaseScript, {
        keys: [activeKey, this.key('leases')],
        arguments: [job.jobId, String(this.config.leaseMs), String(Date.now()), groupId],
      }).then((renewed) => {
        if (Number(renewed) !== 1) leaseAbort.abort(new Error('lease_lost'));
      }).catch((error) => this.logger.error(JSON.stringify({ event: 'lease_renew_error', jobId: job.jobId, error: sanitizeError(error) })));
    }, Math.max(1_000, Math.floor(this.config.leaseMs / 3)));
    heartbeat.unref();

    try {
      const response = await fetch(this.config.workerUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-queue-token': this.config.token,
        },
        body: JSON.stringify(job),
        signal: AbortSignal.any([leaseAbort.signal, AbortSignal.timeout(this.config.jobTimeoutMs)]),
      });
      if (!response.ok) throw new Error(`worker_http_${response.status}`);
      const completed = await this.complete(groupId, job.jobId);
      if (Number(completed) !== 1) throw new Error('lease_lost_after_worker');
      this.metrics.completed += 1;
      this.logger.info(JSON.stringify({ event: 'job_complete', jobId: job.jobId, groupId, attempt: job.attempt }));
    } catch (error) {
      this.metrics.failedDispatches += 1;
      const outcome = await this.fail(groupId, job.jobId, sanitizeError(error), job.attempt);
      this.logger.error(JSON.stringify({ event: 'job_failed', jobId: job.jobId, groupId, attempt: job.attempt, outcome, error: sanitizeError(error) }));
    } finally {
      clearInterval(heartbeat);
    }
  }

  async complete(groupId, jobId) {
    return this.redis.eval(completeScript, {
      keys: [
        this.key(`active:${groupId}`), this.key(`job:${jobId}`),
        this.key('leases'), this.key(`count:${groupId}`),
      ],
      arguments: [jobId, String(Date.now()), String(this.config.jobTtlSeconds), groupId],
    });
  }

  async fail(groupId, jobId, error, attempt) {
    const delays = this.config.retryDelaysMs;
    const delay = delays[Math.max(0, attempt - 1)] || delays.at(-1) || 5_000;
    const result = await this.redis.eval(failScript, {
      keys: [
        this.key(`active:${groupId}`), this.key(`job:${jobId}`),
        this.key('delayed'), this.key('dlq'), this.key('leases'), this.key(`count:${groupId}`),
      ],
      arguments: [
        jobId, String(Date.now()), error, String(this.config.maxAttempts),
        String(this.config.dlqTtlSeconds), String(Date.now() + delay), groupId,
      ],
    });
    const status = String(result[0]);
    if (status === 'retry') this.metrics.retries += 1;
    if (status === 'dead') this.metrics.dead += 1;
    return status;
  }

  async job(jobId) {
    const data = await this.redis.hGetAll(this.key(`job:${jobId}`));
    return data?.jobId ? data : null;
  }

  async heartbeat(jobId) {
    const job = await this.job(jobId);
    if (!job) return false;
    const renewed = await this.redis.eval(renewLeaseScript, {
      keys: [this.key(`active:${job.groupId}`), this.key('leases')],
      arguments: [jobId, String(this.config.leaseMs), String(Date.now()), job.groupId],
    });
    return Number(renewed) === 1;
  }

  async acknowledge(jobId) {
    const job = await this.job(jobId);
    if (!job) return false;
    return Number(await this.complete(job.groupId, jobId)) === 1;
  }

  async reject(jobId, error = 'worker_reported_failure') {
    const job = await this.job(jobId);
    if (!job) return 'not_found';
    return this.fail(job.groupId, jobId, sanitizeError(error), Number(job.attempt || 1));
  }

  async metricsText() {
    const persisted = await this.redis.hGetAll(this.key('metrics'));
    const groups = await this.redis.sMembers(this.key('groups'));
    const counts = groups.length
      ? await this.redis.mGet(groups.map((groupId) => this.key(`count:${groupId}`)))
      : [];
    const outstanding = counts.reduce((sum, value) => sum + Number(value || 0), 0);
    const [delayed, dlq] = await Promise.all([
      this.redis.zCard(this.key('delayed')),
      this.redis.lLen(this.key('dlq')),
    ]);
    const lines = [];
    for (const [name, value] of Object.entries({ ...this.metrics, stale: Number(persisted.stale || 0) })) {
      lines.push(`# TYPE zerotouch_queue_${name}_total counter`);
      lines.push(`zerotouch_queue_${name}_total ${value}`);
    }
    lines.push('# TYPE zerotouch_queue_active_groups gauge');
    lines.push(`zerotouch_queue_active_groups ${this.activeGroups.size}`);
    lines.push('# TYPE zerotouch_queue_outstanding_jobs gauge');
    lines.push(`zerotouch_queue_outstanding_jobs ${outstanding}`);
    lines.push('# TYPE zerotouch_queue_delayed_jobs gauge');
    lines.push(`zerotouch_queue_delayed_jobs ${delayed}`);
    lines.push('# TYPE zerotouch_queue_dlq_jobs gauge');
    lines.push(`zerotouch_queue_dlq_jobs ${dlq}`);
    return `${lines.join('\n')}\n`;
  }
}
