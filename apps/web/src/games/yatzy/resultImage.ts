import {
  YATZY_SEASON_INFO,
  YATZY_VARIANT_LABELS,
  yatzyLowerFor,
  yatzyUpperFor,
  type YatzyCategory,
  type YatzyGameView,
  type YatzyPlayerView,
  type YatzySeason,
} from '@bgx/protocol/games/yatzy';
import type { StartedMatchView } from '../types';
import { yatzyLabelsFor } from './labels';

/**
 * 把已结束的 Yatzy 玩家计分表画成一张 1080×1350 的 PNG。
 *
 * 全部在浏览器里完成：不请求接口、不上传分数，也不依赖服务端截图。
 * 画面用固定的纸色/墨色，不跟随站点主题，保证分享出去时读起来一致。
 */

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 80;
const INK = '#25211b';
const MUTED = '#7b7265';
const ACCENT = '#9c312b';
const PAPER = '#f3eee3';
const PANEL = '#faf6ec';
const LINE = '#d7cdbb';
const SOFT_LINE = '#e5dccb';

const SERIF = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
const SANS = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function setFont(
  ctx: CanvasRenderingContext2D,
  size: number,
  weight: number,
  family: 'serif' | 'sans',
) {
  ctx.font = `${weight} ${size}px ${family === 'serif' ? SERIF : SANS}`;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  size: number,
  family: 'serif' | 'sans',
) {
  let current = size;
  do {
    setFont(ctx, current, 700, family);
    if (ctx.measureText(text).width <= maxWidth) break;
    current -= 2;
  } while (current > 24);
  ctx.fillText(text, 0, 0);
}

function formatDate(timestamp: number): string {
  return new Date(timestamp)
    .toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
    .replaceAll('/', '.');
}

type SeasonFaceImages = Map<string, HTMLImageElement>;

function seasonFaceKey(dieIndex: number, roll: number): string {
  return `${dieIndex}:${roll}`;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function loadSeasonFaceImages(season: YatzySeason): Promise<SeasonFaceImages> {
  const { letter } = YATZY_SEASON_INFO[season];
  const images: SeasonFaceImages = new Map();
  await Promise.all(
    Array.from({ length: 5 }, (_, dieIndex) =>
      Array.from({ length: 6 }, async (_, faceIndex) => {
        const roll = faceIndex + 1;
        const image = await loadImage(
          `${import.meta.env.BASE_URL}yatzy-seasons/dice/${letter}${dieIndex + 1}r${roll}.webp`,
        );
        if (image) images.set(seasonFaceKey(dieIndex, roll), image);
      }),
    ).flat(),
  );
  return images;
}

function drawDie(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  value: number,
  season?: YatzySeason,
  image?: HTMLImageElement | null,
) {
  if (season) {
    ctx.save();
    roundedRect(ctx, x, y, size, size, size * 0.16);
    ctx.clip();
    if (image) {
      ctx.drawImage(image, x, y, size, size);
    } else {
      ctx.fillStyle = PANEL;
      ctx.fillRect(x, y, size, size);
      setFont(ctx, Math.max(9, size * 0.36), 700, 'sans');
      ctx.fillStyle = MUTED;
      ctx.textAlign = 'center';
      ctx.fillText('?', x + size / 2, y + size * 0.63);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    roundedRect(ctx, x, y, size, size, size * 0.16);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = Math.max(0.9, size * 0.02);
    ctx.stroke();
    return;
  }
  roundedRect(ctx, x, y, size, size, size * 0.16);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = Math.max(0.9, size * 0.02);
  ctx.stroke();
  const pad = size * 0.23;
  const step = (size - pad * 2) / 2;
  const pip = Math.max(1.2, size * 0.075);
  ctx.fillStyle = INK;
  for (const [col, row] of PIPS[value] ?? []) {
    ctx.beginPath();
    ctx.arc(x + pad + col * step, y + pad + row * step, pip, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawScoreRow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  category: YatzyCategory,
  score: number | null,
  dice: number[] | null,
  labels: Record<YatzyCategory, string>,
  rowHeight: number,
  season?: YatzySeason,
  images?: SeasonFaceImages,
) {
  const baseline = y + rowHeight * 0.6;
  setFont(ctx, 21, 500, 'serif');
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.fillText(labels[category], x + 4, baseline);

  // 每格保留当时掷出的五颗骰子；旧对局没有记录时用一条短横线降级。
  const mini = rowHeight < 56 ? 24 : 30;
  const gap = 3;
  // 四季元素标签带“元素 ×2/×3”，比经典标签宽，骰面起点右移避免压字。
  const diceX = season ? x + 128 : x + 96;
  if (score !== null) {
    if (dice) {
      const diceTop = y + (rowHeight - 4 - mini) / 2;
      for (let index = 0; index < dice.length; index += 1) {
        drawDie(
          ctx,
          diceX + index * (mini + gap),
          diceTop,
          mini,
          dice[index],
          season,
          season && images ? images.get(seasonFaceKey(index, dice[index])) : undefined,
        );
      }
    } else {
      setFont(ctx, 13, 500, 'sans');
      ctx.fillStyle = MUTED;
      ctx.textAlign = 'left';
      ctx.fillText('—', diceX + 6, baseline);
    }
  }

  setFont(ctx, 23, 700, 'sans');
  ctx.fillStyle = score === 0 ? MUTED : INK;
  ctx.textAlign = 'right';
  ctx.fillText(score === null ? '—' : String(score), x + width - 8, baseline);

  ctx.strokeStyle = SOFT_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + rowHeight - 2);
  ctx.lineTo(x + width - 2, y + rowHeight - 2);
  ctx.stroke();
}

function drawSection(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  categories: readonly YatzyCategory[],
  player: YatzyPlayerView,
  labels: Record<YatzyCategory, string>,
  x: number,
  top: number,
  width: number,
  season?: YatzySeason,
  images?: SeasonFaceImages,
): number {
  // 北美的下区有 13 格，压缩行高让整张表与汇总区不重叠。
  const rowHeight = categories.length > 10 ? 44 : 60;
  setFont(ctx, 17, 700, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  ctx.fillText(title, x, top);

  setFont(ctx, 13, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.fillText(subtitle, x + width, top);

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, top + 12);
  ctx.lineTo(x + width, top + 12);
  ctx.stroke();

  let y = top + 24;
  for (const category of categories) {
    drawScoreRow(
      ctx,
      x,
      y,
      width,
      category,
      player.scores[category],
      player.diceByCategory[category],
      labels,
      rowHeight,
      season,
      images,
    );
    y += rowHeight;
  }
  return y;
}

function render(
  view: StartedMatchView<YatzyGameView>,
  player: YatzyPlayerView,
  seasonImages?: SeasonFaceImages,
): HTMLCanvasElement {
  const game = view.game;
  const variant = game.variant;
  const season = game.season ?? undefined;
  const labels = yatzyLabelsFor(variant, game.season);
  const upper = yatzyUpperFor(variant, game.season);
  const lower = yatzyLowerFor(variant, game.season);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas');

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 外框：像一张装裱好的记分纸。
  roundedRect(ctx, 30, 30, WIDTH - 60, HEIGHT - 60, 14);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  setFont(ctx, 16, 700, 'sans');
  ctx.fillStyle = ACCENT;
  ctx.fillText('骰戏', MARGIN, 107);
  setFont(ctx, 13, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.fillText(
    `${YATZY_VARIANT_LABELS[variant]}${game.season ? ` · ${YATZY_SEASON_INFO[game.season].label}` : ''} · ${game.maxRounds} 回合${game.exDie ? ' · EX 骰' : ''}`,
    MARGIN + 54,
    107,
  );

  const playerName = view.players.find((entry) => entry.seat === player.seat)?.name ?? '玩家';
  const rank = 1 + game.players.filter((entry) => entry.total > player.total).length;
  const tied = game.players.some((entry) => entry.seat !== player.seat && entry.total === player.total);
  const playerCount = game.players.length;
  setFont(ctx, 44, 700, 'serif');
  ctx.fillStyle = INK;
  ctx.save();
  ctx.translate(MARGIN, 184);
  fitText(ctx, playerName, 610, 44, 'serif');
  ctx.restore();

  const endedAt = view.endedAt ?? Date.now();
  setFont(ctx, 14, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.fillText(
    `${formatDate(endedAt)} · 房间 #${view.matchId} · ${
      playerCount > 1 ? `${tied ? '并列' : ''}第 ${rank} 名 / ${playerCount} 人` : '单人挑战'
    }`,
    MARGIN,
    222,
  );

  // 右上角总分。
  setFont(ctx, 13, 700, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.fillText('总分', WIDTH - MARGIN, 107);
  setFont(ctx, 108, 700, 'serif');
  ctx.fillStyle = INK;
  ctx.fillText(String(player.total), WIDTH - MARGIN, 200);

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, 238);
  ctx.lineTo(WIDTH - MARGIN, 238);
  ctx.stroke();

  setFont(ctx, 12, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  ctx.fillText('每格左侧是填入时的五颗骰子', MARGIN, 262);

  // EX 骰：把供应区的点数也留在战绩图上，方便回看整局。
  if (game.exDie && player.supplyDie !== null) {
    setFont(ctx, 12, 500, 'sans');
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'right';
    ctx.fillText('EX 供应骰', WIDTH - MARGIN - 40, 262);
    drawDie(ctx, WIDTH - MARGIN - 32, 242, 32, player.supplyDie);
  }

  const leftX = MARGIN;
  const rightX = 560;
  const columnWidth = 440;
  const leftEnd = drawSection(
    ctx,
    '上区',
    `${upper.length} 格 + 奖励`,
    upper,
    player,
    labels,
    leftX,
    305,
    columnWidth,
    season,
    seasonImages,
  );
  const rightEnd = drawSection(
    ctx,
    '下区',
    `${lower.length} 种组合`,
    lower,
    player,
    labels,
    rightX,
    305,
    columnWidth,
    season,
    seasonImages,
  );

  // 上区小计与奖励。
  const bonusTop = leftEnd + 24;
  roundedRect(ctx, leftX, bonusTop, columnWidth, 92, 8);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.stroke();

  setFont(ctx, 14, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  ctx.fillText('上区小计', leftX + 16, bonusTop + 30);
  setFont(ctx, 24, 700, 'sans');
  ctx.fillStyle = INK;
  ctx.fillText(`${player.upperSubtotal} / ${player.upperBonusTarget}`, leftX + 16, bonusTop + 64);

  setFont(ctx, 14, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.fillText('上区奖励', leftX + columnWidth - 16, bonusTop + 30);
  setFont(ctx, 24, 700, 'sans');
  ctx.fillStyle = player.upperBonus > 0 ? ACCENT : MUTED;
  ctx.fillText(
    player.upperBonus > 0 ? `+${player.upperBonus}` : '未达成',
    leftX + columnWidth - 16,
    bonusTop + 64,
  );

  const summaryLineY = Math.max(bonusTop + 12 + 92 + 36, rightEnd + 30, 930);
  const summaryY = summaryLineY + 42;

  ctx.strokeStyle = LINE;
  ctx.beginPath();
  ctx.moveTo(MARGIN, summaryLineY);
  ctx.lineTo(WIDTH - MARGIN, summaryLineY);
  ctx.stroke();

  const parts = [
    { label: '上区', value: String(player.upperSubtotal) },
    { label: '上区奖励', value: `+${player.upperBonus}` },
    ...(variant === 'american'
      ? [{ label: '五同奖励', value: `+${player.yahtzeeBonus}` }]
      : []),
    { label: '下区', value: String(player.lowerTotal) },
    { label: '总分', value: String(player.total), accent: true },
  ];
  const partWidth = (WIDTH - MARGIN * 2) / parts.length;
  parts.forEach((part, index) => {
    const x = MARGIN + index * partWidth;
    setFont(ctx, 15, 500, 'sans');
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'left';
    ctx.fillText(part.label, x, summaryY);
    setFont(ctx, 24, 700, 'sans');
    ctx.fillStyle = part.accent ? ACCENT : INK;
    ctx.fillText(part.value, x, summaryY + 36);
  });

  setFont(ctx, 24, 500, 'serif');
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.fillText(`${game.maxRounds} 回合，落定。`, MARGIN, 1110);

  setFont(ctx, 13, 500, 'sans');
  ctx.fillStyle = MUTED;
  ctx.fillText('BGX · 在线桌游', MARGIN, 1246);
  ctx.textAlign = 'right';
  ctx.fillText('thinktwice.top/bgx', WIDTH - MARGIN, 1246);

  return canvas;
}

function download(canvas: HTMLCanvasElement, filename: string) {
  return new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('生成图片失败'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve();
    }, 'image/png');
  });
}

export async function saveResultImage(
  view: StartedMatchView<YatzyGameView>,
  player: YatzyPlayerView,
): Promise<void> {
  if (!view.game.finished) throw new Error('对局还没结束');
  const seasonImages = view.game.season
    ? await loadSeasonFaceImages(view.game.season)
    : undefined;
  const canvas = render(view, player, seasonImages);
  const date = formatDate(view.endedAt ?? Date.now()).replaceAll('.', '');
  const prefix = view.game.players.length > 1 ? `p${player.seat + 1}-` : '';
  await download(canvas, `bgx-yatzy-${prefix}${player.total}-${date}.png`);
}
