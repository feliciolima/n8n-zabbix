const fs = require('fs');
const file = '/home/flic/GoogleDrive_Sync/Wiki_Ekipi/20_Infraestrutura/Zabbix/Templates/n8n/Zabbix_WhatsApp_Static.json';
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

let jsCode = data.nodes[3].parameters.jsCode;

// 1. saude init
jsCode = jsCode.replace('let saude = { cpu: [], mem: null, temp: [] };', 'let saude = {};');

// 2. saude population
jsCode = jsCode.replace(/} else if \(item\.key_\.startsWith\("system\.cpu\.util\["\)\) {[\s\S]*?} else if \(item\.key_\.startsWith\("sfp\.rx\["\)/, `} else if (item.key_.startsWith("system.cpu.util[")) {
        if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
        saude[hostName].cpu.push(Number(item.lastvalue));
    } else if (item.key_.startsWith("vm.memory.util[")) {
        if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
        saude[hostName].mem = Number(item.lastvalue);
    } else if (item.key_.startsWith("sensor.temp.value[")) {
        if (!saude[hostName]) saude[hostName] = { cpu: [], mem: null, temp: [] };
        saude[hostName].temp.push(Number(item.lastvalue));
    } else if (item.key_.startsWith("sfp.rx[")`);

// 3. ping population
jsCode = jsCode.replace(/} else if \(item\.key_\.startsWith\("remote\.ping\."\)\) {[\s\S]*?} else {/, `} else if (item.key_.startsWith("remote.ping.")) {
        let match = item.key_.match(/\\[(.*?)\\]/);
        if (match) {
            let target = match[1];
            let peerName = target;
            let aliasMatch = item.name.match(/\\(([^)]+)\\)/);
            if (aliasMatch) peerName += " (" + aliasMatch[1] + ")";
            else {
                let nameM = item.name.match(/Peer BGP - (.*?) -/);
                if (nameM) peerName = nameM[1];
            }
            let key = peerName + "_" + hostName;
            if (!pings[key]) pings[key] = { name: peerName, host: hostName };
            if (item.key_.includes(".loss[")) pings[key].loss = item.lastvalue;
            if (item.key_.includes(".rtt[")) pings[key].rtt = item.lastvalue;
        }
    } else {`);

// 4. saude format
jsCode = jsCode.replace(/if \(conf\.command === "saude" \|\| conf\.command === "all"\) {[\s\S]*?if \(conf\.command === "consumo"/, `if (conf.command === "saude" || conf.command === "all") {
    if (Object.keys(saude).length > 0) {
        msg += "*SAÚDE*\\n";
        for (let host in saude) {
            let h = saude[host];
            msg += \`*Equipamento:* \\\`\${host}\\\`\\n\`;
            let parts = [];
            if (h.cpu.length > 0) {
                let avgCpu = h.cpu.reduce((a,b) => a+b, 0) / h.cpu.length;
                parts.push(\`*CPU:* \\\`\${avgCpu.toFixed(1)}%\\\`\`);
            }
            if (h.mem !== null) parts.push(\`*RAM:* \\\`\${h.mem.toFixed(1)}%\\\`\`);
            if (parts.length > 0) msg += parts.join("  |  ") + "\\n";
            if (h.temp.length > 0) {
                let maxTemp = Math.max(...h.temp);
                msg += \`*Temp:* \\\`\${maxTemp.toFixed(1)} °C\\\`\\n\`;
            }
        }
        msg += "\\n";
    }
}

if (conf.command === "consumo"`);

// 5. ENLACES format (remove pings from it)
jsCode = jsCode.replace(/if \(Object\.keys\(pings\)\.length > 0\) {[\s\S]*?if \(hasEnlace\) msg \+= enlaceMsg \+ "\\n";/, `if (hasEnlace) msg += enlaceMsg + "\\n";`);
jsCode = jsCode.replace(/if \(conf\.command === "sfp" \|\| conf\.command === "ptp" \|\| conf\.command === "ping" \|\| conf\.command === "all"\) {/, `if (conf.command === "sfp" || conf.command === "ptp" || conf.command === "all") {`);

// 6. Insert new PING format block before BGP
jsCode = jsCode.replace(/if \(conf\.command === "bgp" \|\| conf\.command === "all"\) {/, `if (conf.command === "ping" || conf.command === "all") {
    if (Object.keys(pings).length > 0) {
        msg += "*LATÊNCIA E PERDA*\\n";
        for (let key in pings) {
            let p = pings[key];
            let p_parts = [];
            if (p.loss) p_parts.push(\`*Perda:* \\\`\${Number(p.loss).toFixed(0)}%\\\`\`);
            if (p.rtt) p_parts.push(\`*Latência:* \\\`\${Number(p.rtt).toFixed(1)} ms\\\`\`);
            if (p_parts.length > 0) {
                msg += \`*Alvo:* \\\`\${p.name}\\\` [\\`\${p.host}\\`]?\\n\`.replace('?[\\`\\`]', '').replace('?', '');
                msg += p_parts.join("  |  ") + "\\n";
            }
        }
        msg += "\\n";
    }
}

if (conf.command === "bgp" || conf.command === "all") {`);


data.nodes[3].parameters.jsCode = jsCode;
fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
console.log("Updated via script successfully.");
