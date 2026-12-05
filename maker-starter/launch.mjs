import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const installed = spawnSync(windows ? 'npm.cmd' : 'npm',
  ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: fileURLToPath(new URL('.', import.meta.url)), shell: windows, stdio: 'inherit',
  });
if (installed.error) throw installed.error;
if (installed.status !== 0) process.exit(installed.status ?? 1);
process.env.MERAK_BIND = '127.0.0.1';
await import('./server.mjs');
