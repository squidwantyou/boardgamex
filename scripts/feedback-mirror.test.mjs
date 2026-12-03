import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const git = process.platform === 'win32'
  ? spawnSync('where.exe', ['git'], { encoding: 'utf8' }).stdout?.trim().split(/\r?\n/)[0] : undefined;
const bash = process.env.BASH_PATH ?? (git
  ? path.resolve(path.dirname(git), '../bin/bash.exe') : '/bin/bash');

test('feedback shell scripts have valid Bash syntax', { skip: !fs.existsSync(bash) }, () => {
  for (const file of ['sync-feedback.sh', 'sync-seasons-mirror.sh']) {
    const result = spawnSync(bash, ['-n', path.join(scripts, file).replaceAll('\\', '/')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
});

test('mirror drift checks ignore host feedback and preserve the Seasons-owned documents',
  { skip: !fs.existsSync(bash) }, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seasons-mirror-test-'));
    t.after(() => {
      const actual = fs.realpathSync(root);
      assert.ok(actual.startsWith(fs.realpathSync(os.tmpdir()) + path.sep));
      fs.rmSync(actual, { recursive: true, force: true });
    });
    for (const directory of [
      'scripts', 'docs/games', 'docs/audit', 'docs/reference', 'apps/server/src/games/seasons', 'apps/web/src/games/seasons',
      'apps/web/src/assets/seasons', 'bgx_seasons/.git', 'bgx_seasons/apps', 'bgx_seasons/docs/games', 'bgx_seasons/scripts',
    ]) fs.mkdirSync(path.join(root, directory), { recursive: true });
    const script = path.join(root, 'scripts/sync-seasons-mirror.sh');
    fs.copyFileSync(path.join(scripts, 'sync-seasons-mirror.sh'), script);
    fs.copyFileSync(script, path.join(root, 'bgx_seasons/scripts/sync-seasons-mirror.sh'));
    for (const file of ['seasons-feedback.md', 'seasons-feedback-triage.md']) {
      fs.writeFileSync(path.join(root, 'docs/games', file), 'stale host copy');
      fs.writeFileSync(path.join(root, 'bgx_seasons/docs/games', file), 'canonical Seasons data');
    }
    const result = spawnSync(bash, [script.replaceAll('\\', '/'), '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout, /seasons-feedback/);
    for (const file of ['seasons-feedback.md', 'seasons-feedback-triage.md']) {
      assert.equal(fs.readFileSync(path.join(root, 'bgx_seasons/docs/games', file), 'utf8'), 'canonical Seasons data');
    }
  });
