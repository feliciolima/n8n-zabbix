const fs = require('fs');
const file = '/home/flic/GoogleDrive_Sync/Wiki_Ekipi/20_Infraestrutura/Zabbix/Templates/n8n/Zabbix_WhatsApp_Static.json';
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

data.nodes[3].parameters.jsCode = `const items = $input.all()[0].json.result || [];
const conf = $('Config & Mapping').first().json;

let data = new Date();
let dataStr = data.toLocaleDateString("pt-BR", {timeZone: "America/Sao_Paulo"}) + " " + data.toLocaleTimeString("pt-BR", {timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit"});

let msg = \`*\${conf.nome_empresa}*\\n\\n\\\`\${conf.equipamento}\\\`\\n\\n\`;
msg += \`*Status geral:* \\\`NORMAL\\\`\\n\`;
msg += \`*Atualizado:* \\\`\${dataStr}\\\`\\n\\n\`;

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
        msg += "*SAÚDE*\\n";
        let parts = [];
        if (saude.cpu.length > 0) {
            let avgCpu = saude.cpu.reduce((a,b) => a+b, 0) / saude.cpu.length;
            parts.push(\`*CPU:* \\\`\${avgCpu.toFixed(1)}%\\\`\`);
        }
        if (saude.mem !== null) parts.push(\`*RAM:* \\\`\${saude.mem.toFixed(1)}%\\\`\`);
        msg += parts.join("  |  ") + "\\n";
        if (saude.temp.length > 0) {
            let maxTemp = Math.max(...saude.temp);
            msg += \`*Temp:* \\\`\${maxTemp.toFixed(1)} °C\\\`\\n\`;
        }
        msg += "\\n";
    }
}

if (conf.command === "consumo" || conf.command === "cgnat" || conf.command === "all") {
    if (Object.keys(consumo_in).length > 0) {
        msg += "*CONSUMO*\\n";
        let total_in = 0;
        for (let peer in consumo_in) {
            let gbps = Number(consumo_in[peer]);
            total_in += gbps;
            msg += \`*\${peer.replace('UPSTREAM-', '')}:* \\\`\${gbps.toFixed(2)} Gbps\\\`\\n\`;
        }
        msg += \`*Total:* \\\`\${total_in.toFixed(2)} Gbps\\\`\\n\\n\`;
    }
}

if (conf.command === "sfp" || conf.command === "ptp" || conf.command === "ping" || conf.command === "all") {
    let hasEnlace = false;
    let enlaceMsg = "*ENLACES*\\n";
    if (Object.keys(sfps).length > 0) {
        for (let port in sfps) {
            if (port === "PTP") {
                for (let ptpName in sfps[port]) {
                    enlaceMsg += \`*\${ptpName.replace('Mimosa: Signal strength', 'Mimosa').replace('Sinal ', '')}:* \\\`\${sfps[port][ptpName]} dBm\\\`\\n\`;
                    hasEnlace = true;
                }
            } else {
                if (sfps[port].rx !== undefined || sfps[port].tx !== undefined) {
                    let rx = sfps[port].rx ? Number(sfps[port].rx).toFixed(2) : "N/A";
                    let tx = sfps[port].tx ? Number(sfps[port].tx).toFixed(2) : "N/A";
                    enlaceMsg += \`*Interface:* \\\`\${port}\\\` *RX/TX:* \\\`\${rx} / \${tx} dBm\\\`\\n\`;
                    hasEnlace = true;
                }
            }
        }
    }
    if (Object.keys(pings).length > 0) {
        for (let peer in pings) {
            let p_parts = [];
            if (pings[peer].loss) p_parts.push(\`*Perda:* \\\`\${Number(pings[peer].loss).toFixed(0)}%\\\`\`);
            if (pings[peer].rtt) p_parts.push(\`*Latência:* \\\`\${Number(pings[peer].rtt).toFixed(1)} ms\\\`\`);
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
            let status = sessions[peer].state == "1" ? "\\\`UP\\\`" : "\\\`DOWN\\\`";
            let routes = sessions[peer].rcvd || 0;
            bMsg += \`*Peer:* \\\`\${peer}\\\` - \${status}\\n\`;
            bMsg += \`*Rotas:* \\\`\${routes}\\\`\\n\`;
            hasBgpBng = true;
        }
    }
    if (pppoe !== null) {
        bMsg += \`*PPPoE:* \\\`\${pppoe} online\\\`\\n\`;
        hasBgpBng = true;
    }
    if (hasBgpBng) msg += bMsg + "\\n";
}

return { text_to_send: msg.trim(), remoteJid: conf.remoteJid };`;

fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
console.log("Updated Format Response successfully.");
