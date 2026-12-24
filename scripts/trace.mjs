#!/usr/bin/env node
// Live [SYNC]/[ASYNC] log of all services (see documentation/sync-async.md).
//   node scripts/trace.mjs [trace id]   the id is shown in the browser console; also searches the last 10 minutes
//   npm start (in frontend/)            runs `ng serve` with this log in the same terminal
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const serve = args[0] === '--serve';
const id = serve ? '' : (args[0] ?? '');
const LINE = /^campusride-([a-z-]+)\s+\| \S+T([\d:.]+)\S* .*?(\[A?SYNC\] \[([^\]]*)\].*)$/;

let logs;
let stopping = false;
function follow() {
  logs = spawn('docker', ['compose', 'logs', '-f', '--no-color', '--since', id ? '10m' : '1s'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  createInterface({ input: logs.stdout }).on('line', (line) => {
    const m = LINE.exec(line);
    if (m && (!id || m[4] === id)) console.log(`${m[2]} ${m[1].padEnd(12)} ${m[3]}`);
  });
  logs.on('error', () => {}); // Docker missing: 'close' follows
  logs.on('close', () => {
    // Docker or the services may start after the frontend, or be restarted meanwhile.
    if (serve && !stopping) setTimeout(follow, 5000);
    else if (!stopping) console.error('Logs unavailable: is Docker running, and the stack up?');
  });
}
follow();

if (serve) {
  // The Angular CLI is run through node directly: works the same on Windows, without a shell.
  const ng = spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'serve', ...args.slice(1)], { stdio: 'inherit' });
  const stop = (signal) => ng.kill(signal);
  process.on('SIGINT', () => {}); // Ctrl+C already reaches ng; wait for it to finish
  process.on('SIGTERM', stop);
  ng.on('close', (code) => {
    stopping = true;
    logs.kill();
    process.exit(code ?? 0);
  });
}
