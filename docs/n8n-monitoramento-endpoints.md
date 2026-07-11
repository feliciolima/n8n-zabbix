# n8n — Monitoramento via Endpoints

> **n8n**: v2.29.2 | **Zabbix**: v7.0.27

## Health Check Endpoints

O n8n expoe 3 endpoints HTTP para monitoramento de estado da instancia (self-hosted).

### `GET /healthz`

- Retorna **200** se a instancia esta acessivel.
- **Nao** verifica estado do banco de dados.
- Sempre ativo na instancia principal.
- Em queue mode, workers precisam de `QUEUE_HEALTH_CHECK_ACTIVE=true`.

### `GET /healthz/readiness`

- Retorna **200** somente quando o **banco de dados esta conectado e migrado**.
- Diferenca do `/healthz`: garante que a instancia pode aceitar trafego.

### Customizacao do path

Use a env var `N8N_ENDPOINT_HEALTH` para alterar o path padrao `healthz`:

```bash
N8N_ENDPOINT_HEALTH=healthz
```

---

## Metrics Endpoint

### `GET /metrics`

- Exibe metricas no formato **Prometheus** (plain-text).
- **Desabilitado por padrao** — requer `N8N_METRICS=true`.
- **Nao disponivel no n8n Cloud** (apenas self-hosted).
- Nao exponha publicamente (contem dados sensiveis de operacao).

```bash
export N8N_METRICS=true
```

---

## Configuracao no Zabbix 7.0

### Item: Disponibilidade n8n (HTTP Agent)

| Campo | Valor |
|-------|-------|
| **Tipo** | HTTP Agent |
| **URL** | `https://<n8n-host>/healthz` |
| **Tipo de informacao** | Numerico (unsigned) |
| **Preprocessamento** | Regex: `200 => 1`, `<200 => 0` |

### Item: Readiness n8n (HTTP Agent)

| Campo | Valor |
|-------|-------|
| **Tipo** | HTTP Agent |
| **URL** | `https://<n8n-host>/healthz/readiness` |
| **Tipo de informacao** | Numerico (unsigned) |

### Trigger: n8n indisponivel

```
last(/n8n/healthz.status) = 0
```

### Trigger: n8n nao pronto (DB)

```
last(/n8n/healthz.readiness) = 0
```

### Item: Metricas Prometheus (HTTP Agent)

| Campo | Valor |
|-------|-------|
| **Tipo** | HTTP Agent |
| **URL** | `https://<n8n-host>/metrics` |
| **Tipo de informacao** | Texto |
| **Preprocessamento** | Prometheus pattern (Zabbix 7.0 suporta) |

---

## Env vars de endpoints

| Variavel | Tipo | Default | Descricao |
|----------|------|---------|-----------|
| `N8N_METRICS` | Boolean | `false` | Habilita `/metrics` |
| `N8N_ENDPOINT_REST` | String | `rest` | Path do REST API |
| `N8N_ENDPOINT_WEBHOOK` | String | `webhook` | Path de webhooks |
| `N8N_ENDPOINT_WEBHOOK_TEST` | String | `webhook-test` | Path de webhook de teste |
| `N8N_ENDPOINT_WEBHOOK_WAIT` | String | `webhook-waiting` | Path de webhook waiting |
| `N8N_ENDPOINT_HEALTH` | String | `healthz` | Path do health check |
| `QUEUE_HEALTH_CHECK_ACTIVE` | Boolean | `false` | Habilita health em workers |

---

## Referencias

- [Monitor n8n](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/monitor-n8n.md)
- [Endpoints env vars](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/endpoints.md)
- [Enable Prometheus metrics](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/configuration-examples/enable-prometheus-metrics.md)
- [Visualize metrics with Grafana](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/visualize-metrics-with-grafana.md)
