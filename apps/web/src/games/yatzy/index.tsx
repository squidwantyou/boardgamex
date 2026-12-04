import { useEffect, useState } from 'react';
import {
  YATZY_LOWER,
  YATZY_UPPER,
  yatzyCatalog,
  type YatzyAction,
  type YatzyCategory,
  type YatzyGameView,
} from '@bgx/protocol/games/yatzy';
import type { GamePanelProps, GameUiPlugin } from '../types';
import { YATZY_LABELS as LABELS, YATZY_SHORT_LABELS as SHORT_LABELS } from './labels';
import { saveResultImage } from './resultImage';
import './styles.css';

/** 3×3 点位；数字是骰面，数组是该骰面亮起的格位。 */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({
  value,
  held,
  disabled,
  onToggle,
}: {
  value: number;
  held: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`yz-die${held ? ' is-held' : ''}`}
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={held}
      aria-label={`${value} 点${held ? '，已保留' : '，点按保留'}`}
    >
      <span className="yz-die-face" aria-hidden>
        {Array.from({ length: 9 }, (_, index) => (
          <i key={index} className={`yz-pip${PIPS[value]?.includes(index) ? ' is-on' : ''}`} />
        ))}
      </span>
      <span className="yz-die-caption">{held ? '保留' : '点按保留'}</span>
    </button>
  );
}

function ScoreRows({
  categories,
  game,
  locked,
  pending,
  onPick,
}: {
  categories: readonly YatzyCategory[];
  game: YatzyGameView;
  locked: boolean;
  pending: YatzyCategory | null;
  onPick: (category: YatzyCategory) => void;
}) {
  return (
    <div className="yz-rows">
      {categories.map((category) => {
        const score = game.scores[category];
        const used = score !== null;
        const potential = game.potential[category];
        return (
          <button
            key={category}
            type="button"
            className={`yz-row${used ? ' is-used' : ''}${pending === category ? ' is-pending' : ''}`}
            onClick={() => onPick(category)}
            disabled={used || locked || game.finished}
            aria-label={`${LABELS[category]}${used ? `，已得 ${score} 分` : `，当前可填 ${potential ?? 0} 分`}`}
          >
            <span className="yz-row-label">{LABELS[category]}</span>
            <span className="yz-row-score">
              {used ? score : <span className="yz-row-potential">{potential ?? 0}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Panel({ view, mySeat, disabled, onAction }: GamePanelProps<YatzyGameView>) {
  const game = view.game;
  const [pending, setPending] = useState<YatzyCategory | null>(null);
  const [savingImage, setSavingImage] = useState(false);
  const [imageState, setImageState] = useState<'idle' | 'done' | 'error'>('idle');
  const locked = disabled || mySeat !== 0 || view.status !== 'active';

  useEffect(() => {
    if (pending && game.scores[pending] !== null) setPending(null);
  }, [game.scores, pending]);

  function send(action: YatzyAction) {
    if (locked) return;
    onAction(action);
  }

  function roll() {
    if (locked || game.finished || game.rollsLeft <= 0 || game.held.every(Boolean)) return;
    setPending(null);
    send({ type: 'roll' });
  }

  function toggleHold(index: number) {
    if (locked || game.finished || game.rollsLeft <= 0) return;
    send({ type: 'hold', index, held: !game.held[index] });
  }

  function score(category: YatzyCategory) {
    if (locked || game.finished || game.scores[category] !== null) return;
    setPending(null);
    send({ type: 'score', category });
  }

  async function saveImage() {
    if (savingImage) return;
    setSavingImage(true);
    setImageState('idle');
    try {
      await saveResultImage(view);
      setImageState('done');
    } catch {
      setImageState('error');
    } finally {
      setSavingImage(false);
    }
  }

  const pendingPoints = pending === null ? 0 : (game.potential[pending] ?? 0);
  const allHeld = game.held.every(Boolean);

  return (
    <div className="yz">
      <div className="yz-top">
        <div className="yz-total">
          <span className="yz-total-label">总分</span>
          <strong>{game.total}</strong>
        </div>
        <div className="yz-round">
          <span>
            第 <b>{game.round}</b> / 15 回合
          </span>
          <span className={game.rollsLeft > 0 ? '' : 'is-muted'}>
            {game.finished ? '十五回合已结束' : `还可掷 ${game.rollsLeft} 次`}
          </span>
        </div>
      </div>

      <div className="yz-dice-row" aria-label="五颗骰子">
        {game.dice.map((value, index) => (
          <Die
            key={index}
            value={value}
            held={game.held[index]}
            disabled={locked || game.finished || game.rollsLeft <= 0}
            onToggle={() => toggleHold(index)}
          />
        ))}
      </div>

      <div className="yz-controls">
        <button
          type="button"
          className="btn btn-primary yz-roll"
          onClick={roll}
          disabled={locked || game.finished || game.rollsLeft <= 0 || allHeld}
          title={allHeld ? '五颗骰子都保留了，先放回至少一颗' : undefined}
        >
          掷骰
          <span className="yz-roll-count">
            {game.finished ? '已结束' : `剩 ${game.rollsLeft} 次`}
          </span>
        </button>
        <span className="yz-hint">
          {game.finished
            ? '这一局已经结算'
            : game.rollsLeft <= 0
              ? '没有重掷机会了，选一个格子填入'
              : allHeld
                ? '五颗都保留了；放回一颗才能重掷'
                : '点骰子保留，再掷其余的点数'}
        </span>
      </div>

      <div className={`yz-confirm${pending ? ' is-ready' : ''}`}>
        {game.finished ? (
          <span>
            {mySeat === 0
              ? '十五回合结束。这局已经计入你的单人挑战记录。'
              : '十五回合结束。这局已计入房主的单人挑战记录。'}
          </span>
        ) : pending ? (
          <>
            <span>
              已选 <b>{SHORT_LABELS[pending]}</b>，填入可得 <b>{pendingPoints}</b> 分
            </span>
            <span className="yz-confirm-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => score(pending)}>
                确认填入
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPending(null)}>
                取消
              </button>
            </span>
          </>
        ) : (
          <span>点计分表里一个空白的格子，再确认填入。</span>
        )}
      </div>

      <div className="yz-scorecard">
        <section className="yz-section" aria-label="上区">
          <div className="yz-section-head">
            <h2>上区</h2>
            <span>凑满 {game.upperBonusTarget} 分奖 50</span>
          </div>
          <ScoreRows
            categories={YATZY_UPPER}
            game={game}
            locked={locked}
            pending={pending}
            onPick={setPending}
          />
          <div className="yz-bonus">
            <span>
              小计 <b>{game.upperSubtotal}</b> / {game.upperBonusTarget}
            </span>
            <span className={game.upperBonus > 0 ? 'is-earned' : ''}>
              {game.upperBonus > 0 ? '+50 已达成' : '奖励 +50'}
            </span>
          </div>
          <div className="yz-bonus-track" aria-hidden>
            <i
              style={{
                width: `${Math.min(100, (game.upperSubtotal / game.upperBonusTarget) * 100)}%`,
              }}
            />
          </div>
        </section>

        <section className="yz-section" aria-label="下区">
          <div className="yz-section-head">
            <h2>下区</h2>
            <span>九种组合</span>
          </div>
          <ScoreRows
            categories={YATZY_LOWER}
            game={game}
            locked={locked}
            pending={pending}
            onPick={setPending}
          />
        </section>
      </div>

      {game.finished && (
        <div className="yz-result">
          <div className="yz-result-copy">
            <strong>保存这局战绩</strong>
            <span>生成一张包含十五格分数的图片；只在本机处理，不上传。</span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void saveImage()}
            disabled={savingImage}
          >
            {savingImage ? '正在生成…' : '保存战绩图'}
          </button>
          {imageState === 'done' && <span className="yz-result-note">已保存</span>}
          {imageState === 'error' && (
            <span className="yz-result-note is-error">生成失败，请重试</span>
          )}
        </div>
      )}
    </div>
  );
}

export const plugin: GameUiPlugin<YatzyGameView> = {
  meta: {
    ...yatzyCatalog,
    title: yatzyCatalog.name,
    icon: '🎲',
    seats: ['挑战者'],
  },
  Panel,
  headline(view, mySeat) {
    const game = view.game;
    if (game.finished || view.status === 'finished') {
      return `十五回合结束 · ${game.total} 分`;
    }
    if (mySeat === null) return '观战中';
    if (game.rollsLeft <= 0) return '选一个格子，填入这一回合';
    return `第 ${game.round} 回合，掷骰或直接填分`;
  },
  statusLine(view) {
    const game = view.game;
    if (game.finished) {
      return `总分 ${game.total} · 上区 ${game.upperSubtotal}/${game.upperBonusTarget}${game.upperBonus > 0 ? ' +50' : ''}`;
    }
    return `总分 ${game.total} · 上区 ${game.upperSubtotal}/${game.upperBonusTarget}${game.upperBonus > 0 ? ' +50' : ''} · 还可掷 ${game.rollsLeft} 次`;
  },
  playerBadge(view, seat) {
    if (seat !== 0) return null;
    if (view.game.finished) return `${view.game.total} 分`;
    if (view.status === 'active') return `第 ${view.game.round} 回合`;
    return null;
  },
  spectatorNote() {
    return '你正在观战，计分表会实时同步。';
  },
  eventMessage(event) {
    if (event.type === 'scored' && typeof event.category === 'string') {
      const label = LABELS[event.category as YatzyCategory] ?? '这一格';
      return { text: `${label} +${String(event.points ?? 0)} 分`, tone: 'success' };
    }
    if (event.type === 'game_over') {
      return { text: `十五回合结束，总分 ${String(event.total ?? 0)}`, tone: 'success' };
    }
    return null;
  },
};
