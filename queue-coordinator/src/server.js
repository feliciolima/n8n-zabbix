import { createServer } from 'node:http';
import { createClient } from 'redis';
import { loadConfig } from './config.js';
import { Coordinator } from './coordinator.js';

const config = loadConfig();
const redis = createClient({ url: config.redisUrl });
redis.on('error', (error) => console.error(JSON.stringify({ event: 'redis_error', error: error.message })));
await redis.connect();

const coordinator = new Coordinator(redis, config);
await coordinator.start();

function json(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error('payload_too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/healthz') return json(response, 200, { status: 'ok' });
    if (request.method === 'GET' && request.url === '/readyz') {
      await redis.ping();
      return json(response, 200, { status: 'ready' });
    }
    if (request.method === 'GET' && request.url === '/metrics') {
      response.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' });
      return response.end(await coordinator.metricsText());
    }

    if (request.headers['x-queue-token'] !== config.token) return json(response, 401, { error: 'unauthorized' });
    if (request.method === 'POST' && request.url === '/v1/jobs') {
      const result = await coordinator.enqueue(await readJson(request));
      return json(response, 202, result);
    }
    const jobRoute = request.url?.match(/^\/v1\/jobs\/([a-f0-9]{64})\/(heartbeat|ack|fail)$/);
    if (request.method === 'POST' && jobRoute) {
      const [, jobId, action] = jobRoute;
      if (action === 'heartbeat') {
        const renewed = await coordinator.heartbeat(jobId);
        return json(response, renewed ? 200 : 409, { jobId, renewed });
      }
      if (action === 'ack') {
        const acknowledged = await coordinator.acknowledge(jobId);
        return json(response, acknowledged ? 200 : 409, { jobId, acknowledged });
      }
      const body = await readJson(request);
      const status = await coordinator.reject(jobId, body.error);
      return json(response, status === 'not_found' ? 404 : 200, { jobId, status });
    }
    return json(response, 404, { error: 'not_found' });
  } catch (error) {
    console.error(JSON.stringify({ event: 'request_error', error: error.message }));
    return json(response, error.message === 'payload_too_large' ? 413 : 503, { error: error.message });
  }
});

server.listen(config.port, '0.0.0.0', () => console.log(JSON.stringify({ event: 'listening', port: config.port })));

async function shutdown() {
  server.close();
  await coordinator.stop();
  await redis.quit();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
