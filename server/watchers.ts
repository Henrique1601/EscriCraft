import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { OfficeStore } from './store.ts';

function watchIfExists(
  dirPath: string,
  onChange: (filename: string) => void,
): boolean {
  try {
    if (!fs.existsSync(dirPath)) return false;
    fs.watch(dirPath, { recursive: true }, (_eventType, filename) => {
      if (filename) onChange(String(filename));
    });
    return true;
  } catch {
    return false;
  }
}

export function startLocalWatchers(store: OfficeStore): void {
  const home = os.homedir();
  const claudeDir = path.join(home, '.claude', 'projects');
  const geminiBrainDir = path.join(home, '.gemini', 'antigravity', 'brain');
  const codexDir = path.join(home, '.codex');

  let lastTrigger = 0;
  const throttled = (fn: () => void) => {
    const now = Date.now();
    if (now - lastTrigger < 1200) return;
    lastTrigger = now;
    fn();
  };

  const claudeOk = watchIfExists(claudeDir, (file) => {
    if (!file.endsWith('.jsonl')) return;
    throttled(() => {
      store.applyHookEvent({
        agentId: 'claude-backend-1',
        runtime: 'claude-code',
        department: 'tech',
        status: 'working',
        tool: 'Transcript',
        task: `Atividade detectada em ${path.basename(file)}`,
        tokensDelta: 120,
      });
    });
  });

  const antigravityOk = watchIfExists(geminiBrainDir, (file) => {
    if (!file.endsWith('.jsonl') && !file.endsWith('.md')) return;
    throttled(() => {
      store.applyHookEvent({
        agentId: 'global-master',
        runtime: 'antigravity',
        department: 'diretoria',
        status: 'working',
        tool: 'Antigravity',
        task: `Sessão ativa: ${path.basename(file)}`,
        tokensDelta: 90,
      });
    });
  });

  const codexOk = watchIfExists(codexDir, (file) => {
    throttled(() => {
      store.applyHookEvent({
        agentId: 'codex-qa-1',
        runtime: 'codex',
        department: 'tech',
        status: 'bash',
        tool: 'Codex',
        task: `Atualização Codex em ${path.basename(file)}`,
        tokensDelta: 80,
      });
    });
  });

  store.setWatchedSources({
    claudeCode: claudeOk,
    antigravity: antigravityOk,
    codex: codexOk,
    geminiCli: fs.existsSync(path.join(home, '.gemini')),
  });
}
