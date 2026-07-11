# n8n + Zabbix — Links de Referencia

> Indice consolidado de documentacao, ferramentas e projetos de comunidade.

---

## Documentacao Oficial n8n

| Topico | Link |
|--------|------|
| n8n Docs (home) | https://docs.n8n.io/ |
| Sitemap completo | https://docs.n8n.io/sitemap.md |
| Full text corpus (llms) | https://docs.n8n.io/llms-full.txt |

### Deploy e Configuracao

| Topico | Link |
|--------|------|
| Monitor n8n (health/metrics) | https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/monitor-n8n.md |
| Enable Prometheus metrics | https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/configuration-examples/enable-prometheus-metrics.md |
| Visualize metrics with Grafana | https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/visualize-metrics-with-grafana.md |
| Trace with OpenTelemetry | https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/trace-executions-with-opentelemetry.md |
| Endpoints env vars | https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/endpoints.md |
| Logs env vars | https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/logs.md |
| Enable queue mode | https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/enable-queue-mode.md |
| Measure performance | https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/measure-performance.md |

### API e Integracao

| Topico | Link |
|--------|------|
| API Reference (OpenAPI) | https://docs.n8n.io/connect/n8n-api/api-reference.md |
| API Authentication | https://docs.n8n.io/connect/n8n-api/authentication.md |
| API Pagination | https://docs.n8n.io/connect/n8n-api/pagination.md |
| Zabbix credentials (n8n) | https://docs.n8n.io/integrations/builtin/credentials/zabbix.md |
| HTTP Request node | https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest.md |
| Custom API operations | https://docs.n8n.io/integrations/builtin/custom-api-actions-for-existing-nodes.md |
| n8n node (cross-instance) | https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.n8n.md |

### AI

| Topico | Link |
|--------|------|
| Chat Trigger | https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-langchain.chattrigger.md |
| AI Assistant env vars | https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/ai-assistant.md |
| Use metrics to measure quality | https://docs.n8n.io/build/integrate-ai/test-and-improve-ai-workflows/use-metrics-to-measure-quality.md |

---

## GitHub — Ferramentas e Dashboards

| Projeto | Link | Descricao |
|---------|------|-----------|
| **n8n-observability** (oficial) | https://github.com/n8n-io/n8n-observability | Dashboards Grafana oficiais para metricas n8n |
| **zabbix-n8n-ai-alerts** | https://github.com/CleberDevOps/zabbix-n8n-ai-alerts | Alertas Zabbix com analise ChatGPT via n8n |
| **noc-automation** | https://github.com/welbertsimoes/noc-automation | NOC automation: Zabbix + n8n + GLPI + Teams |
| **zabbix-n8n-msp** | https://github.com/mspcopilot/zabbix-n8n-msp | Zabbix integrado com n8n, ConnectWise, Halo, Autotask |
| **n8n-o11y** | https://github.com/waynemorphic/n8n-o11y | n8n observability com Prometheus + Loki + dashboard customizado |
| **n8n-watchdog** | https://github.com/danielcisne/n8n-watchdog | Dashboard observability React/TypeScript para n8n |

---

## Documentacao Oficial Zabbix

| Topico | Link |
|--------|------|
| Zabbix API (geral) | https://www.zabbix.com/documentation/current/en/manual/api |
| API: Authentication | https://www.zabbix.com/documentation/current/en/manual/api#authentication |
| API: item.get | https://www.zabbix.com/documentation/current/en/manual/api/reference/item/get |
| API: trigger.get | https://www.zabbix.com/documentation/current/en/manual/api/reference/trigger/get |
| API: problem.get | https://www.zabbix.com/documentation/current/en/manual/api/reference/problem/get |
| API: history.get | https://www.zabbix.com/documentation/current/en/manual/api/reference/history/get |
| Webhook media type | https://www.zabbix.com/documentation/current/en/manual/config/notifications/media/webhook |
| HTTP Agent items | https://www.zabbix.com/documentation/current/en/manual/config/items/itemtypes/http |
| Prometheus preprocessing | https://www.zabbix.com/documentation/current/en/manual/config/items/preprocessing/prometheus |

---

## Notas de Versao

### n8n 2.29.2
- Webhook metrics (`N8N_METRICS_INCLUDE_WEBHOOK_METRICS`) — disponivel desde v2.28.0
- Form metrics (`N8N_METRICS_INCLUDE_FORM_METRICS`) — disponivel desde v2.28.0
- Workflow info (`N8N_METRICS_INCLUDE_WORKFLOW_INFO`) — disponivel desde v2.28.0

### Zabbix 7.0.27
- Suporte nativo a preprocessing **Prometheus pattern** (diretamente no HTTP Agent)
- Dependent items com Prometheus preprocessing
- Webhook media type melhorado (suporte a scripts JavaScript para transformacao)

---

## Projeto Atual

Repositorio: `Templates/n8n`

```
.
├── Projeto_Zabbix_WhatsApp.md    ← Bot WhatsApp + Zabbix via n8n
├── docs/
│   ├── n8n-monitoramento-endpoints.md
│   ├── n8n-metricas-prometheus.md
│   ├── n8n-zabbix-integration-guide.md
│   └── n8n-zabbix-links-referencia.md
├── templates-zabbix/
│   └── ... (templates MikroTik existentes)
├── Zabbix WhatsApp Bot.json
└── Zabbix_WhatsApp_Workflow.json
```
