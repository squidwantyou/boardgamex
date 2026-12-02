const fs = require('node:fs');
const path = require('node:path');
// Read-only OOXML parsing: this never modifies the approved workbook.
const JSZip = require('jszip');
const { xml2js } = require('xml-js');
const array = (value) => value == null ? [] : Array.isArray(value) ? value : [value];
const text = (node) => node ? String(node._text ?? '') + array(node.r).map((run) => text(run.t)).join('') : '';
const parse = (source) => xml2js(source, { compact: true });

async function main() {
  const root = path.resolve(__dirname, '..');
  const reference = path.join(root, 'docs/reference');
  const workbook = await JSZip.loadAsync(fs.readFileSync(path.join(reference, '卡牌基本数据与效果内容.xlsx')));
  const shared = array(parse(await workbook.file('xl/sharedStrings.xml').async('string')).sst.si)
    .map((item) => item.t ? text(item.t) : text(item));
  const sheet = parse(await workbook.file('xl/worksheets/sheet1.xml').async('string')).worksheet;
  const cards = [];
  for (const row of array(sheet.sheetData.row).slice(2)) {
    const cells = Object.fromEntries(array(row.c).map((cell) => [
      cell._attributes.r.replace(/\d/g, ''),
      cell._attributes.t === 's' ? shared[Number(cell.v?._text)]
        : cell._attributes.t === 'inlineStr' ? text(cell.is?.t) : cell.v?._text ?? '',
    ]));
    if (cells.A) cards.push({
      id: Number(cells.A), row: Number(row._attributes.r),
      name: cells.C, short: cells.D, type: cells.E, points: cells.F, costs: [], effects: [],
    });
    const card = cards.at(-1);
    if (!card) continue;
    if (['G', 'H', 'I', 'J', 'K'].some((column) => cells[column])) {
      card.costs.push(Object.fromEntries(['G', 'H', 'I', 'J', 'K'].map((column) => [column, cells[column] ?? ''])));
    }
    if (cells.M) card.effects.push({
      row: Number(row._attributes.r), trigger: cells.L, printed: cells.M, suggested: cells.N ?? '',
    });
  }
  const imageZip = await JSZip.loadAsync(fs.readFileSync(path.join(reference, 'cards.zip')));
  const images = Object.keys(imageZip.files).filter((name) => !imageZip.files[name].dir);
  const unmatchedImages = images.filter((name) => !cards.some((card) => path.basename(name, '.png') === `${card.id}${card.short}`));
  const missingImages = cards.filter((card) => !images.includes(`${card.id}${card.short}.png`));
  const output = {
    source: '卡牌基本数据与效果内容.xlsx',
    sheet: '卡牌基本数据与效果内容',
    cards,
    unmatchedImages,
    missingImages: missingImages.map((card) => card.id),
  };
  fs.mkdirSync(path.join(root, 'docs/audit'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/audit/card-workbook-source.json'), JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify({ cards: cards.length, images: images.length, unmatchedImages, missingImages: output.missingImages }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
