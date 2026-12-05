import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const sharp = require('sharp');
const assets = path.join(root, '..', 'bgx_seasons/src/web/assets/seasons');
const workbook = JSON.parse(await fs.readFile(path.join(root, 'docs/audit/card-workbook-source.json'), 'utf8'));
const manifest = JSON.parse(await fs.readFile(path.join(root, 'docs/audit/card-image-manifest.json'), 'utf8'));
const mapping = new Map(manifest.map((card) => [card.id, card]));
if (workbook.cards.length !== 94 || mapping.size !== 94 || manifest.length !== 94) {
  throw new Error('Expected exactly 94 approved cards, including four Promo cards');
}
for (const folder of ['cards-approved', 'cards-approved-full']) {
  const files = await fs.readdir(path.join(assets, folder));
  if (files.length !== 94 || files.some((file) => !mapping.has(Number(file.replace(/\.webp$/, ''))))) {
    throw new Error(`Unexpected or missing approved card in ${folder}`);
  }
}
for (const card of workbook.cards) {
  const map = mapping.get(card.id);
  if (!map || map.name !== card.name || map.source !== `${card.id}${card.short}.png`) {
    throw new Error(`Workbook/image identity mismatch #${card.id}`);
  }
  const small = await sharp(path.join(assets, 'cards-approved', `${card.id}.webp`)).metadata();
  const full = await sharp(path.join(assets, 'cards-approved-full', `${card.id}.webp`)).metadata();
  if (small.width !== 448 || full.width !== 1200 || !small.height || !full.height
    || Math.abs(small.height / small.width - full.height / full.width) > 0.01) {
    throw new Error(`Invalid approved card dimensions #${card.id}`);
  }
  const tablePixels = await sharp(path.join(assets, 'cards-approved', `${card.id}.webp`))
    .resize(48, 68, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const detailPixels = await sharp(path.join(assets, 'cards-approved-full', `${card.id}.webp`))
    .resize(48, 68, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  let difference = 0;
  for (let pixel = 0; pixel < tablePixels.length; pixel++) {
    difference += Math.abs(tablePixels[pixel] - detailPixels[pixel]);
  }
  if (difference / tablePixels.length > 8) throw new Error(`Mismatched table/detail identity #${card.id}`);
}
for (const letter of ['w', 's', 'u', 'f']) for (let die = 1; die <= 5; die++) for (let face = 1; face <= 6; face++) {
  const meta = await sharp(path.join(assets, `dice/${letter}${die}r${face}.webp`)).metadata();
  if (!meta.width || !meta.height) throw new Error(`Invalid die ${letter}${die}r${face}`);
}
for (const file of ['cards/222.jpg', 'cards/back.webp']) {
  const meta = await sharp(path.join(assets, file)).metadata();
  if (!meta.width || !meta.height) throw new Error(`Missing required ${file}`);
}
for (let badge = 1; badge <= 4; badge++) {
  const meta = await sharp(path.join(assets, `markers/badge-${badge}.png`)).metadata();
  if (meta.width !== 39 || meta.height !== 55) throw new Error(`Invalid badge #${badge}`);
}
for (const year of [2, 3]) {
  const meta = await sharp(path.join(assets, `markers/year-${year}.png`)).metadata();
  if (meta.width !== 150 || meta.height !== 150) throw new Error(`Invalid year marker #${year}`);
}
for (const name of ['first-player', 'score-crystal', 'score-card', 'penalty-0', 'penalty-1', 'penalty-2', 'penalty-3']) {
  const meta = await sharp(path.join(assets, 'markers', `${name}.png`)).metadata();
  if (!meta.width || !meta.height) throw new Error(`Invalid marker ${name}`);
}
for (const name of ['user-deadbolt', 'user-raven-copy', 'user-trap']) {
  const meta = await sharp(path.join(assets, 'markers', `${name}.jpeg`)).metadata();
  if (!meta.width || !meta.height) throw new Error(`Invalid supplied marker ${name}`);
}
console.log('PASS: 94 workbook-matched table/detail faces, 120 dice faces, card back, Replica and active markers.');
