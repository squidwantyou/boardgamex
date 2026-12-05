import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const scriptRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function repoAt(directory) {
  const root = fs.realpathSync(directory);
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  if (fs.realpathSync(git('rev-parse', '--show-toplevel')) !== root) {
    throw new Error(`Not a repository root: ${root}`);
  }
  return { root, remote: git('remote', 'get-url', 'origin') };
}

export function feedbackTarget(gameId, root = scriptRoot, seasonsRepo = process.env.SEASONS_REPO) {
  if (!['seasons', 'bgx'].includes(gameId)) throw new Error(`Unsupported feedback game: ${gameId}`);
  const current = repoAt(root);
  const ownSeasons = /[/:]bgx_seasons(?:\.git)?$/.test(current.remote);
  const repo = gameId === 'seasons'
    ? repoAt(seasonsRepo || (ownSeasons ? root : path.resolve(root, '..', 'bgx_seasons')))
    : current;
  const expected = gameId === 'seasons' ? 'bgx_seasons' : 'boardgamex';
  if (!new RegExp(`[/:]${expected}(?:\\.git)?$`).test(repo.remote)) {
    throw new Error(`${gameId} feedback must belong to ${expected}, not ${repo.remote}`);
  }
  return {
    root: repo.root,
    file: path.join(repo.root, gameId === 'seasons'
      ? 'docs/games/seasons-feedback.md' : 'docs/bgx-feedback.md'),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(feedbackTarget(process.argv[2] ?? 'seasons').root);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
