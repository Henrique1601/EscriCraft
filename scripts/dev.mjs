import { spawn } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const tsxBin = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const server = spawn(process.execPath, [tsxBin, 'watch', 'server/index.ts'], {
  stdio: 'inherit',
});

const client = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5173'], {
  stdio: 'inherit',
});

function shutdown() {
  server.kill();
  client.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
