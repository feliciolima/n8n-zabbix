# n8n + Zabbix — Guia de Integracao

> **n8n**: v2.29.2 | **Zabbix**: v7.0.27

Este guia cobre todos os cenarios de integracao entre n8n e Zabbix, nos dois sentidos.

---

## Indice

1. [Cenario A: Zabbix monitora n8n](#cenario-a-zabbix-monitora-n8n)
2. [Cenario B: n8n consulta Zabbix API](#cenario-b-n8n-consulta-zabbix-api)
3. [Cenario C: Zabbix dispara webhooks no n8n](#cenario-c-zabbix-dispara-webhooks-no-n8n)
4. [Cenario D: n8n → Prometheus → Grafana (+ Zabbix)](#cenario-d-n8n--prometheus--grafana--zabbix)
5. [Projetos de referencia](#projetos-de-referencia)

---

## Cenario A: Zabbix monitora n8n

O Zabbix atua como consumidor dos endpoints de health e metricas do n8n.

### Passo 1: Habilitar endpoints no n8n

```bash
# docker-compose.yml ou .env do n8n
N8N_METRICS=true
N8N_METRICS_INCLUDE_QUEUE_METRICS=true
N8N_METRICS_INCLUDE_WEBHOOK_METRICS=true
N8N_METRICS_INCLUDE_WORKFLOW_INFO=true
```

### Passo 2: Criar host no Zabbix

Crie um host "n8n" no Zabbix com interface HTTP Agent apontando para `https://<n8n-host>:5678`.

### Passo 3: Criar template com itens

#### Grupo 1 — Disponibilidade

| Item | Tipo | Chave | URL |
|------|------|-------|-----|
| n8n Health Check | HTTP Agent | `n8n.healthz` | `https://<n8n-host>:5678/healthz` |
| n8n Readiness Check | HTTP Agent | `n8n.healthz.readiness` | `https://<n8n-host>:5678/healthz/readiness` |

Preprocessamento no `n8n.healthz`: Regex para converter HTTP code 200 → 1, outros → 0.

#### Triggers

| Trigger | Expressao | Severidade |
|---------|-----------|------------|
| n8n indisponivel | `last(/n8n/n8n.healthz)=0` | High |
| n8n DB nao conectado | `last(/n8n/n8n.healthz.readiness)=0` | High |

#### Grupo 2 — Metricas de fila (queue mode)

| Item | Tipo | Preprocessing Prometheus pattern |
|------|------|----------------------------------|
| n8n Jobs Ativos | Dependente | `n8n_scaling_mode_queue_jobs_active` |
| n8n Jobs Completados | Depend Cumulativo | `n8n_scaling_mode_queue_jobs_completed` |
| n8n Jobs Falhos | Depend Cumulativo | `n8n_scaling_mode_queue_jobs_failed` |
| n8n Jobs Aguardando | Dependente | `n8n_scaling_mode_queue_jobs_waiting` |

Master item: HTTP Agent em `https://<n8n-host>:5678/metrics` (texto).

#### Triggers de fila

| Trigger | Expressao | Severidade |
|---------|-----------|------------|
| Fila de jobs crescendo | `last(/n8n/n8n.queue.jobs.waiting) > 50` | Warning |
| Jobs falhando | `change(/n8n/n8n.queue.jobs.failed) > 0` | Average |

### Passo 4: Dashboard no Zabbix

Criar dashboard com widgets de:
- Status atual (healthz, readiness)
- Grafico de jobs waiting/active/failed
- Tabela dos ultimos erros de webhook (status_code != 2xx via `/metrics`)

---

## Cenario B: n8n consulta Zabbix API

O n8n se comunica com a API JSON-RPC do Zabbix para buscar dados de items, triggers, hosts, etc.

### Credenciais Zabbix no n8n

O n8n fornece um **credential node nativo para Zabbix** com metodos:
- **API Token** (recomendado)
- **URL** do servidor Zabbix (sem `/zabbix` no final)

### Exemplo de workflow

**Fluxo**: Manual/Webhook Trigger → HTTP Request (Zabbix API) → Processamento → Resposta

#### Request Zabbix API via HTTP Request node

**URL**: `https://<zabbix-host>/api_jsonrpc.php`

**Headers**:
```
Content-Type: application/json-rpc
```

**Body** (JSON):
```json
{
  "jsonrpc": "2.0",
  "method": "item.get",
  "params": {
    "output": ["name", "lastvalue", "lastclock", "units"],
    "hostids": ["10245"],
    "search": {"name": "traffic"},
    "sortfield": "name",
    "limit": 10
  },
  "auth": "{{ $credentials.apiToken }}",
  "id": 1
}
```

### Metodos uteis da Zabbix API

| Metodo | Uso |
|--------|-----|
| `item.get` | Buscar items de monitoramento (trafego, clientes, etc) |
| `trigger.get` | Buscar triggers ativos/desativados |
| `event.get` | Buscar eventos recentes (alarmes) |
| `host.get` | Listar hosts monitorados |
| `problem.get` | Buscar problemas ativos |
| `history.get` | Buscar historico de valores de um item |
| `trend.get` | Buscar dados agregados (horarios/diarios) |

### Projeto WhatsApp Bot (existente neste repo)

Ver `Projeto_Zabbix_WhatsApp.md` para o fluxo completo: n8n recebe comando do WhatsApp, consulta Zabbix API, formata e envia resposta.

---

## Cenario C: Zabbix dispara webhooks no n8n

O Zabbix pode enviar alertas/eventos para o n8n via webhooks, permitindo automação de resposta a incidentes.

### Passo 1: Criar Webhook Trigger workflow no n8n

1. No n8n, crie um workflow com **Webhook Trigger**.
2. Copie a URL do webhook gerada (ex: `https://<n8n-host>:5678/webhook/abc123`).

### Passo 2: Configurar Media Type no Zabbix

1. **Administration → Media Types → Create media type**.
2. Tipo: **Webhook**.
3. Parametros: URL do webhook do n8n.
4. Message template: JSON com os dados do evento Zabbix.

Exemplo de body enviado pelo Zabbix:

```json
{
  "event_id": "{EVENT.ID}",
  "host": "{HOST.NAME}",
  "trigger": "{TRIGGER.NAME}",
  "severity": "{TRIGGER.SEVERITY}",
  "status": "{TRIGGER.STATUS}",
  "time": "{EVENT.TIME}",
  "value": "{ITEM.VALUE}",
  "url": "{TRIGGER.URL}"
}
```

### Passo 3: Processamento no n8n

O workflow pode:
- Enviar notificacao no WhatsApp/Telegram (como o projeto WhatsApp Bot existente)
- Abrir ticket no GLPI/Jira
- Executar acao de remediacao (reiniciar servico, etc)
- Registrar log

### Projetos de referencia

- [zabbix-n8n-ai-alerts](https://github.com/CleberDevOps/zabbix-n8n-ai-alerts): n8n com ChatGPT analisando e classificando alertas do Zabbix
- [noc-automation](https://github.com/welbertsimoes/noc-automation): Zabbix + n8n + GLPI + Teams

---

## Cenario D: n8n → Prometheus → Grafana (+ Zabbix)

Arquitetura intermediaria para dashboards ricos e metricas historicas.

### Fluxo

```
n8n (/metrics) → Prometheus (scrape) → Grafana (dashboards)
                     ↘ Zabbix (HTTP Agent + Prometheus preprocessing)
```

### Configuracao Prometheus

```yaml
scrape_configs:
  - job_name: n8n
    static_configs:
      - targets:
          - <n8n-host>:5678
    metrics_path: /metrics
```

### Grafana dashboards

O n8n publica dashboards reutilizaveis no repo [n8n-observability](https://github.com/n8n-io/n8n-observability):

- Dashboard de execucoes de webhook
- Dashboard de submissoes de form
- Metricas de sistema/Node.js

### Zabbix lendo do Prometheus

Alternativa: ao inves de Zabbix bater direto no `/metrics` do n8n, configurar o Zabbix para consultar o Prometheus (via HTTP Agent na API do Prometheus):

```
https://<prometheus-host>:9090/api/v1/query?query=n8n_scaling_mode_queue_jobs_active
```

---

## Projetos de referencia

| Projeto | Link | Descricao |
|---------|------|-----------|
| n8n-observability oficial | https://github.com/n8n-io/n8n-observability | Dashboards Grafana e configs Prometheus |
| n8n + Zabbix + AI alerts | https://github.com/CleberDevOps/zabbix-n8n-ai-alerts | Alertas com ChatGPT |
| NOC Automation | https://github.com/welbertsimoes/noc-automation | Zabbix + n8n + GLPI + Teams |
| WhatsApp Bot (n8n + Zabbix) | `Projeto_Zabbix_WhatsApp.md` (este repo) | Bot WhatsApp consultando Zabbix |

---

## Referencias oficiais

- [n8n: Monitor n8n](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/monitor-n8n.md)
- [n8n: Enable Prometheus metrics](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/configuration-examples/enable-prometheus-metrics.md)
- [n8n: Visualize metrics with Grafana](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/visualize-metrics-with-grafana.md)
- [n8n: Zabbix credentials](https://docs.n8n.io/integrations/builtin/credentials/zabbix.md)
- [n8n: API Reference](https://docs.n8n.io/connect/n8n-api/api-reference.md)
- [n8n: Endpoints env vars](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/endpoints.md)
- [n8n: Enable queue mode](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/enable-queue-mode.md)
- [Zabbix: API Documentation](https://www.zabbix.com/documentation/current/en/manual/api)
- [Zabbix: Webhook media type](https://www.zabbix.com/documentation/current/en/manual/config/notifications/media/webhook)
