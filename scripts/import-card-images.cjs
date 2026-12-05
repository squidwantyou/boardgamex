const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const JSZip = require('jszip');
const sharp = require('sharp');

async function main() {
  const audit = JSON.parse(fs.readFileSync(path.join(root, 'docs/audit/card-workbook-source.json'), 'utf8'));
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(root, 'docs/reference/cards.zip')));
  const target = path.join(root, '..', 'bgx_seasons/src/web/assets/seasons/cards-approved');
  const fullTarget = path.join(root, '..', 'bgx_seasons/src/web/assets/seasons/cards-approved-full');
  fs.mkdirSync(target, { recursive: true });
  fs.mkdirSync(fullTarget, { recursive: true });
  const manifest = [];
  for (const card of audit.cards) {
    const filename = `${card.id}${card.short}.png`;
    const entry = zip.file(filename);
    if (!entry) throw new Error(`Missing card image: ${filename}`);
    const input = await entry.async('nodebuffer');
    const info = await sharp(input).metadata();
    await sharp(input).resize({ width: 448, withoutEnlargement: true })
      .webp({ quality: 92, effort: 4 }).toFile(path.join(target, `${card.id}.webp`));
    await sharp(input).resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: 95, effort: 4 }).toFile(path.join(fullTarget, `${card.id}.webp`));
    manifest.push({ id: card.id, name: card.name, source: filename, width: info.width, height: info.height });
  }
  fs.writeFileSync(path.join(root, 'docs/audit/card-image-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${manifest.length} matched card images; 95/96 remain unused in cards.zip.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
