// Starts the API (port 8787) and the Vite dev server (port 5173, proxies /api) together.
import { spawn } from 'node:child_process';
const isWin = process.platform === 'win32';
const run = (name, args) => {
  const p = spawn(isWin ? 'npm.cmd' : 'npm', ['run', ...args], { stdio: 'inherit', shell: isWin });
  p.on('exit', (code) => {
    console.log(`[dev] ${name} exited (${code}); stopping`);
    process.exit(code ?? 0);
  });
  return p;
};
const procs = [run('api', ['dev:api']), run('web', ['dev:web'])];
process.on('SIGINT', () => procs.forEach((p) => p.kill()));
