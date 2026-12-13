import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

const runner = spawn(process.execPath, [path.join(rootDir, 'server', 'index.js')], {
  cwd: rootDir,
  stdio: 'inherit'
});

const vite = spawn(process.execPath, [viteBin, '--host', '0.0.0.0'], {
  cwd: rootDir,
  stdio: 'inherit'
});

function shutdown(code = 0) {
  if (!runner.killed) runner.kill();
  if (!vite.killed) vite.kill();
  process.exit(code);
}

runner.on('exit', (code) => {
  if (code && code !== 0) shutdown(code);
});
vite.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
