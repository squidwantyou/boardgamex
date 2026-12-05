const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'docs/reference/ui-rule-markers');
const target = path.join(root, '..', 'bgx_seasons/src/web/assets/seasons/markers');

async function build(name, circular) {
  const { data, info } = await sharp(path.join(source, name + '.png')).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  if (circular) {
    const seen = new Uint8Array(info.width * info.height), queue = [];
    const visit = (index) => {
      const offset = index * 4;
      if (seen[index] || Math.min(data[offset], data[offset + 1], data[offset + 2]) < 205) return;
      seen[index] = 1; queue.push(index); data[offset + 3] = 0;
    };
    for (let x = 0; x < info.width; x++) { visit(x); visit((info.height - 1) * info.width + x); }
    for (let y = 0; y < info.height; y++) { visit(y * info.width); visit(y * info.width + info.width - 1); }
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n], x = i % info.width, y = Math.floor(i / info.width);
      if (x) visit(i - 1);
      if (x + 1 < info.width) visit(i + 1);
      if (y) visit(i - info.width);
      if (y + 1 < info.height) visit(i + info.width);
    }
  }
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const offset = (y * info.width + x) * 4;
    if (circular) {
      const radius = Math.min(info.width, info.height) / 2 - 1;
      const distance = Math.hypot(x + .5 - info.width / 2, y + .5 - info.height / 2);
      data[offset + 3] = Math.min(data[offset + 3], Math.max(0, Math.min(255, (radius + .5 - distance) * 255)));
    } else {
      const [r, g, b] = data.subarray(offset, offset + 3);
      data[offset + 3] = b > r * 1.16 && b > g * 1.06 ? 255 : 0;
    }
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .trim().png().toFile(path.join(target, name + '.png'));
}
(async () => {
  fs.mkdirSync(target, { recursive: true });
  await build('first-player', true);
  await build('raven-copy', true);
  await build('deadbolt', false);
  fs.copyFileSync(path.join(root, 'docs/reference/陷阱.jpg'), path.join(target, 'user-trap.jpeg'));
})().catch((error) => { console.error(error); process.exitCode = 1; });
