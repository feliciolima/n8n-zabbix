# ZeroTouch Queue Coordinator

Fila FIFO por `remoteJid` para o bot Zabbix WhatsApp. Redis armazena somente jobs, leases, retries e DLQ; o cache de discovery continua na Data Table do n8n.

## Fluxo

1. O webhook público do Runtime envia o comando sanitizado para `POST /v1/jobs`.
2. O coordinator deduplica a mensagem e enfileira por hash SHA-256 do `remoteJid`.
3. Até 10 grupos podem executar em paralelo; dentro de cada grupo existe somente um lease ativo.
4. O coordinator chama o webhook interno do Runtime e aguarda a execução terminar.
5. Resposta HTTP `2xx` conclui o job. Timeout ou erro faz retry; a terceira falha envia o job para DLQ.

## Variáveis

- `REDIS_URL`: conexão Redis autenticada.
- `QUEUE_COORDINATOR_TOKEN`: segredo compartilhado com o n8n.
- `N8N_QUEUE_WORKER_URL`: webhook interno `zabbix-whatsapp-zerotouch-queue-worker`.
- `QUEUE_MAX_PER_GROUP`: default `20`.
- `QUEUE_MAX_WAIT_MS`: default `600000` (10 minutos).
- `QUEUE_LEASE_MS`: default `300000`.
- `QUEUE_JOB_TIMEOUT_MS`: default `240000`.
- `QUEUE_MAX_ATTEMPTS`: default `3`.
- `QUEUE_RETRY_DELAYS_MS`: default `5000,15000` entre as três tentativas totais.
- `QUEUE_MAX_PARALLEL_GROUPS`: default `10`.

No n8n (`editor`, `webhook` e `worker`), configure:

```text
QUEUE_COORDINATOR_URL=http://queue-coordinator:8080
QUEUE_COORDINATOR_TOKEN=<mesmo segredo do coordinator>
```

Use `compose.example.yml` como fragmento; conecte os serviços à mesma rede Docker do `n8n-webhook`.

## Endpoints

- `POST /v1/jobs`: enqueue autenticado.
- `POST /v1/jobs/:jobId/heartbeat`: renova lease.
- `POST /v1/jobs/:jobId/ack`: conclui manualmente.
- `POST /v1/jobs/:jobId/fail`: registra falha manualmente.
- `GET /healthz`, `GET /readyz`, `GET /metrics`.

Todos os endpoints `/v1` exigem `X-Queue-Token`.

## DLQ e diagnóstico

```bash
redis-cli -u "$REDIS_URL" LLEN ztq:dlq
redis-cli -u "$REDIS_URL" LRANGE ztq:dlq 0 -1
redis-cli -u "$REDIS_URL" HGETALL "ztq:job:<jobId>"
```

Não remova `ztq:active:*` manualmente. O watchdog usa `ztq:leases` para recuperar jobs cujo processo morreu depois do claim.

## Testes

```bash
npm test
TEST_REDIS_URL=redis://127.0.0.1:6379 node --test test/integration.test.js
```
