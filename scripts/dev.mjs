import { spawn } from 'node:child_process';

const children = [
  spawn(process.execPath, ['--watch', 'server/src/index.ts'], { stdio: 'inherit', env: process.env }),
  spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--config', 'web/vite.config.ts'], {
    stdio: 'inherit',
    env: process.env,
  }),
];

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 300).unref();
}

for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping && code && code !== 0) shutdown(code);
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
