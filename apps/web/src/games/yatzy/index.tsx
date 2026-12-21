import { useEffect, useState } from 'react';
import type { GameEvent } from '@bgx/protocol';
import {
  YATZY_SEASON_INFO,
  YATZY_VARIANT_LABELS,
  yatzyCatalog,
  yatzyLowerFor,
  yatzyMaxScores,
  yatzyRulesFor,
  yatzySeasonDice,
  yatzyUpperFor,
  type YatzyAction,
  type YatzyCategory,
  type YatzyElement,
  type YatzyGameView,
  type YatzyPlayerView,
  type YatzySeason,
  type YatzySeasonDieFace,
} from '@bgx/protocol/games/yatzy';
import type { GamePanelProps, GameUiPlugin } from '../types';
import { yatzyLabelsFor } from './labels';
import { saveResultImage } from './resultImage';
import './styles.css';

/** 3×3 点位；数字是骰面，数组是该骰面亮起的格位。 */
const ELEMENT_LABELS: Record<YatzyElement, string> = {
  water: '水',
  earth: '土',
  fire: '火',
  air: '风',
};

const SEASON_FACE_ROLLS = [1, 2, 3, 4, 5, 6] as const;

function seasonFaceUrl(season: YatzySeason, dieIndex: number, roll: number): string {
  const { letter } = YATZY_SEASON_INFO[season];
  return `${import.meta.env.BASE_URL}yatzy-seasons/dice/${letter}${dieIndex + 1}r${roll}.webp`;
}

function seasonFaceFor(
  season: YatzySeason,
  dieIndex: number,
  roll: number,
): YatzySeasonDieFace | undefined {
  return yatzySeasonDice(season)[dieIndex]?.faces.find((face) => face.roll === roll);
}

function seasonFaceLabel(face: YatzySeasonDieFace): string {
  const parts: string[] = [];
  if (face.rewards.summon) parts.push('唤能');
  for (const element of ['water', 'earth', 'fire', 'air'] as const) {
    const count = face.rewards[element];
    if (count) parts.push(`${ELEMENT_LABELS[element]}×${count}`);
  }
  if (face.rewards.crystals) parts.push(`水晶×${face.rewards.crystals}`);
  if (face.rewards.card) parts.push('抽牌');
  if (face.rewards.transmute) parts.push('晶化');
  parts.push(`步数${face.pip}`);
  return parts.join('、');
}

function seasonFaceShort(face: YatzySeasonDieFace): string {
  const parts: string[] = [];
  if (face.rewards.summon) parts.push('唤');
  for (const element of ['water', 'earth', 'fire', 'air'] as const) {
    const count = face.rewards[element];
    if (count) parts.push(`${ELEMENT_LABELS[element]}${count}`);
  }
  if (face.rewards.crystals) parts.push(`晶${face.rewards.crystals}`);
  if (face.rewards.card) parts.push('牌');
  if (face.rewards.transmute) parts.push('化');
  parts.push(`步${face.pip}`);
  return parts.join(' ');
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({
  value,
  season,
  dieIndex,
}: {
  value: number;
  season?: YatzySeason;
  dieIndex?: number;
}) {
  if (season && dieIndex !== undefined) {
    return (
      <img
        className="yz-season-face"
        src={seasonFaceUrl(season, dieIndex, value)}
        alt=""
        draggable={false}
      />
    );
  }
  return (
    <span className="yz-die-face" aria-hidden>
      {Array.from({ length: 9 }, (_, index) => (
        <i key={index} className={`yz-pip${PIPS[value]?.includes(index) ? ' is-on' : ''}`} />
      ))}
    </span>
  );
}

function Die({
  value,
  held,
  swapTarget,
  disabled,
  season,
  dieIndex,
  onToggle,
}: {
  value: number;
  held: boolean;
  swapTarget: boolean;
  disabled: boolean;
  season?: YatzySeason;
  dieIndex?: number;
  onToggle: () => void;
}) {
  const face =
    season && dieIndex !== undefined ? seasonFaceFor(season, dieIndex, value) : undefined;
  const faceName = face
    ? `${season ? YATZY_SEASON_INFO[season].label : ''}第 ${Number(dieIndex) + 1} 颗，${seasonFaceLabel(face)}`
    : `${value} 点`;
  return (
    <button
      type="button"
      className={`yz-die${season ? ' is-seasonal' : ''}${held ? ' is-held' : ''}${swapTarget ? ' is-swap-target' : ''}`}
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={swapTarget ? undefined : held}
      aria-label={
        swapTarget
          ? `${faceName}，点按与供应骰置换`
          : `${faceName}${held ? '，已保留' : '，点按保留'}`
      }
    >
      <DieFace value={value} season={season} dieIndex={dieIndex} />
      {season && dieIndex !== undefined && (
        <span className="yz-die-faces" aria-hidden>
          {SEASON_FACE_ROLLS.map((roll) => (
            <img
              key={roll}
              className={`yz-die-mini${roll === value ? ' is-current' : ''}`}
              src={seasonFaceUrl(season, dieIndex, roll)}
              alt=""
              draggable={false}
            />
          ))}
        </span>
      )}
      <span className="yz-die-caption">
        {swapTarget ? '与供应骰置换' : held ? '保留' : '点按保留'}
      </span>
    </button>
  );
}

function SupplyDie({
  value,
  armed,
  disabled,
  onToggle,
}: {
  value: number;
  armed: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="yz-supply">
      <span className="yz-supply-label">EX 供应区</span>
      <button
        type="button"
        className={`yz-die yz-supply-die${armed ? ' is-armed' : ''}`}
        onClick={onToggle}
        disabled={disabled}
        aria-pressed={armed}
        aria-label={armed ? `${value} 点供应骰，再点一下取消置换` : `${value} 点供应骰，点按后选择手上骰子置换`}
      >
        <DieFace value={value} />
        <span className="yz-die-caption">{armed ? '选一颗手上骰子' : '点按置换'}</span>
      </button>
    </div>
  );
}

function ScoreRows({
  categories,
  player,
  labels,
  maxScores,
  locked,
  pending,
  onPick,
}: {
  categories: readonly YatzyCategory[];
  player: YatzyPlayerView;
  labels: Record<YatzyCategory, string>;
  maxScores: Partial<Record<YatzyCategory, number>>;
  locked: boolean;
  pending: YatzyCategory | null;
  onPick: (category: YatzyCategory) => void;
}) {
  return (
    <div className="yz-rows">
      {categories.map((category) => {
        const score = player.scores[category];
        const used = score !== null;
        const potential = player.potential[category];
        const maxScore = maxScores[category];
        const bonus = !used && player.potentialYahtzeeBonus > 0;
        return (
          <button
            key={category}
            type="button"
            className={`yz-row${used ? ' is-used' : ''}${pending === category ? ' is-pending' : ''}`}
            onClick={() => onPick(category)}
            disabled={used || locked || player.finished}
            aria-label={`${labels[category]}${used ? `，已得 ${score} 分` : `，当前可填 ${potential ?? 0} 分${bonus ? `，另有五同奖励 ${player.potentialYahtzeeBonus} 分` : ''}`}`}
          >
            <span className="yz-row-label">
              {labels[category]}
              {maxScore !== undefined && (
                <span className="yz-row-max">最高 {maxScore}</span>
              )}
            </span>
            <span className="yz-row-score">
              {used ? (
                score
              ) : (
                <span className="yz-row-potential">
                  {potential ?? 0}
                  {bonus && <em className="yz-row-bonus">+{player.potentialYahtzeeBonus}</em>}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function playerName(view: GamePanelProps<YatzyGameView>['view'], seat: number): string {
  return view.players.find((p) => p.seat === seat)?.name ?? `玩家 ${seat + 1}`;
}

function rankOf(players: YatzyPlayerView[], seat: number): number {
  const target = players.find((p) => p.seat === seat);
  if (!target) return players.length;
  return 1 + players.filter((p) => p.total > target.total).length;
}

function rankLabel(players: YatzyPlayerView[], seat: number): string {
  const target = players.find((p) => p.seat === seat);
  const rank = rankOf(players, seat);
  const tied = target ? players.some((p) => p.seat !== seat && p.total === target.total) : false;
  return tied ? `并列第 ${rank} 名` : `第 ${rank} 名`;
}

function PlayerTabs({
  view,
  activeSeat,
  mySeat,
  onSelect,
}: {
  view: GamePanelProps<YatzyGameView>['view'];
  activeSeat: number;
  mySeat: number | null;
  onSelect: (seat: number) => void;
}) {
  return (
    <div className="yz-tabs" role="tablist" aria-label="玩家计分表">
      {view.game.players.map((player) => {
        const name = playerName(view, player.seat);
        const isSelf = player.seat === mySeat;
        const isBot = view.players.find((entry) => entry.seat === player.seat)?.bot;
        return (
          <button
            key={player.seat}
            type="button"
            role="tab"
            aria-selected={player.seat === activeSeat}
            className={`yz-tab${player.seat === activeSeat ? ' is-active' : ''}`}
            onClick={() => onSelect(player.seat)}
          >
            <span className="yz-tab-name">
              {name}
              {isBot && <em className="yz-ai">AI</em>}
              {isSelf && <em>你</em>}
            </span>
            <span className="yz-tab-meta">
              {player.finished
                ? `完成 · ${player.total} 分`
                : player.waiting
                  ? `等待 · ${player.total} 分`
                  : `${player.total} 分`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function eventText(
  event: GameEvent,
  view: GamePanelProps<YatzyGameView>['view'],
): string | null {
  const seat = typeof event.seat === 'number' ? event.seat : null;
  const who = seat === null ? '有人' : playerName(view, seat);
  const labels = yatzyLabelsFor(view.game.variant, view.game.season);
  switch (event.type) {
    case 'match_started':
      return `${view.players.length} 人同时开局，每人五颗骰子${view.game.exDie ? '和一颗 EX 供应骰' : ''}。`;
    case 'round_started':
      return `第 ${String(event.round ?? '')} 轮开始，所有人重新掷骰。`;
    case 'rolled': {
      const rawDice = Array.isArray(event.dice) ? event.dice : [];
      const dice =
        view.game.variant === 'seasons' && view.game.season
          ? rawDice
              .map((value, index) => {
                const face = seasonFaceFor(view.game.season as YatzySeason, index, value);
                return `第 ${index + 1} 颗：${face ? seasonFaceShort(face) : value}`;
              })
              .join('；')
          : rawDice.join(' · ');
      return `${who} 掷出 ${dice}。`;
    }
    case 'held':
      return `${who} ${event.held ? '保留' : '放回'}第 ${Number(event.index) + 1} 颗骰子。`;
    case 'swapped':
      return `${who} 把第 ${Number(event.index) + 1} 颗骰子（${String(event.die ?? '')}）与供应骰（${String(event.supplyDie ?? '')}）置换。`;
    case 'scored': {
      const category = event.category as YatzyCategory;
      const label = labels[category] ?? '一格';
      const bonus = Number(event.yahtzeeBonus ?? 0);
      return `${who} 把${label}填成 ${String(event.points ?? 0)} 分${bonus > 0 ? `，另加五同奖励 ${bonus} 分` : ''}${event.waiting ? '，等待其他人' : ''}。`;
    }
    case 'game_over':
      return `${view.game.maxRounds} 回合结束，比分已定。`;
    default:
      return null;
  }
}

function LiveFeed({
  events,
  view,
}: {
  events: GameEvent[];
  view: GamePanelProps<YatzyGameView>['view'];
}) {
  const latest = events
    .slice(-12)
    .map((event, index) => {
      const text = eventText(event, view);
      return text ? { key: `${events.length - 12 + index}-${event.type}`, text } : null;
    })
    .filter((item): item is { key: string; text: string } => item !== null);

  return (
    <aside className="yz-live" aria-label="对局实况">
      <div className="yz-live-head">
        <span>实况</span>
        <span className="yz-live-count">{view.players.length} 人</span>
      </div>
      {latest.length > 0 ? (
        <ol className="yz-live-list">
          {latest.map((item) => (
            <li key={item.key}>{item.text}</li>
          ))}
        </ol>
      ) : (
        <p className="yz-live-empty">掷骰、保留、填分都会出现在这里。</p>
      )}
    </aside>
  );
}

function Panel({ view, mySeat, disabled, events = [], onAction }: GamePanelProps<YatzyGameView>) {
  const game = view.game;
  const [activeSeat, setActiveSeat] = useState<number | null>(mySeat);
  const [pending, setPending] = useState<YatzyCategory | null>(null);
  const [swapArmed, setSwapArmed] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [imageState, setImageState] = useState<'idle' | 'done' | 'error'>('idle');

  const labels = yatzyLabelsFor(game.variant, game.season);
  const maxScores = yatzyMaxScores(game.variant, game.season);
  const upperCategories = yatzyUpperFor(game.variant, game.season);
  const lowerCategories = yatzyLowerFor(game.variant, game.season);
  const seasonInfo = game.season ? YATZY_SEASON_INFO[game.season] : null;
  const variantLabel = `${YATZY_VARIANT_LABELS[game.variant]}${seasonInfo ? ` · ${seasonInfo.label}` : ''}`;

  useEffect(() => {
    if (mySeat !== null) {
      setActiveSeat(mySeat);
      return;
    }
    setActiveSeat((prev) => {
      if (prev !== null && game.players.some((p) => p.seat === prev)) return prev;
      return game.players[0]?.seat ?? null;
    });
  }, [mySeat, game.players.length]);

  const player = game.players.find((p) => p.seat === activeSeat) ?? game.players[0];
  const mine = game.players.find((p) => p.seat === mySeat) ?? null;
  const isSelf = player ? player.seat === mySeat : false;
  const locked =
    disabled ||
    view.status !== 'active' ||
    mySeat === null ||
    !player ||
    !isSelf ||
    player.waiting ||
    player.finished;

  useEffect(() => {
    setPending(null);
    setSwapArmed(false);
    setImageState('idle');
  }, [activeSeat]);

  useEffect(() => {
    if (pending && player && player.scores[pending] !== null) setPending(null);
  }, [player, pending]);

  if (!player) {
    return (
      <div className="yz">
        <p className="yz-live-empty">正在等待玩家…</p>
      </div>
    );
  }

  function send(action: YatzyAction) {
    if (locked) return;
    onAction(action);
  }

  function roll() {
    if (locked || game.finished || player.rollsLeft <= 0 || player.held.every(Boolean)) return;
    setPending(null);
    setSwapArmed(false);
    send({ type: 'roll' });
  }

  function toggleHold(index: number) {
    if (locked || game.finished || player.rollsLeft <= 0) return;
    send({ type: 'hold', index, held: !player.held[index] });
  }

  function clickDie(index: number) {
    if (swapArmed) {
      setSwapArmed(false);
      setPending(null);
      send({ type: 'swap', index });
      return;
    }
    toggleHold(index);
  }

  function toggleSwap() {
    if (locked || game.finished || !game.exDie || player.supplyDie === null) return;
    setPending(null);
    setSwapArmed((armed) => !armed);
  }

  function score(category: YatzyCategory) {
    if (locked || game.finished || player.scores[category] !== null) return;
    setPending(null);
    setSwapArmed(false);
    send({ type: 'score', category });
  }

  async function saveImage() {
    if (savingImage) return;
    setSavingImage(true);
    setImageState('idle');
    try {
      await saveResultImage(view, player);
      setImageState('done');
    } catch {
      setImageState('error');
    } finally {
      setSavingImage(false);
    }
  }

  const pendingPoints = pending === null ? 0 : (player.potential[pending] ?? 0);
  const pendingBonus = pending === null ? 0 : player.potentialYahtzeeBonus;
  const allHeld = player.held.every(Boolean);
  const waiting = player.waiting || (player.finished && !game.finished);
  const idleText = player.waiting
    ? '这一轮已经填分，等待其他玩家。'
    : player.finished
      ? '全部格子已经填满，等待其他玩家结算。'
      : !isSelf
        ? '这是其他玩家的计分表。切回自己的标签页操作。'
        : '';

  return (
    <div className="yz">
      <PlayerTabs
        view={view}
        activeSeat={player.seat}
        mySeat={mySeat}
        onSelect={(seat) => setActiveSeat(seat)}
      />

      <div className="yz-layout">
        <div className="yz-board">
          <div className="yz-board-head">
            <div>
              <p className="yz-player-name">
                {playerName(view, player.seat)}
                {view.players.find((entry) => entry.seat === player.seat)?.bot && (
                  <em className="yz-ai">AI</em>
                )}
                {isSelf && <em>你</em>}
              </p>
              <p className="yz-player-sub">
                {variantLabel} · {rankLabel(game.players, player.seat)} /{' '}
                {game.players.length} 人 · 总分 {player.total}
              </p>
            </div>
            <span className={`yz-state${waiting ? ' is-waiting' : ''}`}>
              {player.finished ? '已完成' : player.waiting ? '等待其他人' : '行动中'}
            </span>
          </div>

          <div className="yz-top">
            <div className="yz-total">
              <span className="yz-total-label">总分</span>
              <strong>{player.total}</strong>
            </div>
            <div className="yz-round">
              <span>
                第 <b>{game.round}</b> / {game.maxRounds} 回合
              </span>
              <span className={player.rollsLeft > 0 ? '' : 'is-muted'}>
                {game.finished
                  ? `${game.maxRounds} 回合已结束`
                  : `还可掷 ${player.rollsLeft} 次`}
              </span>
            </div>
          </div>

          {seasonInfo && (
            <div className="yz-season">
              <strong>{seasonInfo.label}</strong>
              <span>
                最富足 {ELEMENT_LABELS[seasonInfo.element]}×1 · 次富足{' '}
                {ELEMENT_LABELS[seasonInfo.secondaryElement]}×2 · 最稀有{' '}
                {ELEMENT_LABELS[seasonInfo.scarceElement]}×3 ·{' '}
                {ELEMENT_LABELS[seasonInfo.missingElement]} 不出现
              </span>
            </div>
          )}

          {waiting ? (
            <div className="yz-idle">
              <strong>{idleText}</strong>
              {mine && mine.waiting && !player.waiting && (
                <span>切回自己后可以继续本回合。</span>
              )}
            </div>
          ) : (
            <>
              <div className="yz-tray">
                <div
                  className="yz-dice-row"
                  aria-label={`${playerName(view, player.seat)}的五颗骰子`}
                >
                  {player.dice.map((value, index) => (
                    <Die
                      key={index}
                      value={value}
                      held={player.held[index]}
                      swapTarget={swapArmed}
                      season={game.season ?? undefined}
                      dieIndex={index}
                      disabled={
                        locked ||
                        game.finished ||
                        (!swapArmed && player.rollsLeft <= 0)
                      }
                      onToggle={() => clickDie(index)}
                    />
                  ))}
                </div>
                {game.exDie && player.supplyDie !== null && (
                  <SupplyDie
                    value={player.supplyDie}
                    armed={swapArmed}
                    disabled={locked || game.finished}
                    onToggle={toggleSwap}
                  />
                )}
              </div>

              <div className="yz-controls">
                <button
                  type="button"
                  className="btn btn-primary yz-roll"
                  onClick={roll}
                  disabled={locked || game.finished || player.rollsLeft <= 0 || allHeld}
                  title={allHeld ? '五颗骰子都保留了，先放回至少一颗' : undefined}
                >
                  掷骰
                  <span className="yz-roll-count">
                    {game.finished ? '已结束' : `剩 ${player.rollsLeft} 次`}
                  </span>
                </button>
                <span className="yz-hint">
                  {game.finished
                    ? '这一局已经结算'
                    : swapArmed
                      ? '点一颗手上的骰子，与 EX 供应骰置换'
                      : player.rollsLeft <= 0
                        ? game.exDie
                          ? '没有重掷机会了；可以置换 EX 骰或直接填分'
                          : '没有重掷机会了，选一个格子填入'
                        : allHeld
                          ? '五颗都保留了；放回一颗才能重掷'
                          : game.exDie
                            ? '点骰子保留；也可以点 EX 供应骰来置换'
                            : '点骰子保留，再掷其余的点数'}
                </span>
              </div>
            </>
          )}

          <div className={`yz-confirm${pending ? ' is-ready' : ''}`}>
            {game.finished ? (
              <span>
                {!isSelf
                  ? `这是 ${playerName(view, player.seat)} 的计分表。`
                  : game.players.length === 1
                    ? `${game.maxRounds} 回合结束。这局已经计入你的单人挑战记录。`
                    : `${game.maxRounds} 回合结束。你排${rankLabel(game.players, player.seat)}，共 ${game.players.length} 人。`}
              </span>
            ) : player.waiting ? (
              <span>这一轮已经填分，等待其他玩家完成。</span>
            ) : pending ? (
              <>
                <span>
                  已选 <b>{labels[pending]}</b>，填入可得{' '}
                  <b>{pendingPoints + pendingBonus}</b> 分
                  {pendingBonus > 0 && (
                    <span className="yz-confirm-bonus">
                      （含额外五同 +{pendingBonus}）
                    </span>
                  )}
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
            ) : !isSelf ? (
              <span>切回自己的标签页，才能掷骰或填分。</span>
            ) : (
              <span>点计分表里一个空白的格子，再确认填入。</span>
            )}
          </div>

          <div className="yz-scorecard">
            <section className="yz-section" aria-label="上区">
              <div className="yz-section-head">
                <h2>上区</h2>
                <span>凑满 {player.upperBonusTarget} 分奖 {player.upperBonusValue}</span>
              </div>
              <ScoreRows
                categories={upperCategories}
                player={player}
                labels={labels}
                maxScores={maxScores}
                locked={locked}
                pending={pending}
                onPick={setPending}
              />
              <div className="yz-bonus">
                <span>
                  小计 <b>{player.upperSubtotal}</b> / {player.upperBonusTarget}
                </span>
                <span className={player.upperBonus > 0 ? 'is-earned' : ''}>
                  {player.upperBonus > 0
                    ? `+${player.upperBonusValue} 已达成`
                    : `奖励 +${player.upperBonusValue}`}
                </span>
              </div>
              <div className="yz-bonus-track" aria-hidden>
                <i
                  style={{
                    width: `${Math.min(100, (player.upperSubtotal / player.upperBonusTarget) * 100)}%`,
                  }}
                />
              </div>
            </section>

            <section className="yz-section" aria-label="下区">
              <div className="yz-section-head">
                <h2>下区</h2>
                <span>
                  {lowerCategories.length} 种组合 · 小计 {player.lowerTotal}
                </span>
              </div>
              <ScoreRows
                categories={lowerCategories}
                player={player}
                labels={labels}
                maxScores={maxScores}
                locked={locked}
                pending={pending}
                onPick={setPending}
              />
              {game.variant === 'american' && (
                <div className="yz-bonus">
                  <span>
                    额外五同奖励 <b>{player.yahtzeeBonus}</b>
                  </span>
                  <span className={player.yahtzeeBonus > 0 ? 'is-earned' : ''}>
                    {player.yahtzeeBonus > 0 ? '已累计' : 'Yahtzee 格填 50 后每颗 +100'}
                  </span>
                </div>
              )}
            </section>
          </div>

          {game.finished && (
            <div className="yz-result">
              <div className="yz-result-copy">
                <strong>保存这张战绩图</strong>
                <span>包含这位玩家的全部格子分数和每格原始骰子；只在本机处理，不上传。</span>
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

        <LiveFeed events={events} view={view} />
      </div>
    </div>
  );
}

export const plugin: GameUiPlugin<YatzyGameView> = {
  meta: {
    ...yatzyCatalog,
    title: yatzyCatalog.name,
    icon: '🎲',
    seats: ['甲', '乙', '丙', '丁'],
  },
  rulesFor(options) {
    const variant =
      options.variant === 'american' || options.variant === 'seasons'
        ? options.variant
        : 'scandinavian';
    return yatzyRulesFor(variant, options.exDie === '1');
  },
  Panel,
  headline(view, mySeat) {
    const game = view.game;
    const mine = game.players.find((p) => p.seat === mySeat) ?? null;
    if (game.finished || view.status === 'finished') {
      if (mySeat === null || !mine) return `对局结束 · ${game.players.length} 人`;
      return `对局结束 · 你${rankLabel(game.players, mine.seat)} · ${mine.total} 分`;
    }
    if (mySeat === null) return `观战中 · ${game.players.length} 人同时挑战`;
    if (!mine) return '等待入座';
    if (mine.waiting) return `第 ${game.round} 轮 · 已填分，等待其他人`;
    if (mine.finished) return '全部格子已填满，等待结算';
    if (mine.rollsLeft <= 0) return `第 ${game.round} 轮 · 选一个格子填入`;
    return `第 ${game.round} 轮，掷骰或直接填分`;
  },
  statusLine(view) {
    const game = view.game;
    if (game.finished) return `共 ${game.players.length} 人 · ${game.maxRounds} 回合已结束`;
    return `第 ${game.round} 轮 · ${game.players.length} 人同时行动 · ${YATZY_VARIANT_LABELS[game.variant]}${game.season ? ` · ${YATZY_SEASON_INFO[game.season].label}` : ''}`;
  },
  playerBadge(view, seat) {
    const player = view.game.players.find((p) => p.seat === seat);
    if (!player) return null;
    if (player.finished) return `${player.total} 分`;
    if (player.waiting) return `等待 · ${player.total} 分`;
    return `${player.total} 分`;
  },
  spectatorNote() {
    return '你正在观战；切换标签页可以查看每位玩家的计分表，实况会实时同步。';
  },
  eventMessage(event) {
    if (event.type === 'round_started') {
      return { text: `第 ${String(event.round ?? '')} 轮开始，所有人重新掷骰`, tone: 'info' };
    }
    if (event.type === 'scored' && typeof event.category === 'string') {
      const label = yatzyLabelsFor('seasons')[event.category as YatzyCategory] ?? '这一格';
      const bonus = Number(event.yahtzeeBonus ?? 0);
      return {
        text: `${label} +${String(event.points ?? 0)} 分${bonus > 0 ? `（含五同奖励 +${bonus}）` : ''}`,
        tone: 'success',
      };
    }
    if (event.type === 'game_over') {
      return { text: '全部回合结束，比分已定', tone: 'success' };
    }
    return null;
  },
};
