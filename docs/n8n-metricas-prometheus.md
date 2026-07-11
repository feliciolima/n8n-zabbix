# n8n — Metricas Prometheus

> **n8n**: v2.29.2 | **Zabbix**: v7.0.27

Metricas expostas pelo n8n no endpoint `/metrics` (formato Prometheus). Todas controladas por variaveis de ambiente `N8N_METRICS_INCLUDE_*`.

---

## Env vars de configuracao de metricas

| Variavel | Default | Descricao |
|----------|---------|-----------|
| `N8N_METRICS` | `false` | Habilita o endpoint `/metrics` |
| `N8N_METRICS_PREFIX` | `n8n_` | Prefixo dos nomes das metricas |
| `N8N_METRICS_INCLUDE_DEFAULT_METRICS` | `true` | Metricas de sistema/Node.js |
| `N8N_METRICS_INCLUDE_CACHE_METRICS` | `false` | Cache hits/misses |
| `N8N_METRICS_INCLUDE_MESSAGE_EVENT_BUS_METRICS` | `false` | Eventos do message bus |
| `N8N_METRICS_INCLUDE_WORKFLOW_ID_LABEL` | `false` | Label `workflow_id` |
| `N8N_METRICS_INCLUDE_NODE_TYPE_LABEL` | `false` | Label `node_type` |
| `N8N_METRICS_INCLUDE_CREDENTIAL_TYPE_LABEL` | `false` | Label `credential_type` |
| `N8N_METRICS_INCLUDE_API_ENDPOINTS` | `false` | Metricas de endpoints da API |
| `N8N_METRICS_INCLUDE_API_PATH_LABEL` | `false` | Label `path` nas metricas de API |
| `N8N_METRICS_INCLUDE_API_METHOD_LABEL` | `false` | Label `method` nas metricas de API |
| `N8N_METRICS_INCLUDE_API_STATUS_CODE_LABEL` | `false` | Label `status_code` nas metricas de API |
| `N8N_METRICS_INCLUDE_QUEUE_METRICS` | `false` | Metricas de fila (scaling mode) |
| `N8N_METRICS_QUEUE_METRICS_INTERVAL` | `20` | Intervalo (seg) de update das metricas de fila |
| `N8N_METRICS_INCLUDE_SSRF_METRICS` | `false` | Metricas de protecao SSRF |
| `N8N_METRICS_INCLUDE_DNS_CACHE_METRICS` | `false` | Metricas de cache DNS |
| `N8N_METRICS_INCLUDE_WEBHOOK_METRICS` | `false` | Histograma de duracao de webhooks |
| `N8N_METRICS_INCLUDE_FORM_METRICS` | `false` | Histograma de duracao de forms |
| `N8N_METRICS_INCLUDE_WORKFLOW_INFO` | `false` | Gauge com nome legivel dos workflows |

---

## Metricas de Fila (Queue Mode)

Disponiveis quando `N8N_METRICS_INCLUDE_QUEUE_METRICS=true`.

| Metrica | Tipo | Descricao |
|---------|------|-----------|
| `n8n_scaling_mode_queue_jobs_active` | gauge | Jobs em processamento ativo |
| `n8n_scaling_mode_queue_jobs_completed` | counter | Total de jobs completados desde o start |
| `n8n_scaling_mode_queue_jobs_failed` | counter | Total de jobs falhos desde o start |
| `n8n_scaling_mode_queue_jobs_waiting` | gauge | Jobs enfileirados aguardando pickup |

### Identificacao do leader (multi-main)

```promql
n8n_scaling_mode_queue_jobs_active{instance_role="leader"}
```

**`instance_role_leader`**: gauge = 1 para o leader main, = 0 para demais.

---

## Metricas de Webhook (v2.28.0+)

Disponiveis quando `N8N_METRICS_INCLUDE_WEBHOOK_METRICS=true`.

`n8n_webhook_request_duration_seconds` — histograma com series:

| Serie | Descricao |
|-------|-----------|
| `_bucket{le="<bound>"}` | Contagem cumulativa de requests que completaram em `<bound>` segundos |
| `_sum` | Total de segundos gastos em todas as requests |
| `_count` | Total de requests |

### Labels

| Label | Exemplo | Descricao |
|-------|---------|-----------|
| `method` | `GET` | Metodo HTTP |
| `status_code` | `200` | Codigo HTTP retornado |
| `webhook_path` | `294febd8-...` | UUID do webhook |
| `workflow_id` | `KhcGg7EmAMoa7Bmv` | ID do workflow |

### PromQL uteis para Zabbix

| Painel | PromQL |
|--------|--------|
| Request rate por workflow | `sum by (workflow_id) (rate(n8n_webhook_request_duration_seconds_count[5m]))` |
| p95 latency global | `histogram_quantile(0.95, sum by (le) (rate(n8n_webhook_request_duration_seconds_bucket[5m])))` |
| p95 latency por workflow | `histogram_quantile(0.95, sum by (le, workflow_id) (rate(n8n_webhook_request_duration_seconds_bucket[5m])))` |
| Error rate (nao-2xx) | `sum by (workflow_id) (rate(n8n_webhook_request_duration_seconds_count{status_code!="2.."}[5m]))` |
| Avg duration | `rate(n8n_webhook_request_duration_seconds_sum[5m]) / rate(n8n_webhook_request_duration_seconds_count[5m])` |

---

## Metricas de Form Submission (v2.28.0+)

Disponiveis quando `N8N_METRICS_INCLUDE_FORM_METRICS=true`.

`n8n_form_submission_duration_seconds` — histograma (tempo do "usuario clica submit" ate "feedback na tela").

Labels: `status_code`, `form_path`, `workflow_id` (sem `method`, forms sao sempre POST).

| Painel | PromQL |
|--------|--------|
| Submission rate por workflow | `sum by (workflow_id) (rate(n8n_form_submission_duration_seconds_count[5m]))` |
| p95 processing time global | `histogram_quantile(0.95, sum by (le) (rate(n8n_form_submission_duration_seconds_bucket[5m])))` |
| Error rate (nao-2xx) | `sum by (workflow_id) (rate(n8n_form_submission_duration_seconds_count{status_code!="2.."}[5m]))` |

---

## Metricas Workflow Info (v2.28.0+)

Disponiveis quando `N8N_METRICS_INCLUDE_WORKFLOW_INFO=true`.

```promql
n8n_workflow_info{workflow_id="VaQPuPmx9tPpo6BX", workflow_name="My workflow"} 1
```

Join com outras metricas via `workflow_id` para nomes legiveis:

```promql
sum by (workflow_name) (
  rate(n8n_webhook_request_duration_seconds_count[5m])
  * on(workflow_id) group_left(workflow_name)
  n8n_workflow_info
)
```

---

## Consumindo metricas no Zabbix 7.0

### Abordagem 1: HTTP Agent + Preprocessing Prometheus

Zabbix 7.0 suporta preprocessing step do tipo **Prometheus pattern**. Configure:

1. Item tipo **HTTP Agent** apontando para `https://<n8n-host>/metrics`
2. Tipo de informacao: **Numerico (float)** ou **Texto** dependendo da metrica
3. Preprocessing: **Prometheus pattern** com o nome da metrica

Exemplo para jobs ativos:

```
n8n_scaling_mode_queue_jobs_active
```

### Abordagem 2: Dependent items

Criar um master item HTTP Agent que coleta `/metrics` (texto), e dependent items com preprocessing Prometheus pattern para cada metrica desejada.

---

## Referencias

- [Enable Prometheus metrics](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/configuration-examples/enable-prometheus-metrics.md)
- [Endpoints env vars](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/endpoints.md)
- [Visualize metrics with Grafana](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/visualize-metrics-with-grafana.md)
- [Monitor n8n](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/monitor-n8n.md)
- [n8n-observability (dashboards JSON)](https://github.com/n8n-io/n8n-observability)
