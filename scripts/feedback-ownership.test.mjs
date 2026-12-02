import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { feedbackTarget, scriptRoot } from './feedback-paths.mjs';

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seasons-feedback-test-'));
  t.after(() => {
    const actual = fs.realpathSync(directory);
    assert.ok(actual.startsWith(fs.realpathSync(os.tmpdir()) + path.sep));
    fs.rmSync(actual, { recursive: true, force: true });
  });
  function repo(name, remote) {
    const root = path.join(directory, name);
    fs.mkdirSync(root);
    execFileSync('git', ['init', '-q', '-b', 'main', root]);
    execFileSync('git', ['-C', root, 'remote', 'add', 'origin', `https://github.com/squidwantyou/${remote}.git`]);
    return root;
  }
  const host = repo('host', 'boardgamex');
  const seasons = repo('seasons', 'bgx_seasons');
  fs.mkdirSync(path.join(host, 'scripts'));
  for (const file of ['feedback-paths.mjs', 'export-seasons-feedback.mjs']) {
    fs.copyFileSync(path.join(scriptRoot, 'scripts', file), path.join(host, 'scripts', file));
  }
  const dbPath = path.join(directory, 'feedback.db');
  const db = new DatabaseSync(dbPath);
  db.exec(`CREATE TABLE feedback (
    id INTEGER PRIMARY KEY, game_id TEXT, category TEXT, message TEXT,
    contact TEXT, match_id TEXT, created_at INTEGER
  )`);
  const insert = db.prepare('INSERT INTO feedback VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run(1, 'seasons', 'bug', 'untrusted ``` text <script>stay text</script>', '', '', 1796184000000);
  insert.run(2, 'bgx', 'idea', 'host only', '', '', 1796184000000);
  db.close();
  const execute = (...args) => spawnSync(process.execPath, [
    ...process.execArgv,
    path.join(host, 'scripts/export-seasons-feedback.mjs'), ...args, dbPath,
  ], { cwd: host, env: { ...process.env, SEASONS_REPO: seasons }, encoding: 'utf8' });
  return { directory, host, seasons, dbPath, execute };
}

test('feedback routing validates the repository, rather than guessing from cwd', (t) => {
  const { host, seasons } = fixture(t);
  assert.equal(feedbackTarget('seasons', host, seasons).root, fs.realpathSync(seasons));
  assert.equal(feedbackTarget('bgx', host).root, fs.realpathSync(host));
  assert.throws(() => feedbackTarget('seasons', host, host), /must belong/);
  assert.throws(() => feedbackTarget('bgx', seasons), /must belong/);
  assert.throws(() => feedbackTarget('unknown', host), /Unsupported/);
  assert.throws(() => feedbackTarget('seasons', host, path.join(host, 'missing')));
});

test('host export writes Seasons only in the Seasons repo and is idempotent', (t) => {
  const { host, seasons, execute } = fixture(t);
  const first = execute('--game=seasons');
  assert.equal(first.status, 0, first.stderr);
  const file = path.join(seasons, 'docs/games/seasons-feedback.md');
  const content = fs.readFileSync(file, 'utf8');
  assert.match(content, /条数：1/);
  assert.match(content, /untrusted ˋˋˋ text <script>stay text<\/script>/);
  assert.doesNotMatch(content, /host only/);
  assert.equal(fs.existsSync(path.join(host, 'docs/games/seasons-feedback.md')), false);
  const mtime = fs.statSync(file).mtimeMs;
  const second = execute('--game=seasons');
  assert.equal(second.status, 0, second.stderr);
  assert.equal(fs.statSync(file).mtimeMs, mtime);
  assert.equal(fs.readFileSync(file, 'utf8'), content);
  const hostExport = execute('--game=bgx');
  assert.equal(hostExport.status, 0, hostExport.stderr);
  assert.match(fs.readFileSync(path.join(host, 'docs/bgx-feedback.md'), 'utf8'), /host only/);
});

test('explicit output cannot recreate the deleted host Seasons feedback copy', (t) => {
  const { host, seasons, dbPath } = fixture(t);
  const rejected = spawnSync(process.execPath, [
    ...process.execArgv,
    path.join(host, 'scripts/export-seasons-feedback.mjs'), '--game=seasons', dbPath,
    path.join(host, 'docs/games/seasons-feedback.md'),
  ], { cwd: host, env: { ...process.env, SEASONS_REPO: seasons }, encoding: 'utf8' });
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /one canonical destination/);
  assert.equal(fs.existsSync(path.join(host, 'docs/games/seasons-feedback.md')), false);
});
