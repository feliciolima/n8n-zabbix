const json = `{ "code": "let msg = \`Hello\\\\nWorld\`;" }`;
const parsed = JSON.parse(json);
console.log(parsed.code);
