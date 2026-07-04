import { writeFileSync } from 'node:fs';

const tableName = 'zabbix_whatsapp_cache';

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

const buildCapabilityQueryCode = code(function () {
const hostResponse = $('Zabbix API - host.get').item.json;
const context = $('Select Hostgroup').item.json;
const hosts = hostResponse.result || [];

if (hosts.length === 0) {
  throw new Error(`Nenhum host encontrado no hostgroup ${context.hostgroupName}.`);
}

const capabilityKeys = [
  'bgp.session.state',
  'bgp.session.rcvd',
  'rosv7.bgp.session.state',
  'rosv7.bgp.session.rcvd',
  'mikrotik.pppoe.total.connections',
  'pppoe.service.',
  'rosv7.pppoe.total.connections',
  'rosv7.pppoe.service.active[',
  'net.if.in[',
  'net.if.out[',
  'system.cpu.util[',
  'vm.memory.util[',
  'sensor.temp.value[',
  'sfp.rx[',
  'sfp.tx[',
  'sfp.[rx.',
  'sfp.[tx.',
  'rosv7.sfp.rx[',
  'rosv7.sfp.tx[',
  'mimosa.radio.signal',
  'ubntStaSignal[',
  'remote.ping.loss[',
  'remote.ping.rtt[',
  'rosv7.remote.ping.loss[',
  'rosv7.remote.ping.rtt[',
];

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
  },
};
});

const buildCachePayloadCode = code(function () {
const context = $('Build Capability Item Query').item.json;
const items = $json.result || [];

const capabilityRules = {
  bgp: (item) => item.key_.includes('bgp.session.state') || item.key_.includes('bgp.session.rcvd') || item.key_.includes('rosv7.bgp.session.state') || item.key_.includes('rosv7.bgp.session.rcvd'),
  bng: (item) => item.key_.includes('mikrotik.pppoe.total.connections') || item.key_.includes('rosv7.pppoe.total.connections') || item.key_.startsWith('pppoe.service.') || item.key_.startsWith('rosv7.pppoe.service.active['),
  consumo: (item) => item.key_.startsWith('net.if.in[') || item.key_.startsWith('net.if.out['),
  cgnat: (item) => item.key_.startsWith('net.if.in[') || item.key_.startsWith('net.if.out['),
  saude: (item) => item.key_.startsWith('system.cpu.util[') || item.key_.startsWith('vm.memory.util[') || item.key_.startsWith('sensor.temp.value['),
  sfp: (item) => item.key_.startsWith('sfp.rx[') || item.key_.startsWith('sfp.tx[') || item.key_.startsWith('sfp.[rx.') || item.key_.startsWith('sfp.[tx.') || item.key_.startsWith('rosv7.sfp.rx[') || item.key_.startsWith('rosv7.sfp.tx['),
  ptp: (item) => item.key_.includes('mimosa.radio.signal') || item.key_.startsWith('ubntStaSignal[') || item.key_.toLowerCase().includes('signal'),
  ping: (item) => item.key_.startsWith('remote.ping.loss[') || item.key_.startsWith('remote.ping.rtt[') || item.key_.startsWith('rosv7.remote.ping.loss[') || item.key_.startsWith('rosv7.remote.ping.rtt['),
};

const hostMap = new Map(context.hosts.map((host) => [
  String(host.hostid),
  { ...host, capabilities: [] },
]));

for (const item of items) {
  const hostid = String(item.hostid || item.hosts?.[0]?.hostid || '');
  if (!hostid || !hostMap.has(hostid) || !item.key_) continue;

  const host = hostMap.get(hostid);
  for (const [capability, matcher] of Object.entries(capabilityRules)) {
    if (matcher(item) && !host.capabilities.includes(capability)) {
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
});

const buildItemsQueryCode = code(function () {
const commandCapabilities = {
  bgp: ['bgp'],
  bng: ['bng'],
  cgnat: ['cgnat', 'consumo'],
  consumo: ['consumo'],
  saude: ['saude'],
  sfp: ['sfp'],
  ptp: ['ptp', 'sfp'],
  ping: ['ping'],
  all: ['bgp', 'bng', 'consumo', 'cgnat', 'saude', 'sfp', 'ptp', 'ping'],
};

const capabilityKeys = {
  bgp: ['bgp.session.state', 'bgp.session.rcvd', 'rosv7.bgp.session.state', 'rosv7.bgp.session.rcvd'],
  bng: ['mikrotik.pppoe.total.connections', 'pppoe.service.[', 'rosv7.pppoe.total.connections', 'rosv7.pppoe.service.active['],
  cgnat: ['net.if.in[', 'net.if.out['],
  consumo: ['net.if.in[', 'net.if.out['],
  saude: ['system.cpu.util[', 'vm.memory.util[', 'sensor.temp.value['],
  sfp: ['sfp.rx[', 'sfp.tx[', 'sfp.[rx.', 'sfp.[tx.', 'rosv7.sfp.rx[', 'rosv7.sfp.tx['],
  ptp: ['mimosa.radio.signal', 'ubntStaSignal[', 'signal'],
  ping: ['remote.ping.loss[', 'remote.ping.rtt[', 'rosv7.remote.ping.loss[', 'rosv7.remote.ping.rtt['],
};

return $input.all().flatMap((input) => {
  const conf = input.json;
  const cache = conf.cache;
  const wantedCapabilities = commandCapabilities[conf.command] || [];
  const hostids = new Set();
  const searchKeys = new Set();

  for (const capability of wantedCapabilities) {
    for (const hostid of cache.hostidsByCapability?.[capability] || []) {
      hostids.add(hostid);
    }
    for (const key of capabilityKeys[capability] || []) {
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
        search: { key_: [...searchKeys] },
        searchByAny: true,
      },
    },
  }];
});
});

const prepareHistoryCode = code(function () {
const items = $('Zabbix API - item.get').first().json.result || [];
const conf = $('Build Zabbix Items Query').first().json;

const now = Math.floor(Date.now() / 1000);
const targetTs = now - 86400;
const windowSeconds = 900;

const needsConsumptionHistory = ['consumo', 'cgnat', 'all'].includes(conf.command);
const consumptionItems = needsConsumptionHistory
  ? items.filter((item) => (
      item.itemid &&
      item.name &&
      /(?:UPSTREAM|UPLINK)/i.test(item.name) &&
      item.key_ &&
      item.key_.startsWith('net.if.in[')
    ))
  : [];

const byHistoryType = {};

for (const item of consumptionItems) {
  const historyType = String(item.value_type ?? '0');
  if (!['0', '3'].includes(historyType)) continue;
  if (!byHistoryType[historyType]) byHistoryType[historyType] = [];
  byHistoryType[historyType].push(item.itemid);
}

return ['0', '3'].map((historyType) => {
  const itemids = [...new Set(byHistoryType[historyType] || [])];
  return {
    json: {
      ...conf,
      target_ts: targetTs,
      zabbix_history_params: {
        output: ['itemid', 'clock', 'value'],
        history: Number(historyType),
        itemids: itemids.length > 0 ? itemids : ['0'],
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

for (const item of items) {
  const hostName = item.hosts && item.hosts.length > 0 ? item.hosts[0].name : '';

  if (item.key_.includes('pppoe.total') || item.key_.includes('mikrotik.pppoe.total.connections')) {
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
        consumo_in[peerName] = { currentGbps, historyGbps };
      }
    }
  } else if (item.key_.startsWith('system.cpu.util[')) {
    if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
    saude[hostName].cpu.push(Number(item.lastvalue));
  } else if (item.key_.startsWith('vm.memory.util[')) {
    if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
    saude[hostName].mem = Number(item.lastvalue);
  } else if (item.key_.startsWith('sensor.temp.value[')) {
    if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
    saude[hostName].temp.push(Number(item.lastvalue));
  } else if (item.key_.startsWith('sfp.rx[') || item.key_.startsWith('sfp.tx[') || item.key_.startsWith('sfp.[rx.') || item.key_.startsWith('sfp.[tx.') || item.key_.startsWith('rosv7.sfp.rx[') || item.key_.startsWith('rosv7.sfp.tx[')) {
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
      if (item.key_.startsWith('sfp.tx[') || item.key_.startsWith('sfp.[tx.') || item.key_.startsWith('rosv7.sfp.tx[')) sfps[key].tx = item.lastvalue;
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

if (conf.command === 'saude' || conf.command === 'all') {
  if (Object.keys(saude).length > 0) {
    msg += '*Saúde do equipamento*\n';
    for (const host in saude) {
      const h = saude[host];
      if (Object.keys(saude).length > 1) msg += `Equipamento: \`${host}\`\n`;
      if (h.cpu.length > 0) {
        const avgCpu = h.cpu.reduce((a, b) => a + b, 0) / h.cpu.length;
        msg += `- CPU: \`${avgCpu.toFixed(1)}%\`\n`;
      }
      if (h.mem !== null) msg += `- Memória: \`${h.mem.toFixed(1)}%\`\n`;
      if (h.temp.length > 0) msg += `- Temperatura: \`${Math.max(...h.temp).toFixed(1)} °C\`\n`;
    }
    msg += '\n';
  }
}

if (conf.command === 'consumo' || conf.command === 'cgnat' || conf.command === 'all') {
  const consumoPeers = Object.entries(consumo_in)
    .filter(([, consumo]) => (Number(consumo.currentGbps) || 0) >= minConsumptionGbps);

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
      msg += `- Uso atual: \`${gbps.toFixed(2)} Gbps\`\n`;
      if (gbps24 !== null && !Number.isNaN(gbps24)) {
        has_24h = true;
        total_24h += gbps24;
      }
    }
    msg += `- Total em uso: \`${total_in.toFixed(2)} Gbps\`\n\n`;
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
    const status = sessions[peer].state == '1' ? 'UP' : 'DOWN';
    bMsg += `- \`${peer}\` | Status \`${status}\` | Rotas \`${sessions[peer].rcvd || 0}\`\n`;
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

if (msg.length === initialMsgLength) return [];

return [{
  json: {
    text_to_send: msg.trim(),
    remoteJid: conf.remoteJid,
  },
}];
});

const discovery = {
  name: 'Zabbix WhatsApp ZeroTouch - Discovery Sync',
  nodes: [
    node({
      id: 'schedule-sync',
      name: 'Every 15 minutes',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.3,
      position: [-920, -80],
      parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } },
    }),
    node({
      id: 'execute-trigger',
      name: 'When Executed by Bot Runtime',
      type: 'n8n-nodes-base.executeWorkflowTrigger',
      typeVersion: 1,
      position: [-920, 160],
      parameters: {},
    }),
    node({
      id: 'capture-discovery-input',
      name: 'Capture Discovery Input',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-800, 40],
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
      position: [-680, 40],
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
      position: [-440, 40],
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
      position: [-560, 40],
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
      position: [-200, 40],
      parameters: zabbixRequest('user.get', '$json.zabbix_params', 1),
    }),
    node({
      id: 'normalize-users',
      name: 'Normalize Users and Medias',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [40, 40],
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
      position: [280, 40],
      parameters: zabbixRequest('hostgroup.get', '$json.zabbix_params', 2),
    }),
    node({
      id: 'select-hostgroup',
      name: 'Select Hostgroup',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [520, 40],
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
      position: [760, 40],
      parameters: zabbixRequest('host.get', '$json.zabbix_params', 3),
    }),
    node({
      id: 'build-capability-query',
      name: 'Build Capability Item Query',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1000, 40],
      parameters: codeParameters(buildCapabilityQueryCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'zabbix-capability-items',
      name: 'Zabbix API - capability item.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [1240, 40],
      parameters: zabbixRequest('item.get', '$json.zabbix_params', 4),
    }),
    node({
      id: 'build-cache-payload',
      name: 'Build Cache Payload',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1480, 40],
      parameters: codeParameters(buildCachePayloadCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'upsert-cache',
      name: 'Upsert Cache Row',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [1720, 40],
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

const parseIncomingCode = code(function () {
const body = $input.all()[0].json.body || $input.all()[0].json;
const text =
  body.data?.message?.conversation ||
  body.data?.message?.extendedTextMessage?.text ||
  body.message?.conversation ||
  '';
const remoteJid = body.data?.key?.remoteJid || body.key?.remoteJid || body.remoteJid || 'unknown';
const messageKey = body.data?.key || body.key || null;
const messagePayload = body.data?.message || body.message || null;
const raw_text = text.trim().toLowerCase();

const commands = {
  '/bgp': 'bgp',
  '/status bgp': 'bgp',
  '/bng': 'bng',
  '/status bng': 'bng',
  '/cgnat': 'cgnat',
  '/status cgnat': 'cgnat',
  '/consumo': 'consumo',
  '/status consumo': 'consumo',
  '/saude': 'saude',
  '/status saude': 'saude',
  '/sfp': 'sfp',
  '/status sfp': 'sfp',
  '/ptp': 'ptp',
  '/status ptp': 'ptp',
  '/ping': 'ping',
  '/status ping': 'ping',
  '/status': 'all',
};

const command = commands[raw_text] || null;
if (!command) return [];

const instance = body.instance || '';

return [{
  json: {
    text: raw_text,
    command,
    remoteJid,
    messageKey,
    messagePayload,
    instance,
    evo_apikey: body.apikey || '',
    raw_body: body,
  },
}];
});

const normalizeCacheCode = code(function () {
const row = $json;
const conf = $('Parse Incoming Command').first().json;
const cache = JSON.parse(row.cacheJson);

return {
  ...conf,
  cache,
};
});

const normalizeSyncCode = code(function () {
const row = $json;
const conf = $('Parse Incoming Command').first().json;
const cache = row.cacheJson ? JSON.parse(row.cacheJson) : row.cache;

if (!cache) {
  throw new Error(`Discovery pontual não retornou cache para ${conf.remoteJid}.`);
}

return {
  ...conf,
  cache,
};
});

const runtime = {
  name: 'Zabbix WhatsApp ZeroTouch - Bot Runtime',
  nodes: [
    node({
      id: 'webhook-evolution',
      name: 'Webhook Evolution API',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 1,
      position: [-1120, 80],
      parameters: { httpMethod: 'POST', path: 'zabbix-whatsapp-zerotouch', options: {} },
    }),
    node({
      id: 'parse-command',
      name: 'Parse Incoming Command',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-880, 80],
      parameters: { jsCode: parseIncomingCode },
    }),
    node({
      id: 'ensure-runtime-cache-table',
      name: 'Ensure Cache Table',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-640, 80],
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
      position: [-400, 80],
      parameters: {
        jsCode: code(function () {
return [{
  json: $('Parse Incoming Command').first().json,
}];
}),
      },
    }),
    node({
      id: 'cache-exists',
      name: 'Cache Row Exists?',
      type: 'n8n-nodes-base.dataTable',
      typeVersion: 1.1,
      position: [-160, -40],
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
      position: [-160, 200],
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
      position: [80, -40],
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
      position: [320, -40],
      parameters: codeParameters(normalizeCacheCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'execute-discovery-sync',
      name: 'Execute Discovery Sync',
      type: 'n8n-nodes-base.executeWorkflow',
      typeVersion: 1.1,
      position: [80, 200],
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
      position: [320, 200],
      parameters: codeParameters(normalizeSyncCode, 'runOnceForEachItem'),
    }),
    node({
      id: 'build-items-query',
      name: 'Build Zabbix Items Query',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [560, 80],
      parameters: codeParameters(buildItemsQueryCode),
    }),
    node({
      id: 'zabbix-item-get',
      name: 'Zabbix API - item.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [800, 80],
      parameters: zabbixRequest('item.get', '$json.zabbix_params', 1),
    }),
    node({
      id: 'prepare-history',
      name: 'Prepare History 24h',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1040, 80],
      parameters: { jsCode: prepareHistoryCode },
    }),
    node({
      id: 'zabbix-history-get',
      name: 'Zabbix API - history.get',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [1280, 80],
      parameters: zabbixRequest('history.get', '$json.zabbix_history_params', 2),
    }),
    node({
      id: 'format-response',
      name: 'Format Response',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1520, 80],
      parameters: { jsCode: formatResponseCode },
    }),
    node({
      id: 'send-whatsapp',
      name: 'Send to WhatsApp',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.1,
      position: [1760, 80],
      parameters: {
        method: 'POST',
        url: "={{ ($env[\"EVOLUTION_API_URL\"] || 'http://evolution-api:8080').replace(/\\/$/, '') + '/message/sendText/' + $('Parse Incoming Command').first().json.instance }}",
        sendHeaders: true,
        headerParameters: {
          parameters: [
            { name: 'apikey', value: "={{ $('Parse Incoming Command').first().json.evo_apikey || $env[\"EVOLUTION_API_KEY\"] }}" },
            { name: 'Content-Type', value: 'application/json' },
          ],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: String.raw`={{ JSON.stringify({
  number: $json.remoteJid,
  text: $json.text_to_send,
  delay: 0,
  quoted: $('Parse Incoming Command').first().json.messageKey
    ? {
        key: $('Parse Incoming Command').first().json.messageKey,
        message: $('Parse Incoming Command').first().json.messagePayload || undefined
      }
    : undefined,
  linkPreview: false
}) }}`,
        options: {},
      },
    }),
  ],
  pinData: {},
  connections: {
    'Webhook Evolution API': { main: [[{ node: 'Parse Incoming Command', type: 'main', index: 0 }]] },
    'Parse Incoming Command': { main: [[{ node: 'Ensure Cache Table', type: 'main', index: 0 }]] },
    'Ensure Cache Table': { main: [[{ node: 'Restore Parsed Input', type: 'main', index: 0 }]] },
    'Restore Parsed Input': {
      main: [[
        { node: 'Cache Row Exists?', type: 'main', index: 0 },
        { node: 'Cache Row Missing?', type: 'main', index: 0 },
      ]],
    },
    'Cache Row Exists?': { main: [[{ node: 'Get Cache Row', type: 'main', index: 0 }]] },
    'Get Cache Row': { main: [[{ node: 'Normalize Cached Client', type: 'main', index: 0 }]] },
    'Normalize Cached Client': { main: [[{ node: 'Build Zabbix Items Query', type: 'main', index: 0 }]] },
    'Cache Row Missing?': { main: [[{ node: 'Execute Discovery Sync', type: 'main', index: 0 }]] },
    'Execute Discovery Sync': { main: [[{ node: 'Normalize Sync Result', type: 'main', index: 0 }]] },
    'Normalize Sync Result': { main: [[{ node: 'Build Zabbix Items Query', type: 'main', index: 0 }]] },
    'Build Zabbix Items Query': { main: [[{ node: 'Zabbix API - item.get', type: 'main', index: 0 }]] },
    'Zabbix API - item.get': { main: [[{ node: 'Prepare History 24h', type: 'main', index: 0 }]] },
    'Prepare History 24h': { main: [[{ node: 'Zabbix API - history.get', type: 'main', index: 0 }]] },
    'Zabbix API - history.get': { main: [[{ node: 'Format Response', type: 'main', index: 0 }]] },
    'Format Response': { main: [[{ node: 'Send to WhatsApp', type: 'main', index: 0 }]] },
  },
  active: false,
  settings: { executionOrder: 'v1' },
  versionId: 'zerotouch-runtime-v1',
  meta: { templateCredsSetupCompleted: true },
  tags: [],
};

writeFileSync('Zabbix_WhatsApp_ZeroTouch_Discovery.json', `${JSON.stringify(discovery, null, 2)}\n`);
writeFileSync('Zabbix_WhatsApp_ZeroTouch_Runtime.json', `${JSON.stringify(runtime, null, 2)}\n`);
