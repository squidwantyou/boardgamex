const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const local = createRequire(path.join(root, 'apps/server/package.json'));
const ts = local('typescript');
const audit = JSON.parse(fs.readFileSync(path.join(root, 'docs/audit/card-workbook-source.json'), 'utf8'));
const rows = audit.cards;
const names = new Map();
const fields = { G: 'water', H: 'earth', I: 'fire', J: 'air', K: 'crystal' };
for (const card of rows) {
  card.desc = card.effects.map((effect) => {
    let content = effect.suggested || effect.printed;
    if (card.id === 94 && effect.suggested) content = content.replace(/^1、效果类型改为“持续”。\s*2、/, '');
    return `${card.id === 94 ? '持续' : effect.trigger}：${content}`;
  }).join('\n');
  card.resolvedCosts = [2, 3, 4].map((count) => Object.fromEntries(Object.entries(fields).map(([column, key]) => {
    const scaled = card.costs.map((cost) => cost[column]).find((value) => value.includes(`（${count}人局）`));
    const code = scaled ?? card.costs[0]?.[column] ?? '';
    return [key, /^\d+$/.test(code) ? Number(code) : /^\d+（/.test(code) ? Number(code.match(/^\d+/)[0]) : 0];
  })));
}

function update(file) {
  let source = fs.readFileSync(file, 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const edits = [];
  const walk = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const props = Object.fromEntries(node.properties.filter(ts.isPropertyAssignment)
        .map((property) => [ts.isStringLiteralLike(property.name) || ts.isIdentifier(property.name)
          ? property.name.text : property.name.getText(tree), property]));
      const id = Number(props.id?.initializer.getText(tree));
      const card = rows.find((row) => row.id === id);
      if (card && props.nameZh) {
        const oldName = JSON.parse(props.nameZh.initializer.getText(tree));
        names.set(oldName, card.name);
        const values = {
          nameZh: card.name, desc: card.desc,
          ...(card.points !== '-' ? { points: Number(card.points) } : {}),
          cost: card.resolvedCosts[0],
          ...(card.id !== 73 ? { type: card.type === '神仆' ? 'familiar' : 'magic_item' } : {}),
        };
        for (const [key, value] of Object.entries(values)) if (props[key]) {
          const node = props[key].initializer;
          edits.push([node.getStart(tree), node.end, JSON.stringify(value)]);
        }
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(tree);
  for (const [start, end, value] of edits.sort((a, b) => b[0] - a[0])) source = source.slice(0, start) + value + source.slice(end);
  fs.writeFileSync(file, source);
}
for (const file of ['seasons-cards.ts', 'seasons-cards-ext.ts']) {
  update(path.join(root, 'packages/protocol/src/games', file));
}
const copyPath = path.join(root, 'apps/web/src/games/seasons/card-copy.ts');
const oldCopy = fs.readFileSync(copyPath, 'utf8');
for (const match of oldCopy.matchAll(/(\d+): \{ nameZh: ("(?:\\.|[^"])*")/g)) {
  const card = rows.find((row) => row.id === Number(match[1]));
  if (card) names.set(JSON.parse(match[2]), card.name);
}
fs.writeFileSync(copyPath, `import { CARD_BY_ID } from '@bgx/protocol/games/seasons-cards-all';\n\nexport interface SeasonsCardCopy { nameZh: string; nameEn: string; desc: string; }\n\nexport const CARD_COPY: Readonly<Record<number, SeasonsCardCopy>> = Object.fromEntries(\n  [...CARD_BY_ID].map(([id, card]) => [id, { nameZh: card.nameZh, nameEn: card.nameEn, desc: card.desc }]),\n);\n`);

// Replace historical aliases only in user-facing string literals, never identifiers.
const replacements = [...names].filter(([before, after]) => before !== after).sort((a, b) => b[0].length - a[0].length);
const vocabulary = [...new Set([...names.keys(), ...rows.map((card) => card.name)])]
  .sort((a, b) => b.length - a.length);
const canonical = new Map([...names, ...rows.map((card) => [card.name, card.name])]);
const aliasPattern = new RegExp(vocabulary.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
const visit = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(file);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/seasons-cards(-ext)?\.ts$/.test(entry.name)) {
      let source = fs.readFileSync(file, 'utf8');
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const edits = [];
      const walk = (node) => {
        if (ts.isStringLiteralLike(node) || node.kind === ts.SyntaxKind.TemplateHead ||
          node.kind === ts.SyntaxKind.TemplateMiddle || node.kind === ts.SyntaxKind.TemplateTail) {
          const original = source.slice(node.getStart(tree), node.end);
          let updated = original;
          updated = updated.replace(aliasPattern, (name) => canonical.get(name) ?? name);
          if (updated !== original) edits.push([node.getStart(tree), node.end, updated]);
        }
        ts.forEachChild(node, walk);
      };
      walk(tree);
      for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) source = source.slice(0, start) + text + source.slice(end);
      if (edits.length) fs.writeFileSync(file, source);
    }
  }
};
for (const dir of ['apps/server/src/games/seasons', 'apps/web/src/games/seasons']) visit(path.join(root, dir));
fs.writeFileSync(path.join(root, 'packages/protocol/src/games/seasons-workbook.ts'),
  `// Generated from the approved workbook; suggested effects override printed text.\nexport const WORKBOOK_CARDS = ${JSON.stringify(rows.map(({ id, row, name, short, type, points, desc, resolvedCosts }) =>
    ({ id, row, name, short, type, points: points === '-' ? null : Number(points), desc, costs: resolvedCosts })), null, 2)} as const;\n`);
console.log(`Synchronized ${rows.length} workbook records; ${replacements.length} historical aliases.`);
