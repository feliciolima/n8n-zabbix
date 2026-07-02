const fs = require('fs');
const file = '/home/flic/GoogleDrive_Sync/Wiki_Ekipi/20_Infraestrutura/Zabbix/Templates/n8n/Zabbix_WhatsApp_Static.json';
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

// Update Config & Mapping (node 1)
data.nodes[1].parameters.jsCode = `// ====== CONFIGURAÇÕES GLOBAIS ======
const config = {
  ZABBIX_URL: "http://zabbix-frontend:8080/api_jsonrpc.php",
  ZABBIX_TOKEN: "SEU_TOKEN_AQUI"
};

// MAPEAMENTO DIRETO (ID DO GRUPO WPP -> HOST ID ZABBIX)
const mapping = {
  "120363427916246888@g.us": {
    "nome": "WINSNET | NOC", "equipamento": "BGP-WINSNET",
    "bgp": "10735", "bng": "10736", "cgnat": "10735", "consumo": "10735"
  },
  "120363411105221669@g.us": {
    "nome": "Nobreak Telecom | NOC", "equipamento": "BGP-CGNAT-NOBREAK",
    "bgp": "10733", "bng": "10734", "cgnat": "10733", "consumo": "10733"
  },
  "120363425392479438@g.us": {
    "nome": "LGW Connect | NOC", "equipamento": "BORDA_CGNAT_BNG",
    "bgp": "10707", "bng": "10707", "cgnat": "10707", "consumo": "10707"
  },
  "120363427434280787@g.us": {
    "nome": "PixNet | NOC", "equipamento": "BORDA-CGNAT-BNG_PIXNET",
    "bgp": "10706", "bng": "10706", "cgnat": "10706", "consumo": "10706"
  },
  "120363427032001476@g.us": {
    "nome": "MMNET | NOC", "equipamento": "MMNET-BRD-CGNAT-BNG",
    "bgp": "10732", "bng": "10732", "cgnat": "10732", "consumo": "10732"
  },
  "120363427684364284@g.us": {
    "nome": "FLSolutions | NOC", "equipamento": "EU50G-FELICIO",
    "bgp": "10716", "bng": "10716", "cgnat": "10716", "consumo": "10716"
  },
  "120363427542625899@g.us": {
    "nome": "Nobre | NOC", "equipamento": "RB750-NOBRE",
    "bgp": "10724", "bng": "10724", "cgnat": "10724", "consumo": "10724"
  }
};
// ===================================

const body = $input.all()[0].json.body || $input.all()[0].json;

// Extrai dados da Evolution API v2
const text = body.data?.message?.conversation || body.data?.message?.extendedTextMessage?.text || body.message?.conversation || "";
const remoteJid = body.data?.key?.remoteJid || body.key?.remoteJid || "unknown";
const messageKey = body.data?.key || body.key || null;

const raw_text = text.trim().toLowerCase();

const evo_url = "http://evolution-api:8080/message/sendText/" + body.instance;
const evo_apikey = body.apikey;

let command = null;
if (raw_text.startsWith("/status bgp")) command = "bgp";
else if (raw_text.startsWith("/status bng")) command = "bng";
else if (raw_text.startsWith("/status cgnat")) command = "cgnat";
else if (raw_text.startsWith("/status consumo")) command = "consumo";
else if (raw_text.startsWith("/status saude")) command = "saude";
else if (raw_text.startsWith("/status sfp")) command = "sfp";
else if (raw_text.startsWith("/status ptp")) command = "ptp";
else if (raw_text.startsWith("/status ping")) command = "ping";
else if (raw_text === "/status") command = "all";

if (!command) return []; // Ignora o fluxo se não for um comando

// Procura na lista estática
const client_map = mapping[remoteJid];
if (!client_map) throw new Error("Grupo do WhatsApp não está na lista de clientes.");

let search_keys = [];
let hostids = [];

if (command === "bgp" || command === "all") {
    if (client_map.bgp) {
        search_keys.push("bgp.session.state", "bgp.session.rcvd");
        hostids.push(client_map.bgp);
    }
}
if (command === "bng" || command === "all") {
    if (client_map.bng) {
        search_keys.push("mikrotik.pppoe.total.connections");
        hostids.push(client_map.bng);
    }
}
if (command === "consumo" || command === "cgnat" || command === "all") {
    let hid = command === "cgnat" ? client_map.cgnat : client_map.consumo;
    if (hid) {
        search_keys.push("net.if.in[", "net.if.out[");
        hostids.push(hid);
    }
}
if (command === "saude" || command === "all") {
    if (client_map.bgp) hostids.push(client_map.bgp);
    if (client_map.bng) hostids.push(client_map.bng);
    search_keys.push("system.cpu.util[", "vm.memory.util[", "sensor.temp.value[");
}
if (command === "sfp" || command === "ptp" || command === "all") {
    if (client_map.bgp) hostids.push(client_map.bgp);
    if (client_map.bng) hostids.push(client_map.bng);
    search_keys.push("sfp.rx[", "sfp.tx[", "mimosa.radio.signal", "ubntStaSignal[", "signal");
}
if (command === "ping" || command === "all") {
    if (client_map.bgp) hostids.push(client_map.bgp);
    search_keys.push("remote.ping.loss[", "remote.ping.rtt[");
}

if (search_keys.length === 0) {
    throw new Error("Nenhum serviço configurado encontrado para este comando.");
}

// Prepara parâmetros limpando duplicatas
const zabbix_params = {
    "output": ["name", "lastvalue", "key_"],
    "hostids": [...new Set(hostids)],
    "search": { "key_": search_keys },
    "searchByAny": true
};

return {
  config: config,
  evo_url: evo_url,
  evo_apikey: evo_apikey,
  text: raw_text,
  command: command,
  remoteJid: remoteJid,
  messageKey: messageKey,
  zabbix_params: zabbix_params,
  nome_empresa: client_map.nome,
  equipamento: client_map.equipamento
};`;

// Update Format Response (node 3)
data.nodes[3].parameters.jsCode = `const items = $input.all()[0].json.result || [];
const conf = $('Config & Mapping').first().json;

let data = new Date();
let dataStr = data.toLocaleDateString("pt-BR", {timeZone: "America/Sao_Paulo"}) + " " + data.toLocaleTimeString("pt-BR", {timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit"});

let msg = \`*\${conf.nome_empresa}*\\n*\${conf.equipamento}*\\n\\n\`;
msg += \`Status geral: *NORMAL*\\n\`;
msg += \`Atualizado: \\\`\${dataStr}\\\`\\n\\n\`;

let sessions = {};
let pppoe = null;
let consumo_in = {};
let sfps = {};
let saude = { cpu: [], mem: null, temp: [] };
let pings = {};

for (let item of items) {
    if (item.key_.includes("pppoe.total")) {
        pppoe = item.lastvalue;
    } else if (item.name.includes("UPSTREAM") && item.key_.startsWith("net.if.in[")) {
        let match = item.name.match(/UPSTREAM-([^)]+)/);
        if (match) consumo_in[match[1]] = (Number(item.lastvalue) / 1000000000).toFixed(2);
    } else if (item.key_.startsWith("system.cpu.util[")) {
        saude.cpu.push(Number(item.lastvalue));
    } else if (item.key_.startsWith("vm.memory.util[")) {
        saude.mem = Number(item.lastvalue);
    } else if (item.key_.startsWith("sensor.temp.value[")) {
        saude.temp.push(Number(item.lastvalue));
    } else if (item.key_.startsWith("sfp.rx[") || item.key_.startsWith("sfp.tx[")) {
        let match = item.key_.match(/\\[(.*?)\\]/);
        if (match) {
            let port = match[1];
            if (!sfps[port]) sfps[port] = {};
            if (item.key_.startsWith("sfp.rx[")) sfps[port].rx = item.lastvalue;
            if (item.key_.startsWith("sfp.tx[")) sfps[port].tx = item.lastvalue;
        }
    } else if (item.key_.includes("mimosa.radio.signal") || item.key_.startsWith("ubntStaSignal[") || item.name.includes("Sinal")) {
        if (!sfps["PTP"]) sfps["PTP"] = {};
        sfps["PTP"][item.name] = item.lastvalue;
    } else if (item.key_.startsWith("remote.ping.")) {
        let match = item.key_.match(/\\[(.*?)\\]/);
        if (match) {
            let target = match[1];
            let nameMatch = item.name.match(/Peer BGP - (.*?) -/);
            let peerName = nameMatch ? nameMatch[1] : target;
            if (!pings[peerName]) pings[peerName] = {};
            if (item.key_.includes(".loss[")) pings[peerName].loss = item.lastvalue;
            if (item.key_.includes(".rtt[")) pings[peerName].rtt = item.lastvalue;
        }
    } else {
        let match = item.key_.match(/\\[(.*?)\\]/);
        if (match && item.key_.includes("bgp.session")) {
            let peer = match[1];
            if (!sessions[peer]) sessions[peer] = {};
            if (item.key_.includes("state")) sessions[peer].state = item.lastvalue;
            if (item.key_.includes("rcvd")) sessions[peer].rcvd = item.lastvalue;
        }
    }
}

if (conf.command === "saude" || conf.command === "all") {
    if (saude.cpu.length > 0 || saude.mem !== null) {
        msg += "*Saúde*\\n";
        let parts = [];
        if (saude.cpu.length > 0) {
            let avgCpu = saude.cpu.reduce((a,b) => a+b, 0) / saude.cpu.length;
            parts.push(\`CPU: *\${avgCpu.toFixed(1)}%*\`);
        }
        if (saude.mem !== null) parts.push(\`RAM: *\${saude.mem.toFixed(1)}%*\`);
        msg += parts.join("  |  ") + "\\n";
        
        if (saude.temp.length > 0) {
            let maxTemp = Math.max(...saude.temp);
            msg += \`Temp: *\${maxTemp.toFixed(1)} °C*\\n\`;
        }
        msg += "\\n";
    }
}

if (conf.command === "consumo" || conf.command === "cgnat" || conf.command === "all") {
    if (Object.keys(consumo_in).length > 0) {
        msg += "*Tráfego*\\n";
        let total_in = 0;
        for (let peer in consumo_in) {
            let gbps = Number(consumo_in[peer]);
            total_in += gbps;
            msg += \`\${peer}: *\${gbps.toFixed(2)} Gbps*\\n\`;
        }
        msg += \`Total: *\${total_in.toFixed(2)} Gbps*\\n\\n\`;
    }
}

if (conf.command === "sfp" || conf.command === "ptp" || conf.command === "ping" || conf.command === "all") {
    let hasEnlace = false;
    let enlaceMsg = "*Enlace*\\n";
    
    if (Object.keys(sfps).length > 0) {
        for (let port in sfps) {
            if (port === "PTP") {
                for (let ptpName in sfps[port]) {
                    enlaceMsg += \`\${ptpName.replace('Mimosa: Signal strength', 'Mimosa').replace('Sinal', 'Mimosa')}: *\${sfps[port][ptpName]} dBm*\\n\`;
                    hasEnlace = true;
                }
            } else {
                if (sfps[port].rx !== undefined || sfps[port].tx !== undefined) {
                    let rx = sfps[port].rx ? Number(sfps[port].rx).toFixed(2) : "N/A";
                    let tx = sfps[port].tx ? Number(sfps[port].tx).toFixed(2) : "N/A";
                    enlaceMsg += \`Óptico RX/TX: *\${rx} / \${tx} dBm*\\n\`;
                    hasEnlace = true;
                }
            }
        }
    }
    
    if (Object.keys(pings).length > 0) {
        for (let peer in pings) {
            let p_parts = [];
            if (pings[peer].loss) p_parts.push(\`Perda: *\${Number(pings[peer].loss).toFixed(0)}%*\`);
            if (pings[peer].rtt) p_parts.push(\`Latência: *\${Number(pings[peer].rtt).toFixed(1)} ms*\`);
            if (p_parts.length > 0) {
                enlaceMsg += p_parts.join("  |  ") + "\\n";
                hasEnlace = true;
            }
        }
    }
    
    if (hasEnlace) msg += enlaceMsg + "\\n";
}

if (conf.command === "bgp" || conf.command === "bng" || conf.command === "all") {
    let hasBgpBng = false;
    let bMsg = "*BGP / BNG*\\n";
    
    if (Object.keys(sessions).length > 0) {
        for (let peer in sessions) {
            let status = sessions[peer].state == "1" ? "*UP*" : "*DOWN*";
            let routes = sessions[peer].rcvd || 0;
            bMsg += \`Peer: \\\`\${peer}\\\` — \${status}\\n\`;
            bMsg += \`Rotas: *\${routes}*\\n\`;
            hasBgpBng = true;
        }
    }
    
    if (pppoe !== null) {
        bMsg += \`PPPoE: *\${pppoe} online*\\n\`;
        hasBgpBng = true;
    }
    
    if (hasBgpBng) msg += bMsg + "\\n";
}

return { text_to_send: msg.trim(), remoteJid: conf.remoteJid };`;

fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
console.log("JSON atualizado com sucesso!");
