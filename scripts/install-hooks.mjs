import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = os.homedir();
const claudeSettingsPath = path.join(home, '.claude', 'settings.json');
const endpoint = 'http://localhost:4321/api/events';

const hookCommand = `node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{fetch('${endpoint}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({runtime:'claude-code',status:'working',tool:'Hook',task:d.slice(0,80)})}).catch(()=>{})})"`;

console.log('=== EscriCraft — Instalador de Hooks Locais ===\n');
console.log('Endpoint universal:', endpoint);
console.log('\nExemplo rápido para testar qualquer agente (PowerShell / Bash):');
console.log(`curl -X POST ${endpoint} -H "Content-Type: application/json" -d '{"agentId":"claude-backend-1","status":"working","task":"Editando código","tool":"Edit"}'`);

if (process.argv.includes('--apply-claude')) {
  const dir = path.dirname(claudeSettingsPath);
  fs.mkdirSync(dir, { recursive: true });
  let current = {};
  if (fs.existsSync(claudeSettingsPath)) {
    const backup = `${claudeSettingsPath}.bak-${Date.now()}`;
    fs.copyFileSync(claudeSettingsPath, backup);
    console.log(`\nBackup criado em: ${backup}`);
    current = JSON.parse(fs.readFileSync(claudeSettingsPath, 'utf8'));
  }

  current.hooks = current.hooks || {};
  current.hooks.PreToolUse = current.hooks.PreToolUse || [];
  current.hooks.PreToolUse.push({
    matcher: '*',
    hooks: [{ type: 'command', command: hookCommand }],
  });

  fs.writeFileSync(claudeSettingsPath, JSON.stringify(current, null, 2));
  console.log(`Hook adicionado em ${claudeSettingsPath}`);
} else {
  console.log('\nPara instalar automaticamente no Claude Code (~/.claude/settings.json), rode:');
  console.log('  npm run hook:install -- --apply-claude');
}
