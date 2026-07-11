# Codex Rules For This n8n Workflow Folder

- Responda em portugues brasileiro conciso. Use ingles para comandos, filenames, node names, identifiers e codigo.
- Antes de editar, inspecione o estado real dos arquivos e preserve mudancas do usuario.
- Nao faca commit a menos que o usuario peca explicitamente.
- Use `rtk` ao executar comandos de shell neste projeto.

## Fonte canonica

- `scripts/generate_zerotouch_workflows.mjs` e a fonte canonica dos workflows ZeroTouch.
- Edite primeiro o gerador, depois regenere os JSONs com:

```bash
rtk proxy node scripts/generate_zerotouch_workflows.mjs
```

- Os JSONs gerados/importaveis sao:
  - `Zabbix_WhatsApp_ZeroTouch_Runtime.json`
  - `Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json`

## Escopo

- Nao edite `Zabbix WhatsApp Bot.json` sem pedido explicito do usuario. Ele e o bot antigo.
- Mantenha compatibilidade com keys antigas e novas do Zabbix quando templates mudarem.
- Nao remova suporte antigo de keys a menos que o usuario peca.
- Mudancas de formatter devem preservar o comportamento silencioso: se nao houver dado util, retorne `[]`.

## Regras de n8n Code Node

- Todo item retornado precisa ter `json` como objeto.
- Em `runOnceForAllItems`, retorne array:

```js
return [{ json: { ok: true } }];
return [];
```

- Em `runOnceForEachItem`, retorne um unico objeto:

```js
return { json: { ok: true } };
```

- Nunca retorne `[{ json: ... }]` dentro de `runOnceForEachItem`.
- Para erro `A 'json' property isn't an object`, confira primeiro o shape de retorno do Code node.

## Validacao obrigatoria

- Depois de regenerar, valide os JSONs:

```bash
rtk proxy node - <<'NODE'
const fs = require('fs');
for (const file of [
  'Zabbix_WhatsApp_ZeroTouch_Runtime.json',
  'Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json',
]) {
  JSON.parse(fs.readFileSync(file, 'utf8'));
}
console.log('JSON OK');
NODE
```

- Valide o shape dos Code nodes:

```bash
rtk proxy node - <<'NODE'
const fs = require('fs');
const runtime = JSON.parse(fs.readFileSync('Zabbix_WhatsApp_ZeroTouch_Runtime.json', 'utf8'));
const bad = [];
for (const node of runtime.nodes) {
  if (node.type !== 'n8n-nodes-base.code') continue;
  const code = node.parameters.jsCode || '';
  if (node.parameters.mode === 'runOnceForEachItem' && /return\s*\[/.test(code)) bad.push(node.name);
}
console.log(bad.length ? `BAD ${bad.join(', ')}` : 'Code node return shape OK');
NODE
```

- Para mudancas no formatter, extraia o node `Format Response` do runtime e simule com mocks de `$`, `$input` e itens reais/representativos.
- Teste casos vazios quando a regra esperada for ficar silencioso.

## Padroes do bot

- Workflow ativo para importar: `Zabbix_WhatsApp_ZeroTouch_Runtime.json`.
- Discovery importavel: `Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json`.
- O formatter deve ser adequado para WhatsApp: texto curto, blocos claros, bullets simples e valores tecnicos em crase.
- Nao vaze mensagens internas de erro para cliente final quando o comportamento desejado for silencio.
- Filtros importantes atuais:
  - PTP `N/A`, vazio ou nao numerico nao deve aparecer.
  - Enlace optico com RX/TX zerados nao deve aparecer.
  - Consumo abaixo de 10 Mb/s nao deve aparecer.
  - `UPLINK` deve ser tratado como upstream.

## Revisao final

- Antes de responder, confira o status focado:

```bash
rtk git status --short -- scripts/generate_zerotouch_workflows.mjs Zabbix_WhatsApp_ZeroTouch_Runtime.json Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json "Zabbix WhatsApp Bot.json"
```

- Informe quais arquivos foram alterados e qual JSON importar.
