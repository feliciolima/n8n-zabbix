import { writeFileSync } from 'node:fs';

const tableName = 'zabbix_whatsapp_cache';
const cacheSchemaVersion = 2;

const capabilityCatalog = {
  bgp: {
    searchKeys: ['rosv6.bgp.sessions.raw', 'rosv6.bgp.session.state', 'rosv6.bgp.session.rcvd', 'rosv6.bgp.session.uptime', 'rosv7.bgp.sessions.raw', 'rosv7.bgp.session.state', 'rosv7.bgp.session.rcvd', 'rosv7.bgp.session.uptime'],
  },
  bng: {
    searchKeys: ['mikrotik.pppoe.total.connections', 'pppoe.service.', 'rosv7.pppoe.total.connections', 'rosv7.pppoe.service.active['],
  },
  consumo: { searchKeys: ['net.if.in[', 'net.if.out['] },
  cgnat: { searchKeys: ['net.if.in[', 'net.if.out['] },
  saude_cpu: { searchKeys: ['system.cpu.util['] },
  saude_memory: { searchKeys: ['vm.memory.util['] },
  saude_temp: { searchKeys: ['sensor.temp.value['] },
  sfp: {
    searchKeys: ['sfp.rx[', 'sfp.tx[', 'sfp.[rx.', 'sfp.[tx.', 'interface.[tx.', 'rosv7.sfp.rx[', 'rosv7.sfp.tx['],
  },
  ptp: { searchKeys: ['mimosa.radio.signal', 'ubntStaSignal[', 'signal'] },
  ping: { searchKeys: ['remote.ping.loss[', 'remote.ping.rtt[', 'rosv7.remote.ping.loss[', 'rosv7.remote.ping.rtt['] },
};

const commandCatalog = [
  { id: 'help', command: 'help', canonical: '/ajuda', aliases: ['/ajuda', '/help', '/comandos'], section: 'Geral', help: '• `/ajuda` — lista de comandos disponíveis', always: true },
  { id: 'status', command: 'all', canonical: '/status', aliases: ['/status'], capabilities: ['bgp', 'bng', 'consumo', 'saude_cpu', 'saude_memory', 'saude_temp'], match: 'any', section: 'Geral', help: '• `/status` — resumo geral da rede' },
  { id: 'bgp', command: 'bgp', canonical: '/bgp', aliases: ['/bgp', '/status bgp'], capabilities: ['bgp'], match: 'any', section: 'Operação', help: '• `/bgp` — sessões BGP' },
  { id: 'bng', command: 'bng', canonical: '/bng', aliases: ['/bng', '/status bng'], capabilities: ['bng'], match: 'any', section: 'Operação', help: '• `/bng` — clientes PPPoE' },
  { id: 'cgnat', command: 'cgnat', canonical: '/cgnat', aliases: ['/cgnat', '/status cgnat'], capabilities: ['cgnat', 'consumo'], match: 'any', section: 'Operação', help: '• `/cgnat` — links / consumo' },
  { id: 'consumo', command: 'consumo', canonical: '/consumo', aliases: ['/consumo', '/status consumo'], pattern: '^/(?:status )?consumo(?: (atual|ontem))?(?: (\\d+)\\s*([hd]))?$', capabilities: ['consumo'], match: 'any', section: 'Consumo', helpLines: ['• `/consumo` — texto + gráficos agora e ontem', '• `/consumo atual` — gráfico atual', '• `/consumo ontem` — gráfico de ontem', '• `/consumo atual 3h` — janela personalizada'] },
  { id: 'saude', command: 'saude', canonical: '/saude', aliases: ['/saude', '/status saude'], pattern: '^/(?:status )?saude(?: (cpu|mem|memoria|memory|temp|temperatura))?(?: (atual|ontem))?(?: (\\d+)\\s*([hd]))?$', capabilities: ['saude_cpu', 'saude_memory', 'saude_temp'], match: 'any', section: 'Operação', help: '• `/saude` — saúde dos equipamentos' },
  { id: 'saude_cpu', command: 'saude_atual', canonical: '/saude cpu atual', capabilities: ['saude_cpu'], match: 'any', section: 'Saúde', helpLines: ['• `/saude cpu atual` — gráfico de CPU', '• `/saude cpu ontem 3h` — histórico de CPU'] },
  { id: 'saude_memory', command: 'saude_atual', canonical: '/saude mem atual', capabilities: ['saude_memory'], match: 'any', section: 'Saúde', helpLines: ['• `/saude mem atual` — gráfico de memória', '• `/saude mem ontem 3h` — histórico de memória'] },
  { id: 'saude_temp', command: 'saude_atual', canonical: '/saude temp atual', capabilities: ['saude_temp'], match: 'any', section: 'Saúde', helpLines: ['• `/saude temp atual` — gráfico de temperatura', '• `/saude temp ontem 3h` — histórico de temperatura'] },
  { id: 'sfp', command: 'sfp', canonical: '/sfp', aliases: ['/sfp', '/status sfp'], capabilities: ['sfp'], match: 'any', section: 'Operação', help: '• `/sfp` — potência óptica' },
  { id: 'ptp', command: 'ptp', canonical: '/ptp', aliases: ['/ptp', '/status ptp'], capabilities: ['ptp', 'sfp'], match: 'any', section: 'Operação', help: '• `/ptp` — rádios / enlace' },
  { id: 'ping', command: 'ping', canonical: '/ping', aliases: ['/ping', '/status ping'], capabilities: ['ping'], match: 'any', section: 'Operação', help: '• `/ping` — latência e perda' },
];

function injectCatalogs(source, { commands = false, capabilities = false, cacheVersion = false } = {}) {
  const declarations = [];
  if (commands) declarations.push(`const COMMAND_CATALOG = ${JSON.stringify(commandCatalog)};`);
  if (capabilities) declarations.push(`const CAPABILITY_CATALOG = ${JSON.stringify(capabilityCatalog)};`);
  if (cacheVersion) declarations.push(`const CACHE_SCHEMA_VERSION = ${cacheSchemaVersion};`);
  return `${declarations.join('\n')}\n${source}`;
}

function code(fn) {
  const source = fn.toString();
  return source.slice(source.indexOf('{') + 1, source.lastIndexOf('}')).trim();
}

function node({ id, name, type, typeVersion, position, parameters = {}, credentials }) {
  const result = { parameters, id, name, type, typeVersion, position };
  if (credentials) result.credentials = credentials;
  return result;
}

function codeParameters(jsCode, mode = 'runOnceForAllItems') {
  return { mode, jsCode };
}

function dataTableId() {
  return { __rl: true, mode: 'name', value: tableName };
}

function zabbixRequest(method, paramsExpression, id) {
  return {
    method: 'POST',
    url: "={{ $env[\"ZABBIX_URL\"] || 'http://zabbix-frontend:8080/api_jsonrpc.php' }}",
    sendHeaders: true,
    headerParameters: {
      parameters: [
        { name: 'Authorization', value: "={{ 'Bearer ' + $env[\"ZABBIX_API_TOKEN\"] }}" },
        { name: 'Content-Type', value: 'application/json' },
      ],
    },
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({ jsonrpc: '2.0', method: '${method}', params: ${paramsExpression}, id: ${id} }) }}`,
    options: {},
  };
}

function cacheFilter(valueExpression) {
  return {
    conditions: [
      {
        keyName: 'remoteJid',
        condition: 'eq',
        keyValue: valueExpression,
      },
    ],
  };
}

const buildCapabilityQueryCode = injectCatalogs(code(function () {
const hostResponse = $('Zabbix API - host.get').item.json;
const context = $('Select Hostgroup').item.json;
const hosts = hostResponse.result || [];

if (hosts.length === 0) {
  throw new Error(`Nenhum host encontrado no hostgroup ${context.hostgroupName}.`);
}

const capabilityKeys = [...new Set(
  Object.values(CAPABILITY_CATALOG).flatMap((definition) => definition.searchKeys || []),
)];

return {
  ...context,
  hosts: hosts.map((host) => ({
    hostid: host.hostid,
    name: host.name || host.host || host.hostid,
  })),
  zabbix_params: {
    output: ['itemid', 'name', 'key_', 'hostid', 'value_type'],
    selectHosts: ['hostid', 'name'],
    hostids: hosts.map((host) => host.hostid),
    search: { key_: capabilityKeys },
    searchByAny: true,
    limit: 10000,
  },
};
}), { capabilities: true });

const buildCachePayloadCode = injectCatalogs(code(function () {
const context = $('Build Capability Item Query').item.json;
const items = $json.result || [];

function matchesCapability(item, definition) {
  const key = String(item.key_ || '').toLowerCase();
  return (definition.searchKeys || []).some((pattern) => key.includes(String(pattern).toLowerCase()));
}

const hostMap = new Map(context.hosts.map((host) => [
  String(host.hostid),
  { ...host, capabilities: [] },
]));

for (const item of items) {
  const hostid = String(item.hostid || item.hosts?.[0]?.hostid || '');
  if (!hostid || !hostMap.has(hostid) || !item.key_) continue;

  const host = hostMap.get(hostid);
  for (const [capability, definition] of Object.entries(CAPABILITY_CATALOG)) {
    if (matchesCapability(item, definition) && !host.capabilities.includes(capability)) {
      host.capabilities.push(capability);
    }
  }
}

const hostNameCapabilityRules = [
  ['bgp', /\bBGP\b/i],
  ['bng', /\bBNG\b/i],
  ['cgnat', /(BORDA|\bCGNAT\b|\bCORE\b)/i],
];

for (const host of hostMap.values()) {
  const hostName = host.name || '';
  for (const [capability, matcher] of hostNameCapabilityRules) {
    if (matcher.test(hostName) && !host.capabilities.includes(capability)) {
      host.capabilities.push(capability);
    }
  }
}

const hosts = [...hostMap.values()].filter((host) => host.capabilities.length > 0);
const hostidsByCapability = {};

for (const host of hosts) {
  for (const capability of host.capabilities) {
    if (!hostidsByCapability[capability]) hostidsByCapability[capability] = [];
    hostidsByCapability[capability].push(host.hostid);
  }
}

const cache = {
  cacheSchemaVersion: CACHE_SCHEMA_VERSION,
  remoteJid: context.remoteJid,
  clientName: context.clientName,
  zabbixUser: context.zabbixUser,
  userGroupName: context.userGroupName,
  hostgroupId: context.hostgroupId,
  hostgroupName: context.hostgroupName,
  hosts,
  hostidsByCapability,
  cacheUpdatedAt: new Date().toISOString(),
};

return {
  remoteJid: cache.remoteJid,
  clientName: cache.clientName,
  hostgroupName: cache.hostgroupName,
  cacheUpdatedAt: cache.cacheUpdatedAt,
  cacheJson: JSON.stringify(cache),
  cache,
};
}), { capabilities: true, cacheVersion: true });

const buildItemsQueryCode = injectCatalogs(code(function () {
const commandCapabilities = {
  bgp: ['bgp'],
  bng: ['bng'],
  cgnat: ['cgnat', 'consumo'],
  consumo: ['consumo'],
  consumo_atual: ['consumo'],
  consumo_ontem: ['consumo'],
  saude: ['saude_cpu', 'saude_memory', 'saude_temp'],
  saude_atual: ['saude_cpu', 'saude_memory', 'saude_temp'],
  saude_ontem: ['saude_cpu', 'saude_memory', 'saude_temp'],
  sfp: ['sfp'],
  ptp: ['ptp', 'sfp'],
  ping: ['ping'],
  all: ['bgp', 'bng', 'consumo', 'saude_cpu', 'saude_memory', 'saude_temp'],
};

const hostNameCapabilityRules = {
  bgp: /\bBGP\b/i,
  bng: /\bBNG\b/i,
  cgnat: /(BORDA|\bCGNAT\b|\bCORE\b)/i,
};

return $input.all().flatMap((input) => {
  const conf = input.json;
  const cache = conf.cache;
  const wantedCapabilities = conf.requiredCapabilities || commandCapabilities[conf.command] || [];
  const hostids = new Set();
  const searchKeys = new Set();

  for (const capability of wantedCapabilities) {
    for (const hostid of cache.hostidsByCapability?.[capability] || []) {
      hostids.add(hostid);
    }
    const hostNameMatcher = hostNameCapabilityRules[capability];
    if (hostNameMatcher) {
      for (const host of cache.hosts || []) {
        if (hostNameMatcher.test(host.name || '')) hostids.add(host.hostid);
      }
    }
    for (const key of CAPABILITY_CATALOG[capability]?.searchKeys || []) {
      searchKeys.add(key);
    }
  }

  if (hostids.size === 0 || searchKeys.size === 0) return [];

  return [{
    json: {
      ...conf,
      nome_empresa: cache.clientName,
      equipamento: cache.hostgroupName,
      zabbix_params: {
        output: ['itemid', 'name', 'lastvalue', 'key_', 'value_type'],
        selectHosts: ['hostid', 'name'],
        hostids: [...hostids],
        filter: { status: '0' },
        search: { key_: [...searchKeys] },
        searchByAny: true,
        limit: 10000,
      },
    },
  }];
});
}), { capabilities: true });

const prepareHistoryCode = code(function () {
const items = $('Zabbix API - item.get').first().json.result || [];
const conf = $('Build Zabbix Items Query').first().json;

const now = Math.floor(Date.now() / 1000);
const targetTs = now - 86400;
const windowSeconds = 900;

const needsConsumptionHistory = ['consumo', 'cgnat', 'all'].includes(conf.command);
const needsSaudeHistory = ['saude', 'saude_atual', 'saude_ontem', 'all'].includes(conf.command);

const consumptionItems = needsConsumptionHistory
  ? items.filter((item) => (
      item.itemid &&
      item.name &&
      /(?:UPSTREAM|UPLINK)/i.test(item.name) &&
      item.key_ &&
      item.key_.startsWith('net.if.in[')
    ))
  : [];

// Memória ~24h: delta no texto de /saude e /status
const saudeHistoryItems = needsSaudeHistory
  ? items.filter((item) => (
      item.itemid &&
      item.key_ &&
      item.key_.startsWith('vm.memory.util[')
    ))
  : [];

const byHistoryType = {};

for (const item of [...consumptionItems, ...saudeHistoryItems]) {
  const historyType = String(item.value_type ?? '0');
  if (!['0', '3'].includes(historyType)) continue;
  if (!byHistoryType[historyType]) byHistoryType[historyType] = [];
  byHistoryType[historyType].push(item.itemid);
}

const historyTypes = Object.keys(byHistoryType).filter((historyType) => byHistoryType[historyType].length > 0);
if (historyTypes.length === 0) {
  return [{
    json: {
      ...conf,
      target_ts: targetTs,
      zabbix_history_params: {
        output: ['itemid', 'clock', 'value'],
        history: 0,
        itemids: ['0'],
        time_from: targetTs,
        time_till: targetTs,
        limit: 1,
      },
    },
  }];
}

return historyTypes.map((historyType) => {
  const itemids = [...new Set(byHistoryType[historyType] || [])];
  return {
    json: {
      ...conf,
      target_ts: targetTs,
      zabbix_history_params: {
        output: ['itemid', 'clock', 'value'],
        history: Number(historyType),
        itemids,
        time_from: targetTs - windowSeconds,
        time_till: targetTs + windowSeconds,
        sortfield: ['itemid', 'clock'],
        sortorder: 'DESC',
      },
    },
  };
});
});

const formatResponseCode = code(function () {
const items = $('Zabbix API - item.get').first().json.result || [];
const conf = $('Build Zabbix Items Query').first().json;

const historyRows = $input.all().flatMap((entry) => entry.json.result || []);
const targetTs = $('Prepare History 24h').first().json.target_ts || (Math.floor(Date.now() / 1000) - 86400);
const history24ByItemId = {};

for (const row of historyRows) {
  if (!row.itemid || row.value === undefined || row.value === null) continue;
  const current = history24ByItemId[row.itemid];
  const rowDistance = Math.abs(Number(row.clock) - targetTs);
  const currentDistance = current ? Math.abs(Number(current.clock) - targetTs) : Infinity;
  if (!current || rowDistance < currentDistance) history24ByItemId[row.itemid] = row;
}

const data = new Date();
const dataStr =
  data.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) +
  ' ' +
  data.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  });

let msg = `*${conf.nome_empresa} | Monitoramento da Rede*\n\n`;

const sessions = {};
const bngs = {};
const consumo_in = {};
const sfps = {};
const saude = {};
const pings = {};
const minConsumptionGbps = 0.01;

function ensureBng(hostName) {
  const host = hostName || 'BNG';
  if (!bngs[host]) bngs[host] = { total: null, services: {} };
  return bngs[host];
}

function cleanPeerName(name) {
  return String(name || '')
    .replace(/^(?:UPSTREAM|UPLINK)-/i, '')
    .replace(/-(?:UPSTREAM|UPLINK)$/i, '')
    .replace(/^\[(?:UPSTREAM|UPLINK)\]\s*/i, '')
    .replace(/\s*\[(?:UPSTREAM|UPLINK)\]\s*/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatUptime(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return '';

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${String(minutes).padStart(2, '0')}m`);
  return parts.join(' ');
}

function trimFixed(value, decimals) {
  return Number(value.toFixed(decimals)).toString();
}

function formatBitRateFromGbps(value) {
  const gbps = Number(value) || 0;
  const absGbps = Math.abs(gbps);
  if (absGbps >= 1) return `${trimFixed(gbps, 1)} Gbps`;

  const mbps = gbps * 1000;
  if (Math.abs(mbps) >= 1) return `${trimFixed(mbps, 0)} Mbps`;

  const kbps = gbps * 1000000;
  return `${trimFixed(kbps, 0)} Kbps`;
}

for (const item of items) {
  const hostName = item.hosts && item.hosts.length > 0 ? item.hosts[0].name : '';

  if (item.key_ === 'rosv6.bgp.sessions.raw' || item.key_ === 'rosv7.bgp.sessions.raw') {
    try {
      const raw = JSON.parse(item.lastvalue || '{}');
      const rawSessions = Array.isArray(raw) ? raw : (Array.isArray(raw.data) ? raw.data : []);
      for (const session of rawSessions) {
        const peer = String(session.SessionName || session.name || session.Name || session.RemoteIP || '').trim();
        if (!peer) continue;
        if (!sessions[peer]) sessions[peer] = {};
        const rawState = session.State ?? session.state ?? session.Established;
        if (rawState !== undefined) {
          sessions[peer].state = ['1', 'true', 'established', 'up'].includes(String(rawState).toLowerCase()) ? '1' : '0';
        }
        const received = session.PrefixCountReceived ?? session.ReceivedPrefixes ?? session.rcvd;
        if (received !== undefined) sessions[peer].rcvd = received;
        const uptime = session.Uptime ?? session.uptime;
        if (uptime !== undefined) sessions[peer].uptime = uptime;
      }
    } catch {
      // Itens dependentes continuam sendo a fonte quando o raw não for JSON válido.
    }
  } else if (item.key_.includes('pppoe.total') || item.key_.includes('mikrotik.pppoe.total.connections')) {
    ensureBng(hostName).total = item.lastvalue;
  } else if (item.key_.startsWith('pppoe.service.') || item.key_.startsWith('rosv7.pppoe.service.active[')) {
    const bng = ensureBng(hostName);
    let serviceName = item.name || item.key_;
    const match = item.name.match(/PPPoEs ativos em (.*?) \(/);
    if (match) {
      serviceName = match[1];
    } else {
      serviceName = serviceName.replace('PPPoEs ativos em ', '').replace('PPPoE ativos em ', '').trim();
    }
    bng.services[serviceName] = item.lastvalue;
  } else if (/(?:UPSTREAM|UPLINK)/i.test(item.name) && item.key_.startsWith('net.if.in[')) {
    const parenthesisMatch = item.name.match(/\(([^)]*(?:UPSTREAM|UPLINK)[^)]*)\)/i);
    const markerMatch = item.name.match(/(?:UPSTREAM|UPLINK)-([A-Za-z0-9_.-]+)|([A-Za-z0-9_.-]+)-(?:UPSTREAM|UPLINK)/i);
    const peerName = parenthesisMatch?.[1] || (markerMatch ? (markerMatch[1] || markerMatch[2]) : item.name);
    if (peerName) {
      const pName = peerName.toUpperCase();
      if (!pName.includes('V6') && !pName.includes('CGNAT')) {
        const currentGbps = Number(item.lastvalue) / 1000000000;
        const historyRow = history24ByItemId[item.itemid];
        const historyGbps = historyRow ? Number(historyRow.value) / 1000000000 : null;
        consumo_in[peerName] = {
          currentGbps,
          historyGbps,
          itemid: item.itemid,
          itemKey: item.key_,
          hostid: item.hosts?.[0]?.hostid || item.hostid || '',
          hostName,
        };
      }
    }
  } else if (item.key_.startsWith('system.cpu.util[')) {
    const hostid = item.hosts?.[0]?.hostid || item.hostid || '';
    if (!saude[hostName]) saude[hostName] = { hostid: hostid || '', cpu: [], mem: null, temp: [] };
    else if (hostid && !saude[hostName].hostid) saude[hostName].hostid = hostid;
    saude[hostName].cpu.push({
      itemid: item.itemid ? String(item.itemid) : '',
      value: Number(item.lastvalue),
    });
  } else if (item.key_.startsWith('vm.memory.util[')) {
    const hostid = item.hosts?.[0]?.hostid || item.hostid || '';
    if (!saude[hostName]) saude[hostName] = { hostid: hostid || '', cpu: [], mem: null, temp: [] };
    else if (hostid && !saude[hostName].hostid) saude[hostName].hostid = hostid;
    saude[hostName].mem = {
      itemid: item.itemid ? String(item.itemid) : '',
      value: Number(item.lastvalue),
    };
  } else if (item.key_.startsWith('sensor.temp.value[')) {
    const hostid = item.hosts?.[0]?.hostid || item.hostid || '';
    if (!saude[hostName]) saude[hostName] = { hostid: hostid || '', cpu: [], mem: null, temp: [] };
    else if (hostid && !saude[hostName].hostid) saude[hostName].hostid = hostid;
    saude[hostName].temp.push({
      itemid: item.itemid ? String(item.itemid) : '',
      value: Number(item.lastvalue),
      name: item.name || '',
    });
  } else if (item.key_.startsWith('sfp.rx[') || item.key_.startsWith('sfp.tx[') || item.key_.startsWith('sfp.[rx.') || item.key_.startsWith('sfp.[tx.') || item.key_.startsWith('interface.[tx.') || item.key_.startsWith('rosv7.sfp.rx[') || item.key_.startsWith('rosv7.sfp.tx[')) {
    const match = item.key_.match(/\[(.*?)\]/);
    if (match) {
      const rawPortId = match[1];
      const legacyBracketMatch = rawPortId.match(/^(?:rx|tx)\.(.+)$/i);
      const portId = legacyBracketMatch ? legacyBracketMatch[1] : rawPortId;
      const interfaceMatch = item.name.match(/Interface\s+(.+?):/i);
      const powerPrefixMatch = item.name.match(/^(?:RX|TX) Power:\s*(.+?)(?:\s+-|$)/i);
      const aliasMatch = item.name.match(/\(([^)]+)\)/);
      const portName = (interfaceMatch?.[1] || powerPrefixMatch?.[1] || aliasMatch?.[1] || portId).trim();
      const key = `${portId}_${hostName}`;
      if (!sfps[key]) sfps[key] = { port: portName, host: hostName, alias: '' };
      if (portName && sfps[key].port === portId) sfps[key].port = portName;
      if (item.key_.startsWith('sfp.rx[') || item.key_.startsWith('sfp.[rx.') || item.key_.startsWith('rosv7.sfp.rx[')) sfps[key].rx = item.lastvalue;
      if (item.key_.startsWith('sfp.tx[') || item.key_.startsWith('sfp.[tx.') || item.key_.startsWith('interface.[tx.') || item.key_.startsWith('rosv7.sfp.tx[')) sfps[key].tx = item.lastvalue;
      if (aliasMatch && !interfaceMatch && !powerPrefixMatch) sfps[key].alias = aliasMatch[1];
    }
  } else if (item.key_.includes('mimosa.radio.signal') || item.key_.startsWith('ubntStaSignal[') || item.name.includes('Sinal')) {
    if (!sfps.PTP) sfps.PTP = {};
    sfps.PTP[item.name] = item.lastvalue;
  } else if (item.key_.startsWith('remote.ping.') || item.key_.startsWith('rosv7.remote.ping.')) {
    const match = item.key_.match(/\[(.*?)\]/);
    if (match) {
      const peerName = item.name.replace(' - Loss', '').replace(' - RTT', '').replace('Loss', '').replace('RTT', '').trim();
      const nUpper = peerName.toUpperCase();
      const is_upstream =
        nUpper.includes('UPSTREAM') ||
        nUpper.includes('UPLINK') ||
        nUpper.includes('BGP') ||
        nUpper.includes('TRANSITO') ||
        nUpper.includes('TRÂNSITO') ||
        nUpper.includes('NORTH') ||
        nUpper.includes('CENTURY') ||
        nUpper.includes('ALGAR') ||
        nUpper.includes('VOGEL') ||
        nUpper.includes('HOSTFIBER') ||
        nUpper.includes('IX');
      const key = `${peerName}_${hostName}`;
      if (!pings[key]) pings[key] = { name: peerName, host: hostName, is_upstream };
      if (item.key_.includes('.loss[')) pings[key].loss = item.lastvalue;
      if (item.key_.includes('.rtt[')) pings[key].rtt = item.lastvalue;
    }
  } else {
    const match = item.key_.match(/\[(.*?)\]/);
    if (match && (item.key_.includes('bgp.session') || item.key_.includes('rosv7.bgp.session'))) {
      const peer = match[1];
      if (!sessions[peer]) sessions[peer] = {};
      if (item.key_.includes('state')) sessions[peer].state = item.lastvalue;
      if (item.key_.includes('rcvd')) sessions[peer].rcvd = item.lastvalue;
      if (item.key_.includes('uptime')) sessions[peer].uptime = item.lastvalue;
    }
  }
}

const monitoredHosts = [...new Set(
  items
    .map((item) => item.hosts && item.hosts.length > 0 ? item.hosts[0].name : '')
    .filter((host) => /(BORDA|BGP|BNG|CGNAT|CORE)/i.test(host || ''))
    .filter(Boolean)
)];

if (monitoredHosts.length > 0) {
  msg += '*Equipamento monitorado*\n';
  for (const host of monitoredHosts) msg += `- \`${host}\`\n`;
  msg += '\n';
}

const initialMsgLength = msg.length;

// Texto de saúde em /saude e /status. Charts só com /saude <métrica> atual|ontem.
if (conf.command === 'saude' || conf.command === 'all') {
  const hostNames = Object.keys(saude).sort((a, b) => {
    const maxCpu = (host) => {
      const vals = (saude[host].cpu || [])
        .map((c) => Number(c.value))
        .filter((v) => Number.isFinite(v));
      return vals.length ? Math.max(...vals) : -1;
    };
    return maxCpu(b) - maxCpu(a) || a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
  });

  if (hostNames.length > 0) {
    msg += '*Saúde do equipamento*\n';
    for (const host of hostNames) {
      const h = saude[host];
      if (hostNames.length > 1) msg += `Equipamento: \`${host}\`\n`;

      const cpuValues = (h.cpu || [])
        .map((c) => Number(c.value))
        .filter((v) => Number.isFinite(v));
      if (cpuValues.length > 0) {
        const avgCpu = cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length;
        const maxCpu = Math.max(...cpuValues);
        if (cpuValues.length > 1 && maxCpu - avgCpu >= 1) {
          msg += `- CPU: \`${avgCpu.toFixed(1)}%\` (máx core \`${maxCpu.toFixed(1)}%\`)\n`;
        } else {
          msg += `- CPU: \`${avgCpu.toFixed(1)}%\`\n`;
        }
      }

      if (h.mem && Number.isFinite(Number(h.mem.value))) {
        const memNow = Number(h.mem.value);
        let memLine = `- Memória: \`${memNow.toFixed(1)}%\``;
        const historyRow = h.mem.itemid ? history24ByItemId[h.mem.itemid] : null;
        if (historyRow && historyRow.value !== undefined && historyRow.value !== null) {
          const mem24 = Number(historyRow.value);
          if (Number.isFinite(mem24)) {
            const delta = memNow - mem24;
            if (Math.abs(delta) >= 0.1) {
              const arrow = delta > 0 ? '↑' : '↓';
              memLine += ` (${arrow} ${Math.abs(delta).toFixed(1)} pp vs 24h)`;
            } else {
              memLine += ' (estável vs 24h)';
            }
          }
        }
        msg += `${memLine}\n`;
      }

      const tempValues = (h.temp || [])
        .map((t) => Number(t.value))
        .filter((v) => Number.isFinite(v));
      if (tempValues.length > 0) {
        msg += `- Temperatura: \`${Math.max(...tempValues).toFixed(1)} °C\`\n`;
      }
    }
    msg += '\n';
  }
}

// Anexa item de saida (net.if.out) e hostid para o grafico Network traffic.
for (const peer of Object.keys(consumo_in)) {
  const c = consumo_in[peer];
  if (!c.itemKey || !c.itemKey.startsWith('net.if.in[')) continue;
  const outKey = c.itemKey.replace(/^net\.if\.in\[/, 'net.if.out[');
  const outItem = items.find((item) => {
    if (item.key_ !== outKey) return false;
    const itemHost = item.hosts?.[0]?.name || '';
    return !c.hostName || !itemHost || itemHost === c.hostName;
  });
  if (outItem?.itemid) c.itemidOut = outItem.itemid;
  if (!c.hostid) {
    c.hostid = outItem?.hosts?.[0]?.hostid || outItem?.hostid || c.hostid || '';
  }
  c.itemids = [c.itemid, c.itemidOut].filter(Boolean).map(String);
}

// Ordem estável por operadora: A (6h) + A (ontem), B (6h) + B (ontem)...
const consumoPeers = Object.entries(consumo_in)
  .filter(([, consumo]) => (Number(consumo.currentGbps) || 0) >= minConsumptionGbps)
  .sort((a, b) => cleanPeerName(a[0]).localeCompare(cleanPeerName(b[0]), 'pt-BR', { sensitivity: 'base' }));

// Bloco de texto de consumo só no /consumo (e em /cgnat|/status). /consumo atual|ontem = só gráficos.
const includeConsumoText = conf.command === 'consumo' || conf.command === 'cgnat' || conf.command === 'all';
if (includeConsumoText) {
  if (consumoPeers.length > 0) {
    msg += '*Consumo atual*\n';
    let total_in = 0;
    let total_24h = 0;
    let has_24h = false;
    for (const [peer, c] of consumoPeers) {
      const gbps = Number(c.currentGbps) || 0;
      const gbps24 = c.historyGbps !== null && c.historyGbps !== undefined ? Number(c.historyGbps) : null;
      total_in += gbps;
      msg += `- Link: \`${cleanPeerName(peer)}\`\n`;
      msg += `- Uso atual: \`${formatBitRateFromGbps(gbps)}\`\n`;
      if (gbps24 !== null && !Number.isNaN(gbps24)) {
        has_24h = true;
        total_24h += gbps24;
      }
    }
    msg += `- Total em uso: \`${formatBitRateFromGbps(total_in)}\`\n\n`;
  }
}

const chartWindowsByCommand = {
  // /consumo: par completo por operadora (agora + ontem)
  consumo: ['current', 'yesterday'],
  // só a janela pedida
  consumo_atual: ['current'],
  consumo_ontem: ['yesterday'],
};
// Bare /saude = só texto. Charts exigem métrica + atual|ontem.
const saudeChartWindowsByCommand = {
  saude_atual: ['current'],
  saude_ontem: ['yesterday'],
};
const chartWindows = chartWindowsByCommand[conf.command] || [];
const saudeChartWindows = saudeChartWindowsByCommand[conf.command] || [];
const saudeMetricRaw = String(conf.saudeMetric || '').toLowerCase().trim();
const saudeMetric = (
  saudeMetricRaw === 'cpu' || saudeMetricRaw === 'memory' || saudeMetricRaw === 'temp'
)
  ? saudeMetricRaw
  : null;

// Janela flexível: /consumo|/saude atual 3h → now-3h; ontem → now-(24+N)h .. now-24h
const DEFAULT_CONSUMO_WINDOW_HOURS = 6;
const MIN_CONSUMO_WINDOW_HOURS = 1;
const MAX_CONSUMO_WINDOW_HOURS = 48;
let windowHours = Number(conf.chartWindowHours ?? conf.consumoWindowHours);
if (!Number.isFinite(windowHours) || windowHours < MIN_CONSUMO_WINDOW_HOURS || windowHours > MAX_CONSUMO_WINDOW_HOURS) {
  windowHours = DEFAULT_CONSUMO_WINDOW_HOURS;
}
windowHours = Math.round(windowHours);

function formatConsumoWindowLabel(hours) {
  const h = Number(hours) || DEFAULT_CONSUMO_WINDOW_HOURS;
  if (h === 24) return '1 dia';
  if (h % 24 === 0) {
    const days = h / 24;
    return days === 1 ? '1 dia' : `${days} dias`;
  }
  return h === 1 ? '1 hora' : `${h} horas`;
}

const windowLabel = String(
  conf.chartWindowLabel || conf.consumoWindowLabel || formatConsumoWindowLabel(windowHours),
).trim() || formatConsumoWindowLabel(windowHours);
const windowFileTag = windowHours === 24 ? '1d' : `${windowHours}h`;
const currentFrom = `now-${windowHours}h`;
const yesterdayFrom = `now-${24 + windowHours}h`;
const yesterdayTo = 'now-24h';

function safeFileToken(value, fallback) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || fallback;
}

const charts = [];
let sequence = 0;

if (chartWindows.length > 0) {
  for (const [peer, c] of consumoPeers) {
    if (!c.itemid) continue;
    const peerLabel = cleanPeerName(peer);
    const safePeer = safeFileToken(peerLabel, 'link');
    const itemids = (Array.isArray(c.itemids) && c.itemids.length > 0)
      ? c.itemids.map(String)
      : [String(c.itemid)];

    for (const window of chartWindows) {
      if (window === 'current') {
        charts.push({
          sequence: sequence++,
          window: 'current',
          kind: 'traffic',
          itemid: String(c.itemid),
          itemids,
          hostid: c.hostid ? String(c.hostid) : '',
          peer: peerLabel,
          hostName: c.hostName || '',
          from: currentFrom,
          to: 'now',
          caption: `Consumo ${peerLabel} — agora (últimas ${windowLabel})`,
          fileName: `consumo-${safePeer}-${windowFileTag}.png`,
        });
      } else if (window === 'yesterday') {
        charts.push({
          sequence: sequence++,
          window: 'yesterday',
          kind: 'traffic',
          itemid: String(c.itemid),
          itemids,
          hostid: c.hostid ? String(c.hostid) : '',
          peer: peerLabel,
          hostName: c.hostName || '',
          from: yesterdayFrom,
          to: yesterdayTo,
          caption: `Consumo ${peerLabel} — ontem no mesmo horário (últimas ${windowLabel})`,
          fileName: `consumo-${safePeer}-${windowFileTag}-ontem.png`,
        });
      }
    }
  }
}

// /saude <métrica> atual|ontem: 1 kind por host. Bare /saude e /status = sem charts.
if (saudeChartWindows.length > 0 && saudeMetric) {
  const hostNames = Object.keys(saude).sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
  );

  for (const hostName of hostNames) {
    const h = saude[hostName];
    const hostLabel = hostName || 'equipamento';
    const safeHost = safeFileToken(hostLabel, 'host');
    const hostid = h.hostid ? String(h.hostid) : '';

    const cpuItemids = (h.cpu || [])
      .map((c) => c.itemid)
      .filter(Boolean)
      .map(String);
    const memItemid = h.mem?.itemid ? String(h.mem.itemid) : '';
    let tempPick = null;
    for (const t of h.temp || []) {
      if (!t.itemid || !Number.isFinite(Number(t.value))) continue;
      if (!tempPick || Number(t.value) > Number(tempPick.value)) tempPick = t;
    }

    const metricSpecs = [];
    if (saudeMetric === 'cpu' && cpuItemids.length > 0) {
      metricSpecs.push({
        kind: 'cpu',
        label: 'CPU',
        itemid: cpuItemids[0],
        itemids: cpuItemids,
        // Vários cores: 1 PNG multi-item (evita spam de graph prototype por core)
        preferChartPhp: cpuItemids.length > 1,
      });
    }
    if (saudeMetric === 'memory' && memItemid) {
      metricSpecs.push({
        kind: 'memory',
        label: 'Memória',
        itemid: memItemid,
        itemids: [memItemid],
        preferChartPhp: false,
      });
    }
    if (saudeMetric === 'temp' && tempPick?.itemid) {
      metricSpecs.push({
        kind: 'temp',
        label: 'Temperatura',
        itemid: String(tempPick.itemid),
        itemids: [String(tempPick.itemid)],
        preferChartPhp: false,
      });
    }

    for (const metric of metricSpecs) {
      for (const window of saudeChartWindows) {
        const isYesterday = window === 'yesterday';
        charts.push({
          sequence: sequence++,
          window,
          kind: metric.kind,
          preferChartPhp: Boolean(metric.preferChartPhp),
          itemid: metric.itemid,
          itemids: metric.itemids,
          hostid,
          peer: hostLabel,
          hostName,
          from: isYesterday ? yesterdayFrom : currentFrom,
          to: isYesterday ? yesterdayTo : 'now',
          caption: isYesterday
            ? `Saúde ${hostLabel} — ${metric.label} ontem no mesmo horário (últimas ${windowLabel})`
            : `Saúde ${hostLabel} — ${metric.label} agora (últimas ${windowLabel})`,
          fileName: `saude-${safeHost}-${metric.kind}-${windowFileTag}${isYesterday ? '-ontem' : ''}.png`,
        });
      }
    }
  }
}

if (conf.command === 'bng' || conf.command === 'all') {
  let hasBng = false;
  let bngMsg = '*Clientes conectados agora*\n';
  for (const host in bngs) {
    const bng = bngs[host];
    let totalClientes = 0;
    if (bng.total !== null && bng.total !== undefined && Number(bng.total) > 0) {
      totalClientes = Number(bng.total);
    } else if (Object.keys(bng.services).length > 0) {
      totalClientes = Object.values(bng.services).map((v) => Number(v) || 0).reduce((a, b) => a + b, 0);
    }
    if (totalClientes > 0) {
      if (Object.keys(bngs).length > 1) bngMsg += `- Equipamento: \`${host}\`\n`;
      bngMsg += `- \`${totalClientes}\` acessos ativos no momento\n`;
      hasBng = true;
    }
  }
  if (hasBng) msg += bngMsg + '\n';
}

if (conf.command === 'bgp' || conf.command === 'all') {
  let hasBgp = false;
  let bMsg = '*Sessões BGP*\n';
  for (const peer in sessions) {
    const state = sessions[peer].state;
    if (state === undefined || state === null) continue;
    const rcvd = Number(sessions[peer].rcvd) || 0;
    const uptime = formatUptime(sessions[peer].uptime);
    const status = state == '1' ? 'UP' : 'DOWN';
    bMsg += `Peer \`${peer}\`\n- Status \`${status}\``;
    if (status === 'UP' && rcvd > 0) bMsg += ` | Rotas \`${rcvd}\``;
    if (status === 'UP' && uptime) bMsg += `\n- Uptime \`${uptime}\``;
    bMsg += '\n';
    hasBgp = true;
  }
  if (hasBgp) msg += bMsg + '\n';
}

if (conf.command === 'ping' || conf.command === 'all') {
  let hasPing = false;
  let pingMsg = '*Latência e perda*\n';
  const pingsPorHost = {};
  for (const key in pings) {
    const p = pings[key];
    if (conf.command === 'all' && !p.is_upstream) continue;
    const host = p.host || 'Sem host';
    if (!pingsPorHost[host]) pingsPorHost[host] = [];
    pingsPorHost[host].push(p);
  }
  for (const host in pingsPorHost) {
    if (Object.keys(pingsPorHost).length > 1) pingMsg += `- Equipamento: \`${host}\`\n`;
    for (const p of pingsPorHost[host]) {
      const parts = [];
      if (p.loss !== undefined && p.loss !== null) parts.push(`Perda: \`${Number(p.loss).toFixed(0)}%\``);
      if (p.rtt !== undefined && p.rtt !== null) parts.push(`Latência: \`${Number(p.rtt).toFixed(1)} ms\``);
      if (parts.length > 0) {
        pingMsg += `\`${p.name}\`\n`;
        pingMsg += `- ${parts.join(' | ')}\n`;
        hasPing = true;
      }
    }
  }
  if (hasPing) msg += pingMsg + '\n';
}

if (conf.command === 'sfp' || conf.command === 'ptp' || conf.command === 'all') {
  let enlaceMsg = '*Enlaces ópticos*\n';
  const enlacesPorHost = {};

  for (const key in sfps) {
    if (key === 'PTP') continue;
    const portData = sfps[key];
    if (portData.rx !== undefined || portData.tx !== undefined) {
      const host = portData.host || 'Sem equipamento';
      if (!enlacesPorHost[host]) enlacesPorHost[host] = [];
      let interfaceName = portData.port;
      if (portData.alias) interfaceName += ` (${portData.alias})`;
      enlacesPorHost[host].push({
        interfaceName,
        rx: portData.rx !== undefined && portData.rx !== null ? Number(portData.rx).toFixed(2) : 'N/A',
        tx: portData.tx !== undefined && portData.tx !== null ? Number(portData.tx).toFixed(2) : 'N/A',
      });
    }
  }

  let hasEnlace = false;
  for (const host in enlacesPorHost) {
    let hostMsg = '';
    const mergedIfaces = {};
    for (const iface of enlacesPorHost[host]) {
      if (!mergedIfaces[iface.interfaceName]) {
        mergedIfaces[iface.interfaceName] = { ...iface };
        continue;
      }
      if (mergedIfaces[iface.interfaceName].rx === 'N/A' && iface.rx !== 'N/A') mergedIfaces[iface.interfaceName].rx = iface.rx;
      if (mergedIfaces[iface.interfaceName].tx === 'N/A' && iface.tx !== 'N/A') mergedIfaces[iface.interfaceName].tx = iface.tx;
    }
    Object.values(mergedIfaces).sort((a, b) => a.interfaceName.localeCompare(b.interfaceName)).forEach((iface) => {
      const rxNum = Number(iface.rx);
      const txNum = Number(iface.tx);
      const hasRealRx = Number.isFinite(rxNum) && rxNum !== 0;
      const hasRealTx = Number.isFinite(txNum) && txNum !== 0;
      if (!hasRealRx && !hasRealTx) return;
      const rxText = hasRealRx ? iface.rx : 'N/A';
      const txText = hasRealTx ? iface.tx : 'N/A';
      hostMsg += `- \`${iface.interfaceName}\`\n`;
      hostMsg += `- RX \`${rxText} dBm\` / TX \`${txText} dBm\`\n`;
    });
    if (hostMsg) {
      if (Object.keys(enlacesPorHost).length > 1) enlaceMsg += `Equipamento: \`${host}\`\n`;
      enlaceMsg += hostMsg;
      hasEnlace = true;
    }
  }

  if (hasEnlace) msg += enlaceMsg + '\n';
}

const chartOnlyCommands = new Set([
  'consumo_atual',
  'consumo_ontem',
  'saude_atual',
  'saude_ontem',
]);
const isChartOnly = chartOnlyCommands.has(conf.command);

// /consumo atual|ontem: sem bloco de texto (nem cabeçalho)
let text_to_send = '';
if (!isChartOnly) {
  if (msg.length === initialMsgLength && charts.length === 0) return [];
  text_to_send = msg.trim();
} else if (charts.length === 0) {
  // sem gráfico útil: silêncio
  return [];
}

return [{
  json: {
    text_to_send,
    remoteJid: conf.remoteJid,
    command: conf.command,
    charts,
    send_text: Boolean(text_to_send),
  },
}];
});

const onlyTextResponseCode = code(function () {
// Só encaminha para sendText quando há mensagem operacional de verdade
return $input.all()
  .filter((item) => String(item.json?.text_to_send || '').trim().length > 0)
  .map((item) => ({ json: item.json }));
});

const prepareConsumoChartsCode = code(function () {
const conf = $input.first().json || {};
const parsed = $('Runtime Command Context').first().json || {};
const charts = Array.isArray(conf.charts) ? conf.charts : [];
const chartCommands = new Set([
  'consumo',
  'consumo_atual',
  'consumo_ontem',
  'saude_atual',
  'saude_ontem',
]);

if (!chartCommands.has(conf.command) || charts.length === 0) return [];

return [{
  json: {
    remoteJid: conf.remoteJid || parsed.remoteJid,
    instance: parsed.instance || '',
    evo_apikey: parsed.evo_apikey || '',
    charts,
  },
}];
});

// Login WEB real (form index.php) + PNG:
// - chart2.php com graphid (traffic / memory / temp) quando preferivel
// - chart.php multi-item para CPU multi-core e fallback
// - profileIdx e OBRIGATORIO no Zabbix 7: sem ele, from/to sao ignorados e cai no periodo default (1h)
// - API token NAO autentica chart*.php; cookie zbx_session sim
const downloadConsumoChartsCode = code(async function () {
const context = $input.first().json || {};
const charts = Array.isArray(context.charts) ? context.charts : [];
if (charts.length === 0) return [];

const fs = require('fs');

function readKeyValueFile(path) {
  try {
    const config = {};
    const raw = fs.readFileSync(path, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      config[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
    }
    return config;
  } catch {
    return {};
  }
}

const env = typeof process !== 'undefined' && process.env ? process.env : {};
const secretPaths = [
  '/run/secrets/n8n_zabbix_web',
  '/run/secrets/zabbix_web',
];
let fileConfig = {};
for (const path of secretPaths) {
  fileConfig = readKeyValueFile(path);
  if (Object.keys(fileConfig).length > 0) break;
}

const webBase = String(
  fileConfig.ZABBIX_WEB_URL ||
  env.ZABBIX_WEB_URL ||
  env.ZABBIX_URL ||
  'http://zabbix-frontend:8080',
)
  .replace(/\/api_jsonrpc\.php$/i, '')
  .replace(/\/$/, '');

const apiUrl = String(
  fileConfig.ZABBIX_URL ||
  env.ZABBIX_URL ||
  `${webBase}/api_jsonrpc.php`,
);

const username = String(fileConfig.ZABBIX_USERNAME || env.ZABBIX_USERNAME || '');
const password = String(fileConfig.ZABBIX_PASSWORD || env.ZABBIX_PASSWORD || '');
const apiToken = String(fileConfig.ZABBIX_API_TOKEN || env.ZABBIX_API_TOKEN || '');

if (!username || !password) {
  return [{
    json: {
      skip: true,
      reason: 'missing_zabbix_web_credentials',
      hint: 'Defina ZABBIX_USERNAME e ZABBIX_PASSWORD (env ou /run/secrets/n8n_zabbix_web)',
    },
  }];
}

function parseSetCookie(headers) {
  if (!headers) return {};
  const raw = headers['set-cookie'] || headers['Set-Cookie'] || [];
  const list = Array.isArray(raw) ? raw : [raw];
  const jar = {};
  for (const line of list) {
    if (!line) continue;
    const part = String(line).split(';')[0];
    const eq = part.indexOf('=');
    if (eq > 0) jar[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return jar;
}

function cookieHeader(jar) {
  return Object.entries(jar)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function mergeJar(jar, headers) {
  return { ...jar, ...parseSetCookie(headers) };
}

function toBuffer(body) {
  if (body === undefined || body === null) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (typeof body === 'string') return Buffer.from(body, 'binary');
  if (body && typeof body === 'object') {
    if (body.type === 'Buffer' && Array.isArray(body.data)) return Buffer.from(body.data);
    if (Array.isArray(body.data)) return Buffer.from(body.data);
    if (Array.isArray(body.body)) return Buffer.from(body.body);
    const keys = Object.keys(body);
    if (keys.length > 0 && keys.every((key) => /^\d+$/.test(key))) {
      return Buffer.from(keys.sort((a, b) => Number(a) - Number(b)).map((key) => body[key]));
    }
    if (body.body !== undefined) return toBuffer(body.body);
    if (body.data !== undefined) return toBuffer(body.data);
  }
  return Buffer.from(String(body), 'binary');
}

function isPng(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

function resolveUrl(base, location) {
  if (!location) return null;
  try {
    return new URL(location, base.endsWith('/') ? base : `${base}/`).toString();
  } catch {
    return null;
  }
}

function buildQuery(params) {
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.join('&');
}

let jar = {};

async function requestFollow(opts) {
  let method = opts.method || 'GET';
  let url = opts.url;
  let body = opts.body;
  let headers = { ...(opts.headers || {}) };
  const encoding = opts.encoding === undefined ? 'utf8' : opts.encoding;

  for (let hop = 0; hop < 8; hop += 1) {
    headers.Cookie = cookieHeader(jar);
    const res = await this.helpers.httpRequest({
      method,
      url,
      headers,
      body,
      returnFullResponse: true,
      ignoreHttpStatusErrors: true,
      encoding,
      maxRedirects: 0,
    });

    jar = mergeJar(jar, res.headers || {});
    const status = Number(res.statusCode || res.status || 0);
    if ([301, 302, 303, 307, 308].includes(status)) {
      const next = resolveUrl(url, res.headers?.location || res.headers?.Location);
      if (!next) return res;
      url = next;
      if (status === 303 || status === 302 || status === 301) {
        method = 'GET';
        body = undefined;
        headers = { Accept: headers.Accept || '*/*' };
      }
      continue;
    }
    return res;
  }

  throw new Error(`Redirect loop ao acessar ${opts.url}`);
}

// 1) GET pagina de login (cookies iniciais + CSRF se existir)
const loginPage = await requestFollow.call(this, {
  method: 'GET',
  url: `${webBase}/index.php`,
  headers: { Accept: 'text/html,application/xhtml+xml' },
  encoding: 'utf8',
});

const loginHtml = typeof loginPage.body === 'string'
  ? loginPage.body
  : toBuffer(loginPage.body).toString('utf8');

const csrf =
  loginHtml.match(/name=["']_csrf_token["']\s+value=["']([^"']+)["']/i)?.[1] ||
  loginHtml.match(/value=["']([^"']+)["']\s+name=["']_csrf_token["']/i)?.[1] ||
  null;

const formFields = [
  ['name', username],
  ['password', password],
  ['autologin', '1'],
  ['enter', 'Sign in'],
];
if (csrf) formFields.push(['_csrf_token', csrf]);
const formBody = formFields
  .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  .join('&');

// 2) POST login web
const loginRes = await requestFollow.call(this, {
  method: 'POST',
  url: `${webBase}/index.php`,
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'text/html,application/xhtml+xml',
    Origin: webBase,
    Referer: `${webBase}/index.php`,
  },
  body: formBody,
  encoding: 'utf8',
});

const hasSession = Boolean(jar.zbx_session || jar.zbx_sessionid);
if (!hasSession) {
  const loginBody = typeof loginRes.body === 'string'
    ? loginRes.body
    : toBuffer(loginRes.body).toString('utf8');
  const stillLogin =
    /name=["']password["']/i.test(loginBody) ||
    /id=["']password["']/i.test(loginBody) ||
    /Sign in/i.test(loginBody);
  return [{
    json: {
      skip: true,
      reason: 'zabbix_web_login_failed',
      statusCode: Number(loginRes.statusCode || loginRes.status || 0),
      stillLoginPage: stillLogin,
      webBase,
      cookieKeys: Object.keys(jar),
    },
  }];
}

// 3) API auth para resolver graphid do "Network traffic"
let apiAuth = apiToken || null;
let apiAuthMode = apiToken ? 'token' : null;

async function zabbixApi(method, params, id = 1) {
  const payload = {
    jsonrpc: '2.0',
    method,
    params,
    id,
  };
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (apiAuthMode === 'token') {
    headers.Authorization = `Bearer ${apiAuth}`;
  } else if (apiAuthMode === 'session' && apiAuth) {
    payload.auth = apiAuth;
  }

  const res = await this.helpers.httpRequest({
    method: 'POST',
    url: apiUrl,
    headers,
    body: JSON.stringify(payload),
    returnFullResponse: true,
    ignoreHttpStatusErrors: true,
    encoding: 'utf8',
  });

  let parsed = res.body;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = { error: { data: String(res.body).slice(0, 200) } };
    }
  }
  return parsed;
}

if (!apiAuth) {
  try {
    const loginApi = await zabbixApi.call(this, 'user.login', { username, password }, 90);
    if (loginApi?.result) {
      apiAuth = loginApi.result;
      apiAuthMode = 'session';
    }
  } catch {
    // segue sem graphid; usa fallback chart.php multi-item
  }
}

const KIND_GRAPH_PATTERNS = {
  traffic: [
    /network\s*traffic/i,
    /interface\s*traffic/i,
    /bits\s*(received|sent)/i,
    /tráfego|trafego/i,
  ],
  cpu: [/cpu\s*utilization/i],
  memory: [/memory\s*utilization/i],
  temp: [/temperature|temperatura|\btemp\b/i],
};

// Graphs multi-item do template costumam misturar errors/packets com bits.
const KIND_GRAPH_EXCLUDE = {
  traffic: [/\berrors?\b|\bpackets?\b|\bdiscards?\b|\bdrops?\b|\bcrc\b|\bframe\b/i],
};

const graphIdByItem = {};
async function resolveGraphId(itemid, kind) {
  const patterns = KIND_GRAPH_PATTERNS[kind] || KIND_GRAPH_PATTERNS.traffic;
  const excludePatterns = KIND_GRAPH_EXCLUDE[kind] || [];
  const cacheKey = `${kind || 'traffic'}:${String(itemid)}`;
  if (Object.prototype.hasOwnProperty.call(graphIdByItem, cacheKey)) return graphIdByItem[cacheKey];
  graphIdByItem[cacheKey] = null;
  if (!apiAuth || !itemid) return null;

  try {
    const resp = await zabbixApi.call(this, 'graph.get', {
      output: ['graphid', 'name'],
      itemids: [String(itemid)],
      sortfield: 'name',
      limit: 50,
    }, 91);

    const graphs = Array.isArray(resp?.result) ? resp.result : [];
    if (graphs.length === 0) return null;

    const candidates = graphs.filter((g) => {
      const name = String(g.name || '');
      return !excludePatterns.some((pattern) => pattern.test(name));
    });
    if (candidates.length === 0) return null;

    let preferred = null;
    for (const pattern of patterns) {
      preferred = candidates.find((g) => pattern.test(String(g.name || '')));
      if (preferred) break;
    }
    // Traffic: sem match de bits/tráfego → null (caller usa chart.php com itemids in/out).
    // Memory/temp/cpu: fallback ao primeiro candidato limpo.
    if (!preferred && kind !== 'traffic') preferred = candidates[0];

    graphIdByItem[cacheKey] = preferred?.graphid ? String(preferred.graphid) : null;
    return graphIdByItem[cacheKey];
  } catch {
    return null;
  }
}

// 4) Baixa cada PNG na ordem do array charts (consumo por operadora; saude por host/métrica)
const out = [];
const errors = [];
const chartWidth = 1200;
const chartHeight = 320;
// Espaçamento entre envios no WhatsApp para não embaralhar a ordem de entrega
const sendDelayStepMs = 2000;

const kindOrder = { cpu: 0, memory: 1, temp: 2, traffic: 3 };

const orderedCharts = [...charts].sort((a, b) => {
  const sa = Number.isFinite(Number(a.sequence)) ? Number(a.sequence) : 0;
  const sb = Number.isFinite(Number(b.sequence)) ? Number(b.sequence) : 0;
  if (sa !== sb) return sa - sb;
  const peerCmp = String(a.peer || '').localeCompare(String(b.peer || ''), 'pt-BR', { sensitivity: 'base' });
  if (peerCmp !== 0) return peerCmp;
  const ka = kindOrder[a.kind] ?? 9;
  const kb = kindOrder[b.kind] ?? 9;
  if (ka !== kb) return ka - kb;
  const wa = a.window === 'yesterday' || a.from === 'now-30h' ? 1 : 0;
  const wb = b.window === 'yesterday' || b.from === 'now-30h' ? 1 : 0;
  return wa - wb;
});

for (const chart of orderedCharts) {
  const itemids = Array.isArray(chart.itemids) && chart.itemids.length > 0
    ? chart.itemids.map(String)
    : [String(chart.itemid)].filter(Boolean);
  const primaryItemId = itemids[0] || String(chart.itemid || '');
  const from = chart.from || 'now-6h';
  const to = chart.to || 'now';
  const kind = chart.kind || 'traffic';
  // CPU multi-core e traffic: chart.php com itemids (bits in/out apenas). Memory/temp: preferir graphid.
  const forceChartPhp = chart.preferChartPhp === true
    || (kind === 'cpu' && itemids.length > 1)
    || kind === 'traffic';

  try {
    const graphid = (!forceChartPhp && primaryItemId)
      ? await resolveGraphId.call(this, primaryItemId, kind)
      : null;

    let chartUrl;
    let mode;
    if (graphid) {
      // chart2.php = grafico custom/prototype (ex.: Network traffic, Memory utilization)
      mode = 'chart2';
      chartUrl =
        `${webBase}/chart2.php?` +
        buildQuery({
          graphid,
          from,
          to,
          width: chartWidth,
          height: chartHeight,
          legend: 1,
          profileIdx: 'web.charts.filter',
          profileIdx2: graphid,
        });
    } else {
      // Fallback / multi-item: chart.php com itemids
      mode = 'chart';
      const params = {
        from,
        to,
        width: chartWidth,
        height: chartHeight,
        legend: 1,
        profileIdx: 'web.item.graph.filter',
        profileIdx2: itemids.join('_') || primaryItemId,
      };
      const itemQuery = itemids
        .map((id, index) => `itemids[${index}]=${encodeURIComponent(id)}`)
        .join('&');
      chartUrl = `${webBase}/chart.php?${itemQuery}&${buildQuery(params)}`;
    }

    const imgRes = await requestFollow.call(this, {
      method: 'GET',
      url: chartUrl,
      headers: {
        Accept: 'image/png,image/*;q=0.8,*/*;q=0.5',
        Referer: `${webBase}/`,
      },
      encoding: 'arraybuffer',
    });

    const buf = toBuffer(imgRes.body);
    if (!isPng(buf)) {
      const head = buf.slice(0, 64).toString('utf8');
      errors.push({
        peer: chart.peer,
        from,
        to,
        itemid: primaryItemId,
        itemids,
        graphid,
        mode,
        sequence: chart.sequence,
        statusCode: Number(imgRes.statusCode || imgRes.status || 0),
        reason: 'not_png',
        head: head.slice(0, 80),
        bytes: buf.length,
        chartUrl,
      });
      continue;
    }

    out.push({
      json: {
        remoteJid: context.remoteJid,
        instance: context.instance,
        evo_apikey: context.evo_apikey,
        caption: chart.caption,
        fileName: chart.fileName || `${kind || 'chart'}.png`,
        mediatype: 'image',
        mimetype: 'image/png',
        media: buf.toString('base64'),
        peer: chart.peer,
        kind,
        window: chart.window || (from === 'now-30h' ? 'yesterday' : 'current'),
        sequence: Number.isFinite(Number(chart.sequence)) ? Number(chart.sequence) : out.length,
        from,
        to,
        itemid: primaryItemId,
        itemids,
        graphid: graphid || '',
        mode,
      },
    });
  } catch (err) {
    errors.push({
      peer: chart.peer,
      kind,
      itemid: primaryItemId,
      itemids,
      from,
      to,
      sequence: chart.sequence,
      reason: 'request_error',
      message: err?.message || String(err),
    });
  }
}

if (out.length === 0) {
  return [{
    json: {
      skip: true,
      reason: 'no_chart_png_downloaded',
      webBase,
      apiUrl,
      apiAuthMode,
      cookieKeys: Object.keys(jar),
      errors,
    },
  }];
}

// Garante ordem final de envio: por sequence, depois peer, depois atual antes de ontem
out.sort((a, b) => {
  const sa = Number(a.json.sequence);
  const sb = Number(b.json.sequence);
  if (sa !== sb) return sa - sb;
  const peerCmp = String(a.json.peer || '').localeCompare(String(b.json.peer || ''), 'pt-BR', { sensitivity: 'base' });
  if (peerCmp !== 0) return peerCmp;
  const wa = a.json.window === 'yesterday' ? 1 : 0;
  const wb = b.json.window === 'yesterday' ? 1 : 0;
  return wa - wb;
});

out.forEach((item, index) => {
  item.json.sequence = index;
  // delay progressivo no Evolution: 0ms, 2s, 4s... evita chegar fora de ordem no WhatsApp
  item.json.sendDelay = index * sendDelayStepMs;
});

return out;
});

const discovery = {
  name: 'Zabbix WhatsApp ZeroTouch - Discovery Sync',
  nodes: [
    node({
      id: 'note-discovery-entry',
      name: 'Note - Entradas',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-1320, -420],
      parameters: {
        content: '## Entradas\nExecucao agendada ou chamada pelo Runtime.',
        height: 428,
        width: 536,
      },
    }),
    node({
      id: 'note-discovery-cache',
      name: 'Note - Cache',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-760, -420],
      parameters: {
        content: '## Cache n8n\nGarante a tabela e preserva o remoteJid recebido.',
        height: 428,
        width: 756,
      },
    }),
    node({
      id: 'note-discovery-zabbix',
      name: 'Note - Descoberta Zabbix',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [40, -420],
      parameters: {
        content: '## Descoberta Zabbix\nResolve usuario, grupo, hostgroup e hosts monitorados.',
        height: 428,
        width: 1252,
      },
    }),
    node({
      id: 'note-discovery-capabilities',
      name: 'Note - Capacidades e Persistencia',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [40, 44],
      parameters: {
        content: '## Capacidades e persistencia\nDetecta recursos disponiveis por host e atualiza o cache usado pelo Runtime.',
        height: 428,
        width: 1380,
      },
    }),
    node({
      id: 'schedule-sync',
      name: 'Every 15 minutes',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.3,
      position: [-1240, -292],
      parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } },
    }),
    node({
      id: 'execute-trigger',
      name: 'When Executed by Bot Runtime',
      type: 'n8n-nodes-base.executeWorkflowTrigger',
      typeVersion: 1,
      position: [-1240, -180],
      parameters: {},
    }),
    node({
      id: 'capture-discovery-input',
      name: 'Capture Discovery Input',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-952, -228],
      parameters: {
        jsCode: code(function () {
const input = $input.first().json || {};

return [{
  json: {
    remoteJid: input.remoteJid || null,
  },
}];
}),
      },
    }),
    node({
      id: 'ensure-cache-table',
      name: 'Ensure Cache Table',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-680, -228],
      parameters: {
        resource: 'table',
        operation: 'create',
        tableName,
        columns: {
          column: [
            { name: 'remoteJid', type: 'string' },
            { name: 'clientName', type: 'string' },
            { name: 'hostgroupName', type: 'string' },
            { name: 'cacheUpdatedAt', type: 'string' },
            { name: 'cacheJson', type: 'string' },
          ],
        },
        options: { createIfNotExists: true },
      },
    }),
    node({
      id: 'build-user-query',
      name: 'Build User Query',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-120, -228],
      parameters: {
        jsCode: code(function () {
const input = $input.first().json || {};
const targetRemoteJid = input.remoteJid || null;

return [{
  json: {
    targetRemoteJid,
    zabbix_params: {
      output: ['userid', 'username', 'name', 'surname'],
      selectMedias: ['mediatypeid', 'sendto', 'active'],
      selectUsrgrps: ['usrgrpid', 'name'],
    },
  },
}];
}),
      },
    }),
    node({
      id: 'restore-discovery-input',
      name: 'Restore Discovery Input',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-392, -228],
      parameters: {
        jsCode: code(function () {
const input = $('Capture Discovery Input').first().json || {};

return [{
  json: {
    remoteJid: input.remoteJid || null,
  },
}];
}),
      },
    }),
    node({
      id: 'zabbix-user-get',
      name: 'Zabbix API - user.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [120, -228],
      parameters: zabbixRequest('user.get', '$json.zabbix_params', 1),
    }),
    node({
      id: 'normalize-users',
      name: 'Normalize Users and Medias',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [408, -228],
      parameters: {
        jsCode: code(function () {
const users = $input.first().json.result || [];
const targetRemoteJid = $('Build User Query').first().json.targetRemoteJid || null;
const candidates = [];
const ignoredGroupNames = new Set([
  'Guests',
  'Disabled',
  'Internal',
  'Zabbix administrators',
]);

function normalizeSendTo(sendto) {
  if (Array.isArray(sendto)) return sendto.map(String);
  if (sendto === undefined || sendto === null) return [];
  return [String(sendto)];
}

for (const user of users) {
  const medias = user.medias || [];
  const groups = user.usrgrps || [];
  for (const media of medias) {
    if (String(media.active ?? '0') === '1') continue;
    for (const sendto of normalizeSendTo(media.sendto)) {
      const remoteJid = sendto.trim();
      if (!remoteJid.endsWith('@g.us')) continue;
      if (targetRemoteJid && remoteJid !== targetRemoteJid) continue;

      const clientGroups = groups
        .map((group) => ({ id: group.usrgrpid, name: group.name }))
        .filter((group) => {
          if (!group.name) return false;
          if (ignoredGroupNames.has(group.name)) return false;
          if (/^zabbix/i.test(group.name)) return false;
          if (/admin|super/i.test(group.name)) return false;
          return true;
        });

      if (clientGroups.length === 0) {
        if (targetRemoteJid) {
          throw new Error(`Usuário ${user.username} não tem User Group de cliente para ${remoteJid}.`);
        }
        continue;
      }

      if (clientGroups.length > 1) {
        throw new Error(`Usuário ${user.username} precisa ter exatamente 1 User Group de cliente para ${remoteJid}; encontrados: ${clientGroups.map((group) => group.name).join(', ') || 'nenhum'}.`);
      }

      candidates.push({
        json: {
          remoteJid,
          clientName: clientGroups[0].name,
          zabbixUser: user.username,
          userGroupId: clientGroups[0].id,
          userGroupName: clientGroups[0].name,
          zabbix_params: {
            output: ['groupid', 'name'],
            search: { name: clientGroups[0].name },
          },
        },
      });
    }
  }
}

if (targetRemoteJid && candidates.length === 0) {
  throw new Error(`Nenhum usuário Zabbix com media WhatsApp ${targetRemoteJid} foi encontrado.`);
}

return candidates;
}),
      },
    }),
    node({
      id: 'zabbix-hostgroup-get',
      name: 'Zabbix API - hostgroup.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [680, -228],
      parameters: zabbixRequest('hostgroup.get', '$json.zabbix_params', 2),
    }),
    node({
      id: 'select-hostgroup',
      name: 'Select Hostgroup',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [968, -228],
      parameters: codeParameters(code(function () {
const groups = $json.result || [];
const context = $('Normalize Users and Medias').item.json;
const needle = context.userGroupName.toLowerCase();
const exactMatches = groups.filter((group) => String(group.name || '').toLowerCase() === needle);
const containsMatches = groups.filter((group) => String(group.name || '').toLowerCase().includes(needle));
const matches = exactMatches.length > 0 ? exactMatches : containsMatches;

if (matches.length !== 1) {
  throw new Error(`User Group ${context.userGroupName} precisa casar com exatamente 1 Host Group. Match exato: ${exactMatches.map((group) => group.name).join(', ') || 'nenhum'}. Match contendo nome: ${containsMatches.map((group) => group.name).join(', ') || 'nenhum'}.`);
}

return {
  ...context,
  hostgroupId: matches[0].groupid,
  hostgroupName: matches[0].name,
  zabbix_params: {
    output: ['hostid', 'host', 'name'],
    groupids: [matches[0].groupid],
    monitored_hosts: true,
  },
};
}), 'runOnceForEachItem'),
    }),
    node({
      id: 'zabbix-host-get',
      name: 'Zabbix API - host.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [120, 188],
      parameters: zabbixRequest('host.get', '$json.zabbix_params', 3),
    }),
    node({
      id: 'build-capability-query',
      name: 'Build Capability Item Query',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [408, 188],
      parameters: codeParameters(buildCapabilityQueryCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'zabbix-capability-items',
      name: 'Zabbix API - capability item.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [680, 188],
      parameters: zabbixRequest('item.get', '$json.zabbix_params', 4),
    }),
    node({
      id: 'build-cache-payload',
      name: 'Build Cache Payload',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [968, 188],
      parameters: codeParameters(buildCachePayloadCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'upsert-cache',
      name: 'Upsert Cache Row',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [1240, 188],
      parameters: {
        resource: 'row',
        operation: 'upsert',
        dataTableId: dataTableId(),
        matchType: 'allConditions',
        filters: cacheFilter('={{ $json.remoteJid }}'),
        columns: {
          mappingMode: 'defineBelow',
          value: {
            remoteJid: '={{ $json.remoteJid }}',
            clientName: '={{ $json.clientName }}',
            hostgroupName: '={{ $json.hostgroupName }}',
            cacheUpdatedAt: '={{ $json.cacheUpdatedAt }}',
            cacheJson: '={{ $json.cacheJson }}',
          },
          schema: [
            { id: 'remoteJid', displayName: 'remoteJid', required: false, defaultMatch: true, display: true, type: 'string', canBeUsedToMatch: true },
            { id: 'clientName', displayName: 'clientName', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
            { id: 'hostgroupName', displayName: 'hostgroupName', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
            { id: 'cacheUpdatedAt', displayName: 'cacheUpdatedAt', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
            { id: 'cacheJson', displayName: 'cacheJson', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          ],
        },
        options: {},
      },
    }),
  ],
  pinData: {},
  connections: {
    'Every 15 minutes': { main: [[{ node: 'Capture Discovery Input', type: 'main', index: 0 }]] },
    'When Executed by Bot Runtime': { main: [[{ node: 'Capture Discovery Input', type: 'main', index: 0 }]] },
    'Capture Discovery Input': { main: [[{ node: 'Ensure Cache Table', type: 'main', index: 0 }]] },
    'Ensure Cache Table': { main: [[{ node: 'Restore Discovery Input', type: 'main', index: 0 }]] },
    'Restore Discovery Input': { main: [[{ node: 'Build User Query', type: 'main', index: 0 }]] },
    'Build User Query': { main: [[{ node: 'Zabbix API - user.get', type: 'main', index: 0 }]] },
    'Zabbix API - user.get': { main: [[{ node: 'Normalize Users and Medias', type: 'main', index: 0 }]] },
    'Normalize Users and Medias': { main: [[{ node: 'Zabbix API - hostgroup.get', type: 'main', index: 0 }]] },
    'Zabbix API - hostgroup.get': { main: [[{ node: 'Select Hostgroup', type: 'main', index: 0 }]] },
    'Select Hostgroup': { main: [[{ node: 'Zabbix API - host.get', type: 'main', index: 0 }]] },
    'Zabbix API - host.get': { main: [[{ node: 'Build Capability Item Query', type: 'main', index: 0 }]] },
    'Build Capability Item Query': { main: [[{ node: 'Zabbix API - capability item.get', type: 'main', index: 0 }]] },
    'Zabbix API - capability item.get': { main: [[{ node: 'Build Cache Payload', type: 'main', index: 0 }]] },
    'Build Cache Payload': { main: [[{ node: 'Upsert Cache Row', type: 'main', index: 0 }]] },
  },
  active: false,
  settings: { executionOrder: 'v1' },
  versionId: 'zerotouch-discovery-v1',
  meta: { templateCredsSetupCompleted: true },
  tags: [],
};

const parseIncomingCode = injectCatalogs(code(function () {
const body = $input.all()[0].json.body || $input.all()[0].json;
const text =
  body.data?.message?.conversation ||
  body.data?.message?.extendedTextMessage?.text ||
  body.message?.conversation ||
  '';
const remoteJid = body.data?.key?.remoteJid || body.key?.remoteJid || body.remoteJid || 'unknown';
const messageKey = body.data?.key || body.key || null;
const messagePayload = body.data?.message || body.message || null;
const raw_text = text.trim().toLowerCase().replace(/\s+/g, ' ');

const DEFAULT_CONSUMO_WINDOW_HOURS = 6;
const MIN_CONSUMO_WINDOW_HOURS = 1;
const MAX_CONSUMO_WINDOW_HOURS = 48;

function formatConsumoWindowLabel(hours) {
  const h = Number(hours) || DEFAULT_CONSUMO_WINDOW_HOURS;
  if (h === 24) return '1 dia';
  if (h % 24 === 0) {
    const days = h / 24;
    return days === 1 ? '1 dia' : `${days} dias`;
  }
  return h === 1 ? '1 hora' : `${h} horas`;
}

function normalizeConsumoWindowHours(value, unit) {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_CONSUMO_WINDOW_HOURS;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_CONSUMO_WINDOW_HOURS;
  const hours = unit === 'd' ? n * 24 : n;
  if (hours < MIN_CONSUMO_WINDOW_HOURS || hours > MAX_CONSUMO_WINDOW_HOURS) {
    return DEFAULT_CONSUMO_WINDOW_HOURS;
  }
  return Math.round(hours);
}

// /consumo [atual|ontem] [Nh|Nd]
// /saude [<métrica>] [atual|ontem] [Nh|Nd] — charts só com métrica + atual|ontem
// ex.: /saude cpu atual 3h, /status consumo ontem 1d
const consumoMatch = raw_text.match(new RegExp(COMMAND_CATALOG.find((entry) => entry.id === 'consumo').pattern));
const saudeMatch = raw_text.match(new RegExp(COMMAND_CATALOG.find((entry) => entry.id === 'saude').pattern));

function normalizeSaudeMetric(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'cpu') return 'cpu';
  if (s === 'mem' || s === 'memoria' || s === 'memory') return 'memory';
  if (s === 'temp' || s === 'temperatura' || s === 'temperature') return 'temp';
  return null;
}

let command = null;
let chartWindowHours = DEFAULT_CONSUMO_WINDOW_HOURS;
let chartWindowLabel = formatConsumoWindowLabel(DEFAULT_CONSUMO_WINDOW_HOURS);
let saudeMetric = null;

if (consumoMatch) {
  const mode = consumoMatch[1] || null;
  if (mode === 'atual') command = 'consumo_atual';
  else if (mode === 'ontem') command = 'consumo_ontem';
  else command = 'consumo';
  chartWindowHours = normalizeConsumoWindowHours(consumoMatch[2], consumoMatch[3]);
  chartWindowLabel = formatConsumoWindowLabel(chartWindowHours);
} else if (saudeMatch) {
  saudeMetric = normalizeSaudeMetric(saudeMatch[1]);
  const mode = saudeMatch[2] || null;
  if (mode === 'atual') command = 'saude_atual';
  else if (mode === 'ontem') command = 'saude_ontem';
  else command = 'saude';
  chartWindowHours = normalizeConsumoWindowHours(saudeMatch[3], saudeMatch[4]);
  chartWindowLabel = formatConsumoWindowLabel(chartWindowHours);
} else {
  const definition = COMMAND_CATALOG.find((entry) => (entry.aliases || []).includes(raw_text));
  command = definition?.command || null;
}

if (!command) return [];

const instance = body.instance || '';

const payload = {
  text: raw_text,
  command,
  remoteJid,
  messageKey,
  messagePayload,
  instance,
  evo_apikey: body.apikey || '',
  raw_body: body,
};

const parsedDefinition = COMMAND_CATALOG.find((entry) => (
  entry.command === command &&
  !entry.id.startsWith('saude_')
));
payload.commandCanonical = parsedDefinition?.canonical || raw_text;

const chartWindowCommands = new Set([
  'consumo',
  'consumo_atual',
  'consumo_ontem',
  'saude',
  'saude_atual',
  'saude_ontem',
]);
if (chartWindowCommands.has(command)) {
  payload.chartWindowHours = chartWindowHours;
  payload.chartWindowLabel = chartWindowLabel;
  // aliases legados usados no Format Response de /consumo
  payload.consumoWindowHours = chartWindowHours;
  payload.consumoWindowLabel = chartWindowLabel;
}
if (saudeMetric && (command === 'saude_atual' || command === 'saude_ontem' || command === 'saude')) {
  payload.saudeMetric = saudeMetric;
}

return [{ json: payload }];
}), { commands: true });

const buildQueuePayloadCode = code(function () {
const conf = $input.first().json || {};
return [{
  json: {
    queue_payload: {
      text: conf.text,
      command: conf.command,
      commandCanonical: conf.commandCanonical,
      remoteJid: conf.remoteJid,
      messageKey: conf.messageKey,
      messagePayload: conf.messagePayload,
      instance: conf.instance,
      chartWindowHours: conf.chartWindowHours,
      chartWindowLabel: conf.chartWindowLabel,
      consumoWindowHours: conf.consumoWindowHours,
      consumoWindowLabel: conf.consumoWindowLabel,
      saudeMetric: conf.saudeMetric,
      receivedAt: Date.now(),
    },
  },
}];
});

const restoreQueueContextCode = code(function () {
const input = $input.first().json || {};
const body = input.body || input;
const context = body.commandContext || {};
if (!body.jobId || !context.remoteJid || !context.command) {
  throw new Error('Payload interno da fila inválido.');
}
return [{
  json: {
    ...context,
    evo_apikey: '',
    queueJobId: body.jobId,
    queueAttempt: Number(body.attempt || 1),
  },
}];
});

const validateQueueWorkerCode = code(function () {
const input = $input.first().json || {};
const token = String(input.headers?.['x-queue-token'] || '');
const expected = String($env.QUEUE_COORDINATOR_TOKEN || '');
if (!expected || token !== expected) throw new Error('Worker interno não autorizado.');
return [{ json: input }];
});

const formatQueueFullCode = code(function () {
const conf = $('Parse Incoming Command').first().json || {};
return [{
  json: {
    remoteJid: conf.remoteJid,
    instance: conf.instance,
    text_to_send: 'Há muitos comandos aguardando para este grupo. Tente novamente em alguns minutos.',
  },
}];
});

const requireValidChartDownloadsCode = code(function () {
const items = $input.all();
const failure = items.find((item) => item.json?.skip || item.json?.reason === 'no_chart_png_downloaded');
if (failure) {
  const reason = failure.json?.reason || 'chart_download_failed';
  throw new Error(`Falha ao gerar gráfico: ${reason}`);
}
return items;
});

const resolveAvailableCommandsCode = injectCatalogs(code(function () {
const conf = $input.first().json || {};
const cache = conf.cache || {};
const availableCapabilities = Object.entries(cache.hostidsByCapability || {})
  .filter(([, hostids]) => Array.isArray(hostids) && hostids.length > 0)
  .map(([capability]) => capability);
const availableSet = new Set(availableCapabilities);

function isAvailable(definition) {
  if (definition.always) return true;
  const required = definition.capabilities || [];
  if (required.length === 0) return true;
  return definition.match === 'all'
    ? required.every((capability) => availableSet.has(capability))
    : required.some((capability) => availableSet.has(capability));
}

let requestedDefinition;
const cmd = String(conf.command || '');
if (cmd.startsWith('saude') && conf.saudeMetric) {
  requestedDefinition = COMMAND_CATALOG.find((entry) => entry.id === `saude_${conf.saudeMetric}`);
} else if (cmd === 'consumo_atual' || cmd === 'consumo_ontem') {
  // Parse usa consumo_atual|consumo_ontem; catálogo só tem id 'consumo'
  requestedDefinition = COMMAND_CATALOG.find((entry) => entry.id === 'consumo');
} else {
  requestedDefinition = COMMAND_CATALOG.find((entry) => (
    entry.command === conf.command && !entry.id.startsWith('saude_')
  ));
}

const availableCommands = COMMAND_CATALOG.filter(isAvailable).map((entry) => entry.id);
const requestedCapabilities = requestedDefinition?.capabilities || [];
const requiredCapabilities = requestedCapabilities.filter((capability) => availableSet.has(capability));

return [{
  json: {
    ...conf,
    availableCapabilities,
    availableCommands,
    commandAvailable: Boolean(requestedDefinition && isAvailable(requestedDefinition)),
    commandCanonical: requestedDefinition?.canonical || conf.commandCanonical || conf.text,
    requiredCapabilities,
  },
}];
}), { commands: true });

const formatHelpCode = injectCatalogs(code(function () {
const conf = $input.first().json || {};
const available = new Set(conf.availableCommands || []);
const sections = ['Geral', 'Operação', 'Consumo', 'Saúde'];
const lines = ['*Monitoramento — comandos*'];

for (const section of sections) {
  const sectionLines = COMMAND_CATALOG
    .filter((entry) => entry.section === section && available.has(entry.id))
    .flatMap((entry) => entry.helpLines || (entry.help ? [entry.help] : []));
  if (sectionLines.length === 0) continue;
  lines.push('', `*${section}*`, ...sectionLines);
}

lines.push('', '_Dica: `/help` e `/comandos` também abrem esta lista._');
const text_to_send = lines.join('\n');

return [{
  json: {
    text_to_send,
    remoteJid: conf.remoteJid,
    instance: conf.instance || '',
    evo_apikey: conf.evo_apikey || '',
    command: 'help',
  },
}];
}), { commands: true });

const formatUnavailableCommandCode = code(function () {
const conf = $input.first().json || {};
const canonical = conf.commandCanonical || conf.text || '/ajuda';
return [{
  json: {
    ...conf,
    text_to_send: `O comando \`${canonical}\` não está disponível para este grupo.\n\nUse \`/ajuda\` para consultar os comandos disponíveis.`,
  },
}];
});

const normalizeCacheCode = injectCatalogs(code(function () {
const row = $json;
const conf = $('Runtime Command Context').first().json;
const cache = JSON.parse(row.cacheJson);

return {
  ...conf,
  cache,
  cacheIsCurrent: Number(cache.cacheSchemaVersion) === CACHE_SCHEMA_VERSION,
};
}), { cacheVersion: true });

const normalizeSyncCode = injectCatalogs(code(function () {
const row = $json;
const conf = $('Runtime Command Context').first().json;
const cache = row.cacheJson ? JSON.parse(row.cacheJson) : row.cache;

if (!cache) {
  throw new Error(`Discovery pontual não retornou cache para ${conf.remoteJid}.`);
}

if (Number(cache.cacheSchemaVersion) !== CACHE_SCHEMA_VERSION) {
  throw new Error(`Discovery pontual retornou cache incompatível para ${conf.remoteJid}.`);
}

return {
  ...conf,
  cache,
};
}), { cacheVersion: true });

const runtime = {
  name: 'Zabbix WhatsApp ZeroTouch - Bot Runtime',
  nodes: [
    node({
      id: 'note-runtime-entry',
      name: 'Note - Entrada WhatsApp',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-1320, -420],
      parameters: {
        content: '## Entrada WhatsApp\nRecebe webhook da Evolution API e normaliza comandos suportados.',
        height: 300,
        width: 520,
      },
    }),
    node({
      id: 'note-runtime-cache',
      name: 'Note - Cache do Cliente',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-760, -420],
      parameters: {
        content: '## Cache do cliente\nGarante a tabela e decide entre cache existente ou discovery pontual.',
        height: 520,
        width: 900,
      },
    }),
    node({
      id: 'note-runtime-zabbix',
      name: 'Note - Consulta Zabbix',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [180, -420],
      parameters: {
        content: '## Consulta Zabbix\nMonta a busca por comando, consulta itens ativos e historico quando necessario.',
        height: 300,
        width: 1180,
      },
    }),
    node({
      id: 'note-runtime-charts',
      name: 'Note - Graficos Consumo',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [1560, 360],
      parameters: {
        content: '## Graficos /consumo e /saude\nLogin WEB (index.php) + chart2.php por kind (traffic/memory/temp).\nCPU multi-core: chart.php multi-item (1 PNG). profileIdx obrigatorio no Zabbix 7.\nCreds: env ou /run/secrets/n8n_zabbix_web. API token NAO autentica chart*.php.',
        height: 280,
        width: 900,
      },
    }),
    node({
      id: 'note-runtime-response',
      name: 'Note - Resposta WhatsApp',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [180, 20],
      parameters: {
        content: '## Resposta WhatsApp\n/saude = texto sem PNG.\n/saude <metrica> atual|ontem [Nh] = so grafico da metrica (cpu|mem|temp).\n/consumo [Nh] = texto + graficos; atual|ontem = so graficos.\nDefault 6h (1h-48h). Ex.: /saude cpu atual 3h.',
        height: 320,
        width: 1180,
      },
    }),
    node({
      id: 'webhook-evolution',
      name: 'Webhook Evolution API',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 1,
      position: [-1240, -240],
      parameters: { httpMethod: 'POST', path: 'zabbix-whatsapp-zerotouch', options: {} },
    }),
    node({
      id: 'parse-command',
      name: 'Parse Incoming Command',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-960, -240],
      parameters: { jsCode: parseIncomingCode },
    }),
    node({
      id: 'build-queue-payload',
      name: 'Build Queue Payload',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-680, -360],
      parameters: { jsCode: buildQueuePayloadCode },
    }),
    node({
      id: 'enqueue-command',
      name: 'Enqueue Command',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [-400, -360],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"QUEUE_COORDINATOR_URL\"] || 'http://queue-coordinator:8080').replace(/\\/$/, '') + '/v1/jobs' }}",
        sendHeaders: true,
        headerParameters: { parameters: [
          { name: 'X-Queue-Token', value: "={{ $env[\"QUEUE_COORDINATOR_TOKEN\"] }}" },
          { name: 'Content-Type', value: 'application/json' },
        ] },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify($json.queue_payload) }}',
        options: { timeout: 10000 },
      },
    }),
    node({
      id: 'queue-full',
      name: 'Queue Full?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [-120, -360],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
          conditions: [{
            id: 'queue-full-condition',
            leftValue: '={{ $json.status }}',
            rightValue: 'queue_full',
            operator: { type: 'string', operation: 'equals' },
          }],
          combinator: 'and',
        },
        options: {},
      },
    }),
    node({
      id: 'format-queue-full',
      name: 'Format Queue Full',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [160, -440],
      parameters: { jsCode: formatQueueFullCode },
    }),
    node({
      id: 'send-queue-full',
      name: 'Send Queue Full to WhatsApp',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [440, -440],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"EVOLUTION_API_URL\"] || 'http://evolution-api:8080').replace(/\\/$/, '') + '/message/sendText/' + $json.instance }}",
        sendHeaders: true,
        headerParameters: { parameters: [
          { name: 'apikey', value: "={{ $env[\"EVOLUTION_API_KEY\"] }}" },
          { name: 'Content-Type', value: 'application/json' },
        ] },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify({ number: $json.remoteJid, text: $json.text_to_send, delay: 0, linkPreview: false }) }}',
        options: {},
      },
    }),
    node({
      id: 'queue-worker-webhook',
      name: 'Queue Worker Webhook',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 1,
      position: [-1240, -80],
      parameters: {
        httpMethod: 'POST',
        path: 'zabbix-whatsapp-zerotouch-queue-worker',
        responseMode: 'lastNode',
        options: {},
      },
    }),
    node({
      id: 'validate-queue-worker',
      name: 'Validate Queue Worker',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-960, -80],
      parameters: { jsCode: validateQueueWorkerCode },
    }),
    node({
      id: 'runtime-command-context',
      name: 'Runtime Command Context',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-680, -80],
      parameters: { jsCode: restoreQueueContextCode },
    }),
    node({
      id: 'is-help-command',
      name: 'Is Help Command?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [960, -180],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
            version: 2,
          },
          conditions: [
            {
              id: 'is-help',
              leftValue: '={{ $json.command }}',
              rightValue: 'help',
              operator: {
                type: 'string',
                operation: 'equals',
              },
            },
          ],
          combinator: 'and',
        },
        options: {},
      },
    }),
    node({
      id: 'format-help',
      name: 'Format Help',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1240, -340],
      parameters: { jsCode: formatHelpCode },
    }),
    node({
      id: 'send-help-whatsapp',
      name: 'Send Help to WhatsApp',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [1520, -340],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"EVOLUTION_API_URL\"] || 'http://evolution-api:8080').replace(/\\/$/, '') + '/message/sendText/' + $json.instance }}",
        sendHeaders: true,
        headerParameters: {
          parameters: [
            { name: 'apikey', value: "={{ $json.evo_apikey || $env[\"EVOLUTION_API_KEY\"] }}" },
            { name: 'Content-Type', value: 'application/json' },
          ],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: String.raw`={{ JSON.stringify({
  number: $json.remoteJid,
  text: $json.text_to_send,
  delay: 0,
  quoted: $('Runtime Command Context').first().json.messageKey
    ? {
        key: $('Runtime Command Context').first().json.messageKey,
        message: $('Runtime Command Context').first().json.messagePayload || undefined
      }
    : undefined,
  linkPreview: false
}) }}`,
        options: {},
      },
    }),
    node({
      id: 'ensure-runtime-cache-table',
      name: 'Ensure Cache Table',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-560, -120],
      parameters: {
        resource: 'table',
        operation: 'create',
        tableName,
        columns: {
          column: [
            { name: 'remoteJid', type: 'string' },
            { name: 'clientName', type: 'string' },
            { name: 'hostgroupName', type: 'string' },
            { name: 'cacheUpdatedAt', type: 'string' },
            { name: 'cacheJson', type: 'string' },
          ],
        },
        options: { createIfNotExists: true },
      },
    }),
    node({
      id: 'restore-parsed-input',
      name: 'Restore Parsed Input',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-400, -240],
      parameters: {
        jsCode: code(function () {
return [{
  json: $('Runtime Command Context').first().json,
}];
}),
      },
    }),
    node({
      id: 'cache-exists',
      name: 'Cache Row Exists?',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-120, -300],
      parameters: {
        resource: 'row',
        operation: 'rowExists',
        dataTableId: dataTableId(),
        matchType: 'allConditions',
        filters: cacheFilter('={{ $json.remoteJid }}'),
      },
    }),
    node({
      id: 'cache-missing',
      name: 'Cache Row Missing?',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-120, -60],
      parameters: {
        resource: 'row',
        operation: 'rowNotExists',
        dataTableId: dataTableId(),
        matchType: 'allConditions',
        filters: cacheFilter('={{ $json.remoteJid }}'),
      },
    }),
    node({
      id: 'get-cache-row',
      name: 'Get Cache Row',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [160, -300],
      parameters: {
        resource: 'row',
        operation: 'get',
        dataTableId: dataTableId(),
        matchType: 'allConditions',
        filters: cacheFilter('={{ $json.remoteJid }}'),
        returnAll: false,
        limit: 1,
      },
    }),
    node({
      id: 'normalize-cached-client',
      name: 'Normalize Cached Client',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [440, -300],
      parameters: codeParameters(normalizeCacheCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'cache-schema-current',
      name: 'Cache Schema Current?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [600, -300],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
          conditions: [{
            id: 'cache-current',
            leftValue: '={{ $json.cacheIsCurrent }}',
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          }],
          combinator: 'and',
        },
        options: {},
      },
    }),
    node({
      id: 'execute-discovery-sync',
      name: 'Execute Discovery Sync',
      type: 'n8n-nodes-base.executeWorkflow',
      typeVersion: 1.1,
      position: [160, -60],
      parameters: {
        source: 'database',
        workflowId: 'REPLACE_WITH_DISCOVERY_WORKFLOW_ID',
        mode: 'once',
        options: { waitForSubWorkflow: true },
      },
    }),
    node({
      id: 'normalize-sync-result',
      name: 'Normalize Sync Result',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [440, -60],
      parameters: codeParameters(normalizeSyncCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'resolve-available-commands',
      name: 'Resolve Available Commands',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [720, -180],
      parameters: { jsCode: resolveAvailableCommandsCode },
    }),
    node({
      id: 'is-command-available',
      name: 'Is Command Available?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [1240, -100],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
          conditions: [{
            id: 'command-available',
            leftValue: '={{ $json.commandAvailable }}',
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          }],
          combinator: 'and',
        },
        options: {},
      },
    }),
    node({
      id: 'format-unavailable-command',
      name: 'Format Unavailable Command',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1520, -60],
      parameters: { jsCode: formatUnavailableCommandCode },
    }),
    node({
      id: 'build-items-query',
      name: 'Build Zabbix Items Query',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1520, -180],
      parameters: codeParameters(buildItemsQueryCode),
    }),
    node({
      id: 'zabbix-item-get',
      name: 'Zabbix API - item.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [1800, -180],
      parameters: zabbixRequest('item.get', '$json.zabbix_params', 1),
    }),
    node({
      id: 'prepare-history',
      name: 'Prepare History 24h',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [2080, -180],
      parameters: { jsCode: prepareHistoryCode },
    }),
    node({
      id: 'zabbix-history-get',
      name: 'Zabbix API - history.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [2360, -180],
      parameters: zabbixRequest('history.get', '$json.zabbix_history_params', 2),
    }),
    node({
      id: 'format-response',
      name: 'Format Response',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [2640, -180],
      parameters: { jsCode: formatResponseCode },
    }),
    node({
      id: 'only-text-response',
      name: 'Only Text Response',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [2920, -260],
      parameters: { jsCode: onlyTextResponseCode },
    }),
    node({
      id: 'send-whatsapp',
      name: 'Send to WhatsApp',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [3200, -260],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"EVOLUTION_API_URL\"] || 'http://evolution-api:8080').replace(/\\/$/, '') + '/message/sendText/' + $('Runtime Command Context').first().json.instance }}",
        sendHeaders: true,
        headerParameters: {
          parameters: [
            { name: 'apikey', value: "={{ $('Runtime Command Context').first().json.evo_apikey || $env[\"EVOLUTION_API_KEY\"] }}" },
            { name: 'Content-Type', value: 'application/json' },
          ],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: String.raw`={{ JSON.stringify({
  number: $json.remoteJid,
  text: $json.text_to_send,
  delay: 0,
  quoted: $('Runtime Command Context').first().json.messageKey
    ? {
        key: $('Runtime Command Context').first().json.messageKey,
        message: $('Runtime Command Context').first().json.messagePayload || undefined
      }
    : undefined,
  linkPreview: false
}) }}`,
        options: {},
      },
    }),
    node({
      id: 'prepare-consumo-charts',
      name: 'Prepare Consumo Charts',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [2920, 100],
      parameters: { jsCode: prepareConsumoChartsCode },
    }),
    node({
      id: 'download-consumo-charts',
      name: 'Download Consumo Charts',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [3200, 100],
      parameters: { jsCode: downloadConsumoChartsCode },
    }),
    node({
      id: 'only-valid-chart-media',
      name: 'Only Valid Chart Media',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [3480, 100],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
            version: 2,
          },
          conditions: [
            {
              id: 'has-media-base64',
              leftValue: '={{ $json.media }}',
              rightValue: '',
              operator: {
                type: 'string',
                operation: 'notEmpty',
              },
            },
            {
              id: 'is-image-mediatype',
              leftValue: '={{ $json.mediatype }}',
              rightValue: 'image',
              operator: {
                type: 'string',
                operation: 'equals',
              },
            },
          ],
          combinator: 'and',
        },
        options: {},
      },
    }),
    node({
      id: 'require-valid-chart-downloads',
      name: 'Require Valid Chart Downloads',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [3360, 100],
      parameters: { jsCode: requireValidChartDownloadsCode },
    }),
    node({
      id: 'send-chart-whatsapp',
      name: 'Send Chart to WhatsApp',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [3760, 100],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"EVOLUTION_API_URL\"] || 'http://evolution-api:8080').replace(/\\/$/, '') + '/message/sendMedia/' + $json.instance }}",
        sendHeaders: true,
        headerParameters: {
          parameters: [
            { name: 'apikey', value: "={{ $json.evo_apikey || $env[\"EVOLUTION_API_KEY\"] }}" },
            { name: 'Content-Type', value: 'application/json' },
          ],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: String.raw`={{ JSON.stringify({
  number: $json.remoteJid,
  mediatype: $json.mediatype || 'image',
  mimetype: $json.mimetype || 'image/png',
  caption: $json.caption || '',
  fileName: $json.fileName || 'consumo.png',
  media: $json.media,
  delay: Number($json.sendDelay || 0)
}) }}`,
        options: {
          batching: {
            batch: {
              batchSize: 1,
              batchInterval: 500,
            },
          },
        },
      },
    }),
  ],
  pinData: {},
  connections: {
    'Webhook Evolution API': { main: [[{ node: 'Parse Incoming Command', type: 'main', index: 0 }]] },
    'Parse Incoming Command': { main: [[{ node: 'Build Queue Payload', type: 'main', index: 0 }]] },
    'Build Queue Payload': { main: [[{ node: 'Enqueue Command', type: 'main', index: 0 }]] },
    'Enqueue Command': { main: [[{ node: 'Queue Full?', type: 'main', index: 0 }]] },
    'Queue Full?': { main: [[{ node: 'Format Queue Full', type: 'main', index: 0 }], []] },
    'Format Queue Full': { main: [[{ node: 'Send Queue Full to WhatsApp', type: 'main', index: 0 }]] },
    'Queue Worker Webhook': { main: [[{ node: 'Validate Queue Worker', type: 'main', index: 0 }]] },
    'Validate Queue Worker': { main: [[{ node: 'Runtime Command Context', type: 'main', index: 0 }]] },
    'Runtime Command Context': { main: [[{ node: 'Ensure Cache Table', type: 'main', index: 0 }]] },
    'Is Help Command?': {
      main: [
        [{ node: 'Format Help', type: 'main', index: 0 }],
        [{ node: 'Is Command Available?', type: 'main', index: 0 }],
      ],
    },
    'Format Help': { main: [[{ node: 'Send Help to WhatsApp', type: 'main', index: 0 }]] },
    'Ensure Cache Table': { main: [[{ node: 'Restore Parsed Input', type: 'main', index: 0 }]] },
    'Restore Parsed Input': {
      main: [[
        { node: 'Cache Row Exists?', type: 'main', index: 0 },
        { node: 'Cache Row Missing?', type: 'main', index: 0 },
      ]],
    },
    'Cache Row Exists?': { main: [[{ node: 'Get Cache Row', type: 'main', index: 0 }]] },
    'Get Cache Row': { main: [[{ node: 'Normalize Cached Client', type: 'main', index: 0 }]] },
    'Normalize Cached Client': { main: [[{ node: 'Cache Schema Current?', type: 'main', index: 0 }]] },
    'Cache Schema Current?': {
      main: [
        [{ node: 'Resolve Available Commands', type: 'main', index: 0 }],
        [{ node: 'Execute Discovery Sync', type: 'main', index: 0 }],
      ],
    },
    'Cache Row Missing?': { main: [[{ node: 'Execute Discovery Sync', type: 'main', index: 0 }]] },
    'Execute Discovery Sync': { main: [[{ node: 'Normalize Sync Result', type: 'main', index: 0 }]] },
    'Normalize Sync Result': { main: [[{ node: 'Resolve Available Commands', type: 'main', index: 0 }]] },
    'Resolve Available Commands': { main: [[{ node: 'Is Help Command?', type: 'main', index: 0 }]] },
    'Is Command Available?': {
      main: [
        [{ node: 'Build Zabbix Items Query', type: 'main', index: 0 }],
        [{ node: 'Format Unavailable Command', type: 'main', index: 0 }],
      ],
    },
    'Format Unavailable Command': { main: [[{ node: 'Send Help to WhatsApp', type: 'main', index: 0 }]] },
    'Build Zabbix Items Query': { main: [[{ node: 'Zabbix API - item.get', type: 'main', index: 0 }]] },
    'Zabbix API - item.get': { main: [[{ node: 'Prepare History 24h', type: 'main', index: 0 }]] },
    'Prepare History 24h': { main: [[{ node: 'Zabbix API - history.get', type: 'main', index: 0 }]] },
    'Zabbix API - history.get': { main: [[{ node: 'Format Response', type: 'main', index: 0 }]] },
    'Format Response': {
      main: [[
        { node: 'Only Text Response', type: 'main', index: 0 },
        { node: 'Prepare Consumo Charts', type: 'main', index: 0 },
      ]],
    },
    'Only Text Response': { main: [[{ node: 'Send to WhatsApp', type: 'main', index: 0 }]] },
    'Prepare Consumo Charts': { main: [[{ node: 'Download Consumo Charts', type: 'main', index: 0 }]] },
    'Download Consumo Charts': { main: [[{ node: 'Require Valid Chart Downloads', type: 'main', index: 0 }]] },
    'Require Valid Chart Downloads': { main: [[{ node: 'Only Valid Chart Media', type: 'main', index: 0 }]] },
    'Only Valid Chart Media': {
      main: [
        [{ node: 'Send Chart to WhatsApp', type: 'main', index: 0 }],
        [],
      ],
    },
  },
  active: false,
  settings: { executionOrder: 'v1' },
  versionId: 'zerotouch-runtime-consumo-graph-v6',
  meta: { templateCredsSetupCompleted: true },
  tags: [],
};

writeFileSync('Zabbix_WhatsApp_ZeroTouch_Discovery-Sync.json', `${JSON.stringify(discovery, null, 2)}\n`);
writeFileSync('Zabbix_WhatsApp_ZeroTouch_Runtime.json', `${JSON.stringify(runtime, null, 2)}\n`);
