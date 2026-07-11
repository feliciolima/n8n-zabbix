# Zabbix WhatsApp ZeroTouch

## Arquivos

- `Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json`: sincroniza o cache interno do n8n.
- `Zabbix_WhatsApp_ZeroTouch_Runtime.json`: recebe comandos, enfileira por `remoteJid` e processa texto/graficos pelo webhook interno.
- `scripts/generate_zerotouch_workflows.mjs`: fonte canonica dos dois exports acima.
- `queue-coordinator/`: fila FIFO atomica, leases, retries e DLQ em Redis.

## Variaveis de ambiente

No n8n Community, configure no `.env`/`docker-compose.yml` dos containers do n8n:

- `ZABBIX_URL`: exemplo `http://zabbix-frontend:8080/api_jsonrpc.php`
- `ZABBIX_API_TOKEN`: token da API do Zabbix
- `ZABBIX_WEB_URL` (opcional): base do frontend para `chart.php`, ex. `http://zabbix-frontend:8080` (se omitido, deriva de `ZABBIX_URL`)
- `ZABBIX_USERNAME` / `ZABBIX_PASSWORD`: usuario de leitura para extrair PNG via `user.login` + `chart.php`
- `EVOLUTION_API_URL`: exemplo `http://evolution-api:8080`
- `EVOLUTION_API_KEY`: fallback caso o webhook nao envie `apikey`
- `EVOLUTION_INSTANCE`: fallback caso o webhook nao envie `instance`
- `QUEUE_COORDINATOR_URL`: exemplo `http://queue-coordinator:8080`
- `QUEUE_COORDINATOR_TOKEN`: segredo compartilhado com o coordinator

O workflow nao grava token/API key no JSON. As chamadas HTTP usam `$env["NOME_DA_VARIAVEL"]`.

Exemplo em `docker-compose.yml`:

```yaml
environment:
  - ZABBIX_URL=http://zabbix-frontend:8080/api_jsonrpc.php
  - ZABBIX_API_TOKEN=coloque_o_token_aqui
  - ZABBIX_WEB_URL=http://zabbix-frontend:8080
  - ZABBIX_USERNAME=usuario_leitura
  - ZABBIX_PASSWORD=senha_leitura
  - EVOLUTION_API_URL=http://evolution-api:8080
  - EVOLUTION_API_KEY=coloque_a_key_aqui
  - EVOLUTION_INSTANCE=sua_instancia
  - N8N_BLOCK_ENV_ACCESS_IN_NODE=false
```

Depois de alterar o ambiente, recrie/reinicie os containers do n8n para o editor, webhook e worker receberem as mesmas variaveis.

Os exports atuais nao dependem de `$env` dentro de Code node, mas `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` ajuda se voce editar algum Code node depois para ler environment variables diretamente.

## Cache interno

O cache usa o node **Data Table** do n8n, tabela `zabbix_whatsapp_cache`.

Colunas:

- `remoteJid`
- `clientName`
- `hostgroupName`
- `cacheUpdatedAt`
- `cacheJson`

Para o volume previsto, ate cerca de 100 hosts e 10-20 usuarios, essa tabela e suficiente. O cache guarda apenas metadados compactos: cliente, hostgroup, hosts, capacidades e hostids por capacidade.

## Como importar

1. Importe `Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json`.
2. Execute manualmente o Discovery uma vez para criar a Data Table.
3. Importe `Zabbix_WhatsApp_ZeroTouch_Runtime.json`.
4. No Runtime, abra o node `Execute Discovery Sync` e selecione o workflow importado `Zabbix WhatsApp ZeroTouch - Discovery Sync`.
5. Ative o Discovery para rodar a cada 15 minutos.
6. Suba Redis e `queue-coordinator` conforme `queue-coordinator/README.md`.
7. Configure no n8n `QUEUE_COORDINATOR_URL` e o mesmo `QUEUE_COORDINATOR_TOKEN` do coordinator.
8. No coordinator, aponte `N8N_QUEUE_WORKER_URL` para `/webhook/zabbix-whatsapp-zerotouch-queue-worker`.
9. Configure a Evolution API para chamar o webhook público `zabbix-whatsapp-zerotouch`.
10. No Runtime, confira `ZABBIX_USERNAME`/`ZABBIX_PASSWORD` (e opcionalmente `ZABBIX_WEB_URL`) para extracao de PNG.
11. Ative o Runtime somente depois de `/readyz` do coordinator responder `200`.

### `/consumo` e `/saude` com graficos

No `Zabbix_WhatsApp_ZeroTouch_Runtime.json`:

| Comando | Texto | Graficos |
|---------|-------|----------|
| `/consumo` / `/consumo 3h` | sim (resumo) | agora + ontem (por operadora) |
| `/consumo atual` / `/consumo atual 3h` | nao | so janela atual |
| `/consumo ontem` / `/consumo ontem 12h` | nao | so ontem no mesmo horario |
| `/saude` / `/saude 3h` | sim (CPU/mem/temp + delta mem 24h) | CPU + Mem + Temp · agora + ontem (por host) |
| `/saude atual` / `/saude atual 3h` | nao | so janela atual |
| `/saude ontem` / `/saude ontem 12h` | nao | so ontem no mesmo horario |
| `/status` | saude em texto | **sem** graficos de saude (anti-spam) |

Janela padrao: **6h**. Aceita `Nh` ou `Nd` (ex. `3h`, `1d`), limitada a **1h–48h**. Fora da faixa volta para 6h (silencioso).

Conta Zabbix para `N` horas:

- atual: `from=now-Nh` → `to=now`
- ontem: `from=now-(24+N)h` → `to=now-24h`

Fluxo:

1. Envia o texto resumido quando o comando nao for `atual`/`ontem`.
2. Faz **login WEB** no frontend (`index.php` com user/senha) para obter cookie `zbx_session`.
   - O token da API (`ZABBIX_API_TOKEN`) **nao** autentica `chart.php` no Zabbix 7.
3. Monta a lista de charts e extrai PNG(s) com a janela pedida (+ `profileIdx` obrigatorio):
   - **Consumo**: por link UPSTREAM/UPLINK com consumo >= 10 Mb/s; preferir graph `Network traffic` (`chart2.php`); fallback `chart.php` in+out.
   - **Saude**: por host — 1 PNG multi-item de CPU (todos os cores), 1 de memoria, 1 de temperatura (sensor com maior lastvalue); memoria/temp preferem `graph.get` + `chart2.php`.
4. Envia as imagens via Evolution `message/sendMedia` (base64 puro), na ordem estavel.

Importante no Zabbix 7: sem `profileIdx`, `from`/`to` sao ignorados e o frontend usa o periodo
default (tipicamente 1h), gerando grafico "errado" mesmo com caption de 6h.

Se o node `Download Consumo Charts` retornar `skip: true`, leia `reason`/`errors` no output (login falhou ou resposta nao era PNG).

## Regras de discovery

- Fonte oficial do vinculo: `user.get` com `selectMedias` e `selectUsrgrps`.
- O `remoteJid` precisa estar no `sendto` de uma media ativa do usuario.
- O usuario deve ter exatamente um User Group de cliente.
- O Host Group e encontrado por nome contendo o User Group.
- Os hosts sao classificados por item keys, nao pelo nome do host.

## Comandos suportados

- `/ajuda`, `/help` ou `/comandos` — lista os comandos (sem consultar Zabbix)
- `/status`
- `/bgp` ou `/status bgp`
- `/bng` ou `/status bng`
- `/cgnat` ou `/status cgnat`
- `/consumo` ou `/status consumo` — texto resumido + graficos (agora e ontem, por operadora)
- `/consumo 3h` — igual ao `/consumo`, mas com janela de 3 horas (default 6h; aceita `Nh` ou `Nd`, 1h–48h)
- `/consumo atual` / `/consumo atual 3h` — so graficos da janela atual (sem texto)
- `/consumo ontem` / `/consumo ontem 12h` — so graficos de ontem no mesmo horario (sem texto)
- `/saude` ou `/status saude` — texto + graficos CPU/mem/temp (agora e ontem)
- `/saude 3h` — igual, com janela de 3 horas
- `/saude atual` / `/saude atual 3h` — so graficos da janela atual
- `/saude ontem` / `/saude ontem 12h` — so graficos de ontem no mesmo horario
- `/sfp` ou `/status sfp`
- `/ptp` ou `/status ptp`
- `/ping` ou `/status ping`

## Validacao inicial

1. Rode o Discovery manualmente.
2. Confira se a Data Table `zabbix_whatsapp_cache` recebeu linhas.
3. Envie `/bgp` em um grupo com `remoteJid` cadastrado no Zabbix.
4. Teste `/status` depois que o cache estiver populado.
5. Se o Runtime responder erro de workflow, ajuste o node `Execute Discovery Sync` para apontar para o ID real do Discovery.
