---
title: Projeto Zabbix WhatsApp Bot (n8n + Evolution API)
type: nota
status: rascunho
owner:
created: 2026-07-01
updated: 2026-07-01
review_date:
tags:
  - tipo/nota
  - status/rascunho
  - infraestrutura
  - automacao
  - n8n
  - zabbix
aliases: []
related: []
---

# Projeto Zabbix WhatsApp Bot (n8n + Evolution API)

> [!abstract] Resumo
> Projeto de automação para consultar o Zabbix via comandos no WhatsApp utilizando n8n como orquestrador e Evolution API como gateway. O objetivo é fornecer dados Enterprise-grade de diagnóstico de rede diretamente nos grupos de clientes e suporte.

## Indice

- [[#Objetivo]]
- [[#Contexto]]
- [[#Conteudo]]
- [[#Decisoes]]
- [[#Tarefas]]

## Objetivo

Criar um bot de atendimento e diagnóstico via WhatsApp. O bot responderá a comandos específicos trazendo dados em tempo real e consolidados do Zabbix, segmentando a resposta por contexto (BGP, BNG, CGNAT, etc) e atrelando o equipamento consultado ao ID do Grupo do WhatsApp (remoteJid).

## Contexto

- **Origem:** Ideia de automação de NOC para atendimento e monitoramento proativo.
- **Ambiente:** Zabbix API (Templates MikroTik ROSv7, SNMP, PPPoE), n8n (Orquestrador) e Evolution API (WhatsApp).
- **Escopo:** Leitura de dados do Zabbix formatados no WhatsApp. Não haverá comandos de escrita na rede neste primeiro momento (Read-only).

## Conteudo

### Arquitetura e Fluxo

1. **Evolution API** recebe a mensagem do WhatsApp e dispara um Webhook para o **n8n**.
2. **n8n** atua como cérebro:
   - Identifica o `remoteJid` (ID do grupo) para descobrir qual equipamento/cliente consultar.
   - Identifica o comando (`/status`, `/status bgp`, etc).
   - Consulta a Zabbix API (`item.get`, `trigger.get`, etc).
   - Formata a mensagem.
3. **n8n** faz o POST de volta para a Evolution API enviar no grupo.

### Comandos Mapeados

#### 1. `/status` (Resumo Geral)
Traz uma visão consolidada do equipamento associado àquele grupo.
- **Tráfego:** Atual vs Ontem (1d timeshift).
- **Clientes:** Total PPPoE online.
- **Equipamento:** CPU, Memória, Uptime.
- **Alertas:** Top alertas ativos críticos.

#### 2. `/status bgp` (Roteamento)
- Status das sessões BGP (Established/Down).
- Quantidade de rotas recebidas (IPv4/IPv6).

#### 3. `/status bng` (Concentrador)
- Quantidade exata de sessões PPPoE online.
- Tráfego total agregado de Down/Up.

#### 4. `/status cgnat` (Tradução)
- Número de conexões ativas (Connection Tracking).
- Portas alocadas / Dropped connections.

> [!info] Tabela de Roteamento (Auto-Discovery)
> O n8n **NÃO** terá uma tabela estática. A inteligência será 100% dinâmica (Zero-touch):
> 1. O n8n consulta a API do Zabbix (`user.get`) buscando qual Usuário possui o Media (WhatsApp) cadastrado com o número/ID do grupo.
> 2. Ao achar o usuário, pega o **User Group** associado (ex: `WINSNET`).
> 3. O n8n faz um `host.get` no Zabbix filtrando hosts que tenham a palavra `WINSNET`.
> 4. Com base no comando (`/status bgp`), o n8n procura na lista qual Host possui `BGP` no nome (ex: `BGP-WINSNET` ou `BGP-CGNAT-BNG-WINSNET`).
> 5. Obtém o `hostid` exato e executa a requisição de itens.

## Decisoes

| Data | Decisao | Motivo |
| :--- | :--- | :--- |
| 2026-07-01 | Divisão por subcomandos (BGP, BNG, CGNAT) | Evitar poluição no grupo com dados irrelevantes; entregar a informação exata solicitada. |
| 2026-07-01 | Vínculo HostID <> GrupoID | Automação multi-tenant; o cliente não precisa saber o IP do equipamento. |

## Tarefas

- [ ] Subir container do n8n.
- [ ] Configurar credencial da Zabbix API no n8n.
- [ ] Configurar credencial da Evolution API no n8n.
- [ ] Criar o fluxo "Switch" no n8n para tratar o Webhook de entrada.
- [ ] Desenvolver as chamadas HTTP JSON-RPC para cada comando no Zabbix.
