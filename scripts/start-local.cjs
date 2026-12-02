const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const children = [];

function run(args) {
  const result = spawnSync(pnpm, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`pnpm ${args.join(' ')} failed`);
}
function available(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
async function freePort(start) {
  for (let port = start; port < start + 100; port++) if (await available(port)) return port;
  throw new Error(`No available local port near ${start}`);
}
let closing = false;
function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  for (const child of children) child.kill();
  setTimeout(() => process.exit(code), 500).unref();
}
function launch(args, extra = {}) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit',
    windowsHide: true, env: { ...process.env, ...extra } });
  children.push(child);
  child.once('error', (error) => { console.error(error); shutdown(1); });
  child.once('exit', (code) => { if (!closing) shutdown(code ?? 1); });
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

(async () => {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22+ is required.');
  if (!fs.existsSync(path.join(root, 'node_modules/.pnpm'))) run(['install', '--frozen-lockfile']);
  if (!process.argv.includes('--no-check')) {
    run(['--filter', '@bgx/protocol', 'build']);
    run(['test']);
    run(['--filter', '@bgx/server', 'build']);
    run(['--filter', '@bgx/web', 'exec', 'tsc', '--noEmit', '-p', 'tsconfig.json']);
  }
  const serverPort = await freePort(8787);
  const webPort = await freePort(5173);
  const data = path.join(root, '.local-test');
  fs.mkdirSync(data, { recursive: true });
  launch([...(Number(process.versions.node.split('.')[0]) === 22 ? ['--experimental-sqlite'] : []),
    path.join(root, 'apps/server/dist/index.js')], {
    PORT: String(serverPort), HOST: '127.0.0.1', DB_PATH: path.join(data, 'bgx.db'),
    PUBLIC_BASE_PATH: '/bgx', COOKIE_SECURE: '0',
  });
  const webRequire = createRequire(path.join(root, 'apps/web/package.json'));
  const vite = path.join(path.dirname(webRequire.resolve('vite/package.json')), 'bin/vite.js');
  launch([vite, path.join(root, 'apps/web'), '--config', path.join(root, 'apps/web/vite.config.ts'),
    '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], {
    BGX_SERVER_URL: `http://127.0.0.1:${serverPort}`,
  });
  console.log(`\nLocal Seasons: http://127.0.0.1:${webPort}/bgx/\nLocal DB: ${data}\nCtrl+C stops both services.\n`);
})().catch((error) => { console.error(error.message); shutdown(1); process.exitCode = 1; });
