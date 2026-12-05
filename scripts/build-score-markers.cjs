const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const dest = path.join(root, '..', 'bgx_seasons/src/web/assets/seasons/markers');

function fillHoles(mask, width, height) {
  const exterior = new Uint8Array(mask.length);
  const queue = [];
  const visit = (i) => { if (!mask[i] && !exterior[i]) { exterior[i] = 1; queue.push(i); } };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n], x = i % width, y = Math.floor(i / width);
    if (x) visit(i - 1);
    if (x + 1 < width) visit(i + 1);
    if (y) visit(i - width);
    if (y + 1 < height) visit(i + width);
  }
  return mask.map((value, i) => value || !exterior[i] ? 255 : 0);
}

function largestComponent(mask, width, height) {
  const visited = new Uint8Array(mask.length);
  let largest = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue;
    const component = [start];
    visited[start] = 1;
    for (let n = 0; n < component.length; n++) {
      const i = component[n], x = i % width, y = Math.floor(i / width);
      for (const j of [x ? i - 1 : -1, x + 1 < width ? i + 1 : -1,
        y ? i - width : -1, y + 1 < height ? i + width : -1]) {
        if (j >= 0 && mask[j] && !visited[j]) { visited[j] = 1; component.push(j); }
      }
    }
    if (component.length > largest.length) largest = component;
  }
  const result = new Uint8Array(mask.length);
  for (const i of largest) result[i] = 255;
  return result;
}
function sealGaps(mask, width, height) {
  const dilated = new Uint8Array(mask.length);
  const closed = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < width && yy >= 0 && yy < height && mask[yy * width + xx])
        dilated[y * width + x] = 255;
    }
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let solid = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < width && yy >= 0 && yy < height && !dilated[yy * width + xx])
        solid = false;
    }
    closed[y * width + x] = solid ? 255 : 0;
  }
  return closed;
}
async function silhouette(file, crop, name, predicate) {
  const { data, info } = await sharp(file).extract(crop).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(info.width * info.height);
  for (let i = 0; i < mask.length; i++) {
    const p = i * info.channels;
    mask[i] = predicate(data[p], data[p + 1], data[p + 2]) ? 255 : 0;
  }
  if (name === 'score-crystal') {
    // Only the rounded lower body is filled; preserve the pointed outer silhouette.
    for (let y = 25; y < info.height; y++) {
      const row = mask.subarray(y * info.width, (y + 1) * info.width);
      const left = row.indexOf(255), right = row.lastIndexOf(255);
      if (left >= 0) for (let x = left; x <= right; x++) row[x] = 255;
    }
  }
  const filled = largestComponent(fillHoles(name === 'score-crystal' ? sealGaps(mask, info.width, info.height) : mask,
    info.width, info.height), info.width, info.height);
  const rgba = Buffer.alloc(mask.length * 4);
  for (let i = 0; i < mask.length; i++) rgba[i * 4 + 3] = filled[i];
  await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .trim().resize(128, 128, { fit: 'contain', background: '#00000000', kernel: 'lanczos3' })
    .png().toFile(path.join(dest, name + '.png'));
}

(async () => {
  fs.mkdirSync(dest, { recursive: true });
  const temp = path.join(root, 'docs/reference/ui-score-references');
  await silhouette(path.join(temp, 'codex-clipboard-5357959c-469e-41a7-9445-52f92eeb6f40.png'),
    { left: 6, top: 3, width: 50, height: 54 }, 'score-crystal',
    (r, g, b) => Math.max(r, g, b) < 82);
  await silhouette(path.join(temp, 'codex-clipboard-e02f6669-d9c8-4d66-8a20-3ff9f7851f51.png'),
    { left: 5, top: 3, width: 91, height: 87 }, 'score-card',
    (r, g, b) => r > 105 && g > 50 && b < 125 && r > b * 1.4);
  const sheet = path.join(temp, 'codex-clipboard-3dca8a13-4e20-49ea-b4d8-9f539e3c8361.png');
  const crops = [[23, 6, 53, 54], [78, 1, 54, 57], [132, 0, 55, 58], [188, 5, 55, 55]];
  for (let i = 0; i < crops.length; i++) {
    const [left, top, width, height] = crops[i];
    const { data } = await sharp(sheet).extract({ left, top, width, height }).ensureAlpha()
      .raw().toBuffer({ resolveWithObject: true });
    const mask = new Uint8Array(width * height);
    for (let n = 0; n < mask.length; n++) {
      const p = n * 4;
      mask[n] = data[p] < data[p + 1] * .8 && data[p + 1] > 95 && data[p + 2] > 50 ? 255 : 0;
    }
    const filled = fillHoles(largestComponent(mask, width, height), width, height);
    for (let n = 0; n < mask.length; n++) data[n * 4 + 3] = filled[n];
    await sharp(data, { raw: { width, height, channels: 4 } }).trim()
      .resize(100, 100, { fit: 'contain', background: '#00000000', kernel: 'lanczos3' })
      .png().toFile(path.join(dest, `penalty-${i}.png`));
  }
  console.log('Created two clean black score silhouettes and four original penalty tokens.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
