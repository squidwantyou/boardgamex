import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { CARD_BY_ID } from '@bgx/protocol/games/seasons-cards-all';
import { Undo2 } from 'lucide-react';
import {
  ELEMENTS,
  type Element,
  type SeasonsAction,
  type SeasonsCardView,
  type SeasonsDieView,
  type SeasonsElementSource,
  type SeasonsGameView,
  type SeasonsPlayerView,
  type SeasonsPlayerScore,
} from '@bgx/protocol/games/seasons';
import type { GamePanelProps } from '../types';
import { cardArt, cardFullArt, dieArt, elementArt, starArt, tableArt } from './art';
import { CARD_COPY } from './card-copy';
import { ChoiceModal } from './ChoiceModal';
import { TableCard, CardInspection } from './cards/TableCard';
import { InspectionDetail } from './cards/InspectionDetail';
import { ReserveBank } from './ReserveBank';
import { ElementAllocation } from './ElementAllocation';
import { DiceReference } from './DiceReference';
import { LogPanel } from './LogPanel';
import { useSeasonsReplay } from './ReplayControls';
import { FeedbackDialog } from '../../components/FeedbackDialog';
import { FinalScoreDialog } from './FinalScoreDialog';
import { Glossary } from './Glossary';
import { markerArt } from './art';
import './styles.css';
import './table.css';
import './score-controls.css';
import './replay-payment.css';

const seatLabel = (seat: number) => `座位 ${seat + 1}`;
const ELEMENT_NAME: Record<Element, string> = {
  water: '水',
  air: '风',
  fire: '火',
  earth: '土',
};

const MAX_BADGES = 3;
const BASE_ENERGY_SLOTS = 7;

function sourceCount(
  player: SeasonsPlayerView,
  element: Element,
  selected: readonly SeasonsElementSource[],
  cardUid: number,
): number {
  const used = selected.filter(
    (source) => source.element === element && (source.cardUid ?? 0) === cardUid,
  ).length;
  if (cardUid === 0) return player.energies[element] - used;
  const card = player.played.find((item) => item.u === cardUid);
  return (card?.stored?.[element] ?? 0) - used;
}

function sourceKey(source: SeasonsElementSource): string {
  return `${source.source}:${source.cardUid ?? 0}:${source.slot ?? 0}:${source.element}`;
}

/** 400×400 季节轮素材上的月份轨道中心（从 1 月顺时针）。 */
const MONTH_PLACEMENT = [
  [246, 28], [326, 74], [372, 154], [372, 246],
  [326, 326], [246, 372], [154, 372], [74, 326],
  [28, 246], [28, 154], [74, 74], [154, 28],
] as const;

/** 三个印刷年份圆的外轮廓中心；只描边，不覆盖数字。 */
const YEAR_PLACEMENT = [
  { x: 166, y: 200, size: 30 },
  { x: 199, y: 200, size: 30 },
  { x: 231, y: 200, size: 30 },
] as const;

const BADGE_LABEL: Record<1 | 2 | 3 | 4, string> = {
  1: '换能量',
  2: '能量换水晶',
  3: '召唤等级 +1',
  4: '抽卡升级',
};

type BadgeType = 1 | 2 | 3 | 4;
type DrawDecision = {
  cards: SeasonsCardView[];
  keep: number;
  titled: string;
};

function cardName(id: number): string {
  return CARD_COPY[id]?.nameZh ?? CARD_BY_ID.get(id)?.nameZh ?? `卡牌 #${id}`;
}

function cardDescription(id: number): string {
  return CARD_COPY[id]?.desc ?? CARD_BY_ID.get(id)?.desc ?? '这张牌目前没有效果说明。';
}

function isFlexCard(id: number): boolean {
  return Boolean(CARD_BY_ID.get(id)?.costFlexible);
}

function isActivatable(id: number): boolean {
  const effect = CARD_BY_ID.get(id)?.effect;
  return Boolean(effect && (effect.trigger === 'activation' || effect.triggers.includes('activation')));
}

function abilityOptions(id: number): { key: string; label: string }[] {
  return (CARD_BY_ID.get(id)?.effect?.abilities ?? [])
    .filter((ability) => ability.kind === 'activation_ability' && ability.key)
    .map((ability) => ({ key: ability.key!, label: ability.label ?? ability.key! }));
}

function playerName(view: GamePanelProps<SeasonsGameView>['view'], seat: number): string {
  return view.players.find((player) => player.seat === seat)?.name ?? `玩家 ${seat + 1}`;
}

/**
 * 基础槽固定七格。实际储备超过七项时继续追加可见槽；
 * 槽内容只表示已获得的元素，不显示数量或上限。
 */
function energySlots(player: SeasonsPlayerView): (Element | null)[] {
  const elements: Element[] = [];
  for (const element of ELEMENTS) {
    for (let index = 0; index < player.energies[element]; index += 1) elements.push(element);
  }
  return Array.from(
    { length: Math.max(BASE_ENERGY_SLOTS, player.maxEnergy, elements.length) },
    (_, index) => elements[index] ?? null,
  );
}

function reserveSources(
  player: SeasonsPlayerView,
  selected: readonly SeasonsElementSource[],
): SeasonsElementSource[] {
  const result: SeasonsElementSource[] = [];
  for (const element of ELEMENTS) {
    const used = selected.filter(
      (source) => source.source === 'reserve' && source.element === element,
    ).length;
    for (let index = used; index < player.energies[element]; index += 1) {
      result.push({ element, source: 'reserve', slot: index });
    }
  }
  return result;
}

function CardFace(props: {
  card: SeasonsCardView; onClick?: () => void; disabled?: boolean; selected?: boolean; label?: string;
  onInspect?: (card: SeasonsCardView, x: number, y: number) => void;
  reserve?: Partial<Record<Element, number>>;
}) { return <TableCard {...props} />; }

function PlayerIdentity({
  player,
  name,
  isMe,
  canAct,
  drawUpgrade,
  selectedDice,
  onBadge,
  onInspect,
  onSend,
  payment,
  paying,
  onSource,
  reserveOnly,
  finalScore,
  isFirst,
  seat,
}: {
  player: SeasonsPlayerView;
  name: string;
  isMe: boolean;
  canAct: boolean;
  drawUpgrade: boolean;
  selectedDice: SeasonsDieView[];
  onBadge: (type: BadgeType, dieId?: number) => void;
  onInspect: (card: SeasonsCardView, x: number, y: number) => void;
  onSend: (action: SeasonsAction) => void;
  payment: readonly SeasonsElementSource[];
  paying: boolean;
  onSource: (source: SeasonsElementSource) => void;
  reserveOnly: boolean;
  finalScore?: SeasonsPlayerScore;
  isFirst: boolean;
  seat: number;
}) {
  const [library, setLibrary] = useState<2 | 3 | null>(null);
  const used = Math.min(MAX_BADGES, player.badgesUsed);
  const cardPoints = player.played.reduce((sum, card) => sum + (CARD_BY_ID.get(card.printedId ?? card.i)?.points ?? 0), 0);
  const crystalPoints = player.crystals + (finalScore?.effectPoints ?? 0);
  const estimate = finalScore?.score ?? (player.crystals + cardPoints - player.handCount * 5
    - (BADGE_PENALTY[Math.min(3, player.badgesUsed)] ?? 0));
  const count = library === 2 ? player.library2Count : library === 3 ? player.library3Count : 0;
  const cards = library === 2 ? player.library2 : library === 3 ? player.library3 : null;
  const badges = tableArt('bonuses');
  useEffect(() => {
    if (library !== null && count === 0) setLibrary(null);
  }, [library, count]);

  return (
    <section className={`ss-identity${isMe ? ' ss-identity-me' : ''}`}>
      <span className="ss-identity-crystal" title={`水晶分 ${crystalPoints}`}>
        <img src={markerArt('score-crystal')} alt="" /><b>{crystalPoints}</b></span>
      <span className="ss-identity-total" title={`总分 ${estimate} = 水晶 ${crystalPoints} + 牌面分 ${cardPoints} - 手牌 ${player.handCount}×5 - 徽章 ${BADGE_PENALTY[Math.min(3, player.badgesUsed)] ?? 0}`}>（{estimate}）</span>
      <span
        className="ss-identity-points"
        title={`牌面分 ${cardPoints}`}
      >
        <img src={markerArt('score-card')} alt="" /><b>{cardPoints}</b>
      </span>
      <span className="ss-avatar" aria-hidden>{name.slice(0, 1)}</span>
      <span className="ss-seat-no" title={`座位 ${seat + 1}`} aria-label={`座位 ${seat + 1}`}>{seat + 1}</span>
      <b className="ss-identity-name" title={`座位 ${seat + 1} · ${name}`}>
          {name}
      </b>
      <span className="ss-identity-dice" aria-label={`${name} 已选择的季节骰`}>
        {selectedDice.map((die) => {
          const art = dieArt(die.letter, die.id, die.face);
          return art ? (
            <img key={die.id} src={art} alt="" draggable={false} />
          ) : (
            <i key={die.id} aria-hidden />
          );
        })}
      </span>
      <ReserveBank player={player} selected={[]} paying={false} onSelect={() => {}} />
      {isFirst && <img className="ss-first-player" src={markerArt('first-player')} alt="本轮一号位玩家" title="本轮一号位玩家" />}
      <div className="ss-badge-grid" aria-label="徽章行动">
        {[1, 2, 3, 4].map((type) => (
          <button
            key={type}
            type="button"
            className={`ss-badge${used >= MAX_BADGES ? ' ss-badge-used' : ''}${
              isMe && (type === 4 ? drawUpgrade : canAct) && used < MAX_BADGES ? ' ss-badge-ready' : ''
            }`}
            disabled={!isMe || !(type === 4 ? drawUpgrade : canAct) || used >= MAX_BADGES}
            title={`${BADGE_LABEL[type as BadgeType]}${used >= MAX_BADGES ? '（已用完）' : ''}`}
            aria-label={BADGE_LABEL[type as BadgeType]}
            onClick={() => onBadge(type as BadgeType)}
            data-badge={type}
            style={badges ? ({ '--ss-bonus-image': `url("${badges}")` } as CSSProperties) : undefined}
          >
            <img src={markerArt(`badge-${type}`)} alt="" />
          </button>
        ))}
      </div>
      <div className="ss-year-pips">
        {[2, 3].filter((year) => (year === 2 ? player.library2Count : player.library3Count) > 0).map((year) => (
          <button
            key={year}
            type="button"
            className={library === year ? 'ss-year-active' : undefined}
            onClick={() => setLibrary((current) => (current === year ? null : (year as 2 | 3)))}
            title={`查看第 ${year} 年手牌`}
            aria-label={`查看第 ${year} 年手牌`}
            aria-pressed={library === year}
          >
            <img src={markerArt(`year-${year}`)} alt="" />
          </button>
        ))}
      </div>
      {library !== null && count > 0 && (
        <div className="ss-year-overlay">
          <header>
            <b>第 {library} 年</b>
            <span>{count} 张</span>
            <button type="button" onClick={() => setLibrary(null)} aria-label="关闭年份手牌">×</button>
          </header>
          <div>
            {isMe && cards
              ? cards.map((card) => (
                  <TableCard key={card.u} card={card} />
                ))
              : Array.from({ length: Math.min(count, 9) }, (_, index) => (
                  <span className="ss-card-back" key={index} aria-label="隐藏的年份手牌" />
                ))}
          </div>
        </div>
      )}
    </section>
  );
}

function AbilityPicker({
  card,
  onPick,
  onCancel,
}: {
  card: SeasonsCardView;
  onPick: (key: string) => void;
  onCancel: () => void;
}) {
  return (
    <div className="ss-inline-choice" role="group" aria-label="选择激活效果">
        <h3>选择激活效果 · {cardName(card.i)}</h3>
        <div className="ss-modal-actions ss-modal-column">
          {abilityOptions(card.i).map((ability) => (
            <button type="button" className="ss-button" key={ability.key} onClick={() => onPick(ability.key)}
              disabled={!!card.activationErrors?.[ability.key]} title={card.activationErrors?.[ability.key]}>
              {ability.label}
              {card.activationErrors?.[ability.key] && <small>{card.activationErrors[ability.key]}</small>}
            </button>
          ))}
          <button type="button" className="ss-button ss-button-ghost" onClick={onCancel}>取消</button>
        </div>
    </div>
  );
}

export function SeasonsPanel(props: GamePanelProps<SeasonsGameView>) {
  const replay = useSeasonsReplay(props.view, props.mySeat);
  return <SeasonsTable {...props} view={replay.view} mySeat={replay.mySeat}
    disabled={props.disabled || replay.active} replaying={replay.active} replayControls={replay.controls} />;
}

function SeasonsTable({ view, mySeat, disabled, onAction, replaying, replayControls }:
  GamePanelProps<SeasonsGameView> & { replaying: boolean; replayControls: ReactNode }) {
  const game = view.game;
  const me = mySeat === null ? null : game.players.find((player) => player.seat === mySeat) ?? null;
  const [hovered, setHovered] = useState<SeasonsCardView | null>(null);
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 });
  const [detailOpen, setDetailOpen] = useState(false);
  const [abilityCard, setAbilityCard] = useState<SeasonsCardView | null>(null);
  const [organizePicked, setOrganizePicked] = useState<number[]>([]);
  const [actionStage, setActionStage] = useState<
    | { kind: 'summon'; card: SeasonsCardView; otus?: boolean }
    | { kind: 'activate'; card: SeasonsCardView }
    | { kind: 'transmute' }
    | { kind: 'badge'; type: BadgeType }
    | null
  >(null);
  const [actionPayment, setActionPayment] = useState<SeasonsElementSource[]>([]);
  const [discountedElements, setDiscountedElements] = useState<Element[]>([]);
  const [declaredElements, setDeclaredElements] = useState<Element[]>([]);
  const [summonStep, setSummonStep] = useState<'declare' | 'discount' | 'pay'>('pay');
  const [batchPick, setBatchPick] = useState<SeasonsElementSource[] | null>(null);
  const [batchAsEarth, setBatchAsEarth] = useState(false);
  const waitingSeat = (() => {
    if (mySeat === null) return null;
    if (game.pendingChoice) return game.pendingChoice.choosingSeat === mySeat ? null : game.pendingChoice.choosingSeat;
    if (game.phase === 'draft') return game.currentPicker === mySeat ? null : game.currentPicker;
    if (game.phase === 'play') return game.turnOwner === null || game.turnOwner === mySeat ? null : game.turnOwner;
    return null;
  })();
  const [actionReceived, setActionReceived] = useState<Element[]>([]);
  const [draftKeep, setDraftKeep] = useState<SeasonsCardView | null>(null);
  const [drawDecision, setDrawDecision] = useState<DrawDecision | null>(null);
  const [handSort, setHandSort] = useState('default');
  const [handFilter, setHandFilter] = useState('all');
  const [glossary, setGlossary] = useState(false);
  const [scores, setScores] = useState(false);
  const [finalScores, setFinalScores] = useState(game.phase === 'ended');
  const closeFinalScores = useCallback(() => setFinalScores(false), []);
  useEffect(() => { setFinalScores(game.phase === 'ended'); }, [game.phase, view.matchId]);
  const [referenceDie, setReferenceDie] = useState<SeasonsDieView | null>(null);
  const [cardSize, setCardSize] = useState<'small' | 'medium' | 'large'>(() => {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem('seasons-card-size');
    return saved === 'small' || saved === 'large' ? saved : 'medium';
  });
  const changeCardSize = (size: 'small' | 'medium' | 'large') => {
    setCardSize(size);
    try { localStorage.setItem('seasons-card-size', size); } catch { /* 隐私模式忽略 */ }
  };
  const [feedback, setFeedback] = useState(false);
  const [follow, setFollow] = useState(true);
  const closeDetail = useCallback(() => setDetailOpen(false), []);
  const logText = (text: string) =>
    text
      .replace(/(?:座位|玩家) (\d+)/g, (_match, seat: string) => playerName(view, Number(seat) - 1))
      .replace(/（点数 \d+）/g, '')
      .replace(/季季/g, '季');
  useEffect(() => {
    if (mySeat === null && follow && game.turnOwner !== null) {
      document.querySelector(`[data-player-seat="${game.turnOwner}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [game.turnOwner, follow, mySeat]);

  const send = (action: SeasonsAction) => {
    if (disabled || view.status !== 'active') return;
    onAction(action);
  };

  const boardArt = tableArt('board-bg');
  const yearIcons = tableArt('icons2022');
  const isMyPendingChoice = game.pendingChoice?.choosingSeat === mySeat;
  const winterStaff = Math.floor(game.month / 3) % 4 === 0 &&
    !!me?.played.some((card) => card.i === 78 && !card.lockedBy);
  const canOrganize =
    !disabled && view.status === 'active' && game.phase === 'organize' && game.myTurn && !isMyPendingChoice;
  const canPickDie =
    !disabled &&
    view.status === 'active' &&
    game.phase === 'play' &&
    game.turnOwner === null &&
    game.currentPicker === mySeat &&
    !isMyPendingChoice;
  const canPlay =
    !disabled &&
    view.status === 'active' &&
    game.phase === 'play' &&
    game.turnOwner === mySeat &&
    !game.pendingChoice &&
    !me?.badgeDraw?.length;
  const canPickDraft =
    !disabled &&
    view.status === 'active' &&
    game.phase === 'draft' &&
    game.myTurn &&
    !isMyPendingChoice;

  const inspect = (card: SeasonsCardView, x: number, y: number) => {
    setHovered(card);
    setHoverPos({
      x: Math.min(Math.max(12, x), Math.max(12, window.innerWidth - 430)),
      y: Math.min(Math.max(12, y - 80), Math.max(12, window.innerHeight - 580)),
    });
    setDetailOpen(true);
  };
  const leaveHover = () => setDetailOpen(false);
  const activate = (card: SeasonsCardView) => {
    if (!canPlay || card.lockedBy) return;
    if (card.activationErrors?.default) {
      send({ type: 'activate', cardUid: card.u });
      return;
    }
    if ([50, 80, 88].includes(card.i)) {
      setActionPayment([]);
      setActionStage({ kind: 'activate', card });
      return;
    }
    const options = abilityOptions(card.i);
    if (options.length > 1) setAbilityCard(card);
    else send({
      type: 'activate',
      cardUid: card.u,
      ...(options[0] ? { abilityKey: options[0].key } : {}),
    });
  };
  const summon = (card: SeasonsCardView, otus = false) => {
    if (!canPlay) return;
    if (card.summonError) {
      send({ type: otus ? 'summon-otus' : 'summon', cardUid: card.u });
      return;
    }
    const def = CARD_BY_ID.get(card.i);
    const cost = def ? { ...def.cost, ...def.costByPlayers?.[String(game.playerCount) as '2'] } : undefined;
    const energyCost = cost ? ELEMENTS.reduce((sum, element) => sum + cost[element], 0) : 0;
    const orb = !!def && def.points < 12 && me?.played.some((item) => item.i === 93 && !item.lockedBy);
    const hasChoice = !orb && (def?.costFlexible || (energyCost > 0 && (
      (winterStaff && (cost?.earth ?? 0) > 0) ||
      me?.played.some((item) => {
        if (item.lockedBy) return false;
        const abilities = CARD_BY_ID.get(item.i)?.effect?.abilities ?? [];
        return (energyCost > 1 && abilities.some((ability) => ability.kind === 'cost_reduction')) ||
          (abilities.some((ability) => ability.kind === 'reserve_slot') &&
            !abilities.some((ability) => ability.kind === 'sealed_energy') &&
            ELEMENTS.some((element) => (item.stored?.[element] ?? 0) > 0 && (cost?.[element] ?? 0) > 0));
      })
    )));
    if (!hasChoice) {
      send({ type: otus ? 'summon-otus' : 'summon', cardUid: card.u });
      return;
    }
    setActionPayment([]);
    setDiscountedElements([]);
    setDeclaredElements([]);
    setSummonStep(def?.costFlexible ? 'declare' : energyCost > 1 && me?.played.some((item) =>
      !item.lockedBy && CARD_BY_ID.get(item.i)?.effect?.abilities?.some((ability) => ability.kind === 'cost_reduction'))
      ? 'discount' : 'pay');
    setActionStage({ kind: 'summon', card, otus });
  };
  const finishSummonChoices = (discounts: Element[], declared = declaredElements) => {
    if (actionStage?.kind !== 'summon' || !me) return;
    const def = CARD_BY_ID.get(actionStage.card.i);
    if (!def) return;
    const printed = { ...def.cost, ...def.costByPlayers?.[String(game.playerCount) as '2'] };
    const remaining = Object.fromEntries(ELEMENTS.map((element) => [element,
      (def.costFlexible ? declared.filter((item) => item === element).length : printed[element]) -
        discounts.filter((item) => item === element).length])) as Record<Element, number>;
    const needsPaymentChoice = (winterStaff && remaining.earth > 0) || me.played.some((card) => {
      const abilities = CARD_BY_ID.get(card.i)?.effect?.abilities ?? [];
      return !card.lockedBy && abilities.some((ability) => ability.kind === 'reserve_slot') &&
        !abilities.some((ability) => ability.kind === 'sealed_energy') &&
        ELEMENTS.some((element) => remaining[element] > 0 && (card.stored?.[element] ?? 0) > 0);
    });
    if (needsPaymentChoice) { setSummonStep('pay'); return; }
    send({ type: actionStage.otus ? 'summon-otus' : 'summon', cardUid: actionStage.card.u,
      discountedElements: discounts, ...(def.costFlexible ? { paidElements: declared } : {}) });
    cancelAction();
  };
  const organize = (card: SeasonsCardView) => {
    if (!canOrganize) return;
    const serverPicked = me?.organizeYear1 ?? [];
    const current = organizePicked.filter((uid) => !serverPicked.includes(uid));
    const next = current.includes(card.u)
      ? current.filter((uid) => uid !== card.u)
      : [...current, card.u];
    if (next.length <= 3) setOrganizePicked(next);
  };
  const badgeAction = (type: BadgeType, dieId?: number) => {
    if (type === 4 ? !(game.pendingChoice?.key === 'die_draw_bonus' && isMyPendingChoice) : !canPlay) return;
    if (type === 3) {
      send({ type: 'use-badge', badgeType: type });
      return;
    }
    if (type === 2) {
      send({ type: 'use-badge', badgeType: 2 });
      return;
    }
    if (type === 4) {
      const drawDie = game.dice.find(
        (die) => die.pickedBy === me?.seat && die.rewards.card,
      );
      if (!drawDie) return;
      send({ type: 'use-badge', badgeType: 4, dieId: drawDie.id });
      return;
    }
    setActionPayment([]);
    setActionReceived([]);
    setActionStage({ kind: 'badge', type });
  };
  const paymentRequirement = (() => {
    if (!me) return null;
    if (!actionStage && isMyPendingChoice && game.pendingChoice) {
      const pending = game.pendingChoice;
      if (pending.kind === 'energy_swap' || pending.kind === 'energy_discard') {
        const amount = pending.kind === 'energy_swap'
          ? Number(pending.options.discardAmount ?? Number(pending.options.pool) - Number(pending.options.total))
          : Number(pending.options.amount);
        return { amount, maxAmount: amount, maxPerType: amount, reserveOnly: true,
          kind: 'any', title: '', hint: '' };
      }
      if (pending.kind === 'element_multi') {
        const amount = Number(pending.options.amount ?? 0);
        return { amount, maxAmount: amount, maxPerType: amount, reserveOnly: true, kind: 'any', title: '', hint: '' };
      }
      if (pending.key === 'mirror_of_seasons' && pending.options.step !== 'target') {
        return { amount: 1, maxAmount: me.crystals, maxPerType: me.crystals,
          perType: pending.options.step === 'amount' ? { [String(pending.options.source)]: me.crystals } : undefined,
          kind: 'same', title: '', hint: '' };
      }
    }
    if (!actionStage && isMyPendingChoice && (game.pendingChoice?.kind === 'element_pick' ||
      game.pendingChoice?.options.mode === 'pay')) {
      const amount = Number(game.pendingChoice.options.amount ?? 1);
      const flex = game.pendingChoice.options.flexible as { maxPerType: number } | undefined;
      return { amount, maxAmount: Number(game.pendingChoice.options.maxAmount ?? amount),
        maxPerType: flex?.maxPerType ?? amount,
        reserveOnly: game.pendingChoice.options.reserveOnly === true ||
          ['fairy_monolith_store', 'chalice_of_eternity_store'].includes(game.pendingChoice.key),
        perType: game.pendingChoice.options.maxPerElement as Partial<Record<Element, number>> | undefined,
        earthWild: winterStaff && game.pendingChoice.key === 'raven_payment',
        kind: game.pendingChoice.kind === 'element_pick' && !(winterStaff &&
          ['balance_of_ishtar', 'estorian_harp', 'jewel_of_the_ancients'].includes(game.pendingChoice.key)) ? 'same' : 'any',
        title: '', hint: '' };
    }
    if (!actionStage) return null;
    if (actionStage.kind === 'activate' || actionStage.kind === 'transmute') {
      const element = actionStage.kind === 'activate' ? actionStage.card.i === 88 ? 'air' : 'water' : undefined;
      return { amount: 1, maxAmount: 1, maxPerType: 1, perType: element ? { [element]: 1 } : undefined,
        earthWild: false,
        kind: 'fixed', title: actionStage.kind === 'transmute' ? '元素晶化'
          : `激活「${cardName(actionStage.card.i)}」`, hint: '' };
    }
    if (actionStage.kind === 'summon') {
      const def = CARD_BY_ID.get(actionStage.card.i);
      if (def?.costFlexible) {
        return {
          amount: Math.max(0, declaredElements.length - discountedElements.length),
          maxAmount: Math.max(0, declaredElements.length - discountedElements.length),
          maxPerType: def.costFlexible.maxPerType || 1,
          perType: Object.fromEntries(ELEMENTS.map((element) => [element,
            declaredElements.filter((item) => item === element).length - discountedElements.filter((item) => item === element).length])),
          kind: 'flex',
          title: `召唤「${cardName(actionStage.card.i)}」`,
          hint: `从储备中选择 ${def.costFlexible.min}~${Math.min(def.costFlexible.max || 4, ELEMENTS.length)} 种元素`,
        };
      }
      const printed = def ? { ...def.cost, ...def.costByPlayers?.[String(game.playerCount) as '2'] } : undefined;
      const cost = printed ? { ...printed, ...Object.fromEntries(ELEMENTS.map((element) =>
        [element, printed[element] - discountedElements.filter((item) => item === element).length])) } : undefined;
      const elements = ELEMENTS.flatMap((element) =>
        Array.from({ length: cost?.[element] ?? 0 }, () => element),
      );
      const crystal = cost?.crystal ?? 0;
      const amount = elements.length;
      return elements.length > 0 || crystal > 0
        ? {
            amount,
            maxAmount: amount,
            maxPerType: Math.max(1, ...ELEMENTS.map((element) => cost?.[element] ?? 0)),
            perType: cost,
            earthWild: winterStaff,
            kind: 'fixed',
            title: `召唤「${cardName(actionStage.card.i)}」`,
            hint: [
              elements.length > 0 ? `元素 ${amount} 个${amount < elements.length ? '（已减费）' : ''}` : '',
              crystal > 0 ? `水晶 ${crystal}` : '',
            ].filter(Boolean).join('，'),
          }
        : {
            amount: 0,
            maxAmount: 0,
            maxPerType: 0,
            kind: 'fixed',
            title: `召唤「${cardName(actionStage.card.i)}」`,
            hint: crystal > 0 ? `水晶 ${crystal}` : '无需支付',
          };
    }
    if (actionStage.kind === 'badge' && actionStage.type === 1) {
      return {
        amount: 2,
        maxAmount: 2,
        maxPerType: 2,
        kind: 'exchange',
        title: '徽章①：元素互换',
        hint: '选择要支付的 2 个储备元素',
      };
    }
    return null;
  })();
  const toggleActionPayment = (source: SeasonsElementSource) => {
    if (!paymentRequirement || !me) return;
    if (paymentRequirement.reserveOnly && source.source !== 'reserve') return;
    const index = actionPayment.findIndex(
      (item) => sourceKey(item) === sourceKey(source),
    );
    if (index >= 0) {
      setActionPayment((current) => current.filter((_, item) => item !== index));
      return;
    }
    if (
      actionPayment.length < paymentRequirement.maxAmount &&
      (paymentRequirement.kind !== 'same' || !actionPayment.length || source.element === actionPayment[0]!.element) &&
      (!['fairy_monolith_store', 'chalice_of_eternity_store'].includes(game.pendingChoice?.key ?? '') || source.source === 'reserve') &&
      (game.pendingChoice?.kind === 'energy_swap' ||
        sourceCount(me, source.element, actionPayment, source.cardUid ?? 0) > 0) &&
      (paymentRequirement.earthWild && paymentRequirement.perType
        ? ELEMENTS.reduce((sum, element) => sum + (element === 'earth'
          ? [...actionPayment, source].filter((item) => item.element === element).length
          : Math.max(0, [...actionPayment, source].filter((item) => item.element === element).length -
            (paymentRequirement.perType?.[element] ?? 0))), 0) <= (paymentRequirement.perType.earth ?? 0)
        : actionPayment.filter((item) => item.element === source.element).length <
          (paymentRequirement.perType ? paymentRequirement.perType[source.element] ?? 0 : paymentRequirement.maxPerType))
    ) {
      setActionPayment((current) => [...current, source]);
    }
  };
  const toggleActionReceived = (element: Element) => {
    setActionReceived((current) =>
      current.length < 2 ? [...current, element] : current,
    );
  };
  const cancelAction = () => {
    setBatchPick(null);
    setActionStage(null);
    setAbilityCard(null);
    setActionPayment([]);
    setActionReceived([]);
    setDiscountedElements([]);
    setDeclaredElements([]);
    setSummonStep('pay');
  };
  const confirmAction = () => {
    if (!actionStage) return;
    if (actionPayment.length < (paymentRequirement?.amount ?? 0)) return;
    if (actionStage.kind === 'activate') {
      send({ type: 'activate', cardUid: actionStage.card.u, paidSources: actionPayment });
      cancelAction();
      return;
    }
    if (actionStage.kind === 'transmute') {
      send({ type: 'transmute', element: winterStaff ? 'earth' : actionPayment[0]!.element, paidSources: actionPayment });
      cancelAction();
      return;
    }
    if (actionStage.kind === 'summon') {
      const def = CARD_BY_ID.get(actionStage.card.i);
      send({
        type: actionStage.otus ? 'summon-otus' : 'summon',
        cardUid: actionStage.card.u,
        discountedElements,
        ...(def?.costFlexible
          ? { paidSources: actionPayment, paidElements: declaredElements }
          : actionPayment.length > 0
            ? { paidSources: actionPayment }
            : {}),
      });
      cancelAction();
      return;
    }
    if (actionStage.kind === 'badge') {
      if (actionStage.type === 1) {
        if (actionReceived.length !== 2) return;
        send({
          type: 'use-badge',
          badgeType: 1,
           paidSources: actionPayment,
          fromElements: [actionPayment[0]!.element, actionPayment[1]!.element],
          toElements: [actionReceived[0]!, actionReceived[1]!],
        });
      } else if (actionStage.type === 3) {
        send({ type: 'use-badge', badgeType: 3 });
      }
    }
    cancelAction();
  };

  useEffect(() => {
    setOrganizePicked([]);
  }, [game.draftRound, game.phase, game.month]);
  useEffect(() => {
    setActionPayment([]);
    setActionReceived([]);
    setActionStage(null);
    setAbilityCard(null);
  }, [game.month, game.turnOwner, game.pendingChoice?.kind, game.pendingChoice?.key,
    JSON.stringify(game.pendingChoice?.options)]);
  useEffect(() => {
    setDraftKeep(null);
    if (game.pendingChoice?.key !== 'die_draw' || game.pendingChoice.choosingSeat !== mySeat) {
      setDrawDecision(null);
      return;
    }
    const cards = Array.isArray(game.pendingChoice.options.cards)
      ? (game.pendingChoice.options.cards as SeasonsCardView[])
      : [];
    if (cards.length === 1) setDraftKeep(cards[0]);
    setDrawDecision({
      cards,
      keep: typeof game.pendingChoice.options.keep === 'number'
        ? game.pendingChoice.options.keep
        : 1,
      titled: game.pendingChoice.options.title as string,
    });
  }, [game.pendingChoice, mySeat]);
  useEffect(() => {
    if (!detailOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDetailOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [detailOpen]);

  const organizedYear1 = game.phase === 'organize' ? me?.organizeYear1 ?? [] : [];
  const organizedYear2 = game.phase === 'organize' ? me?.organizeYear2 ?? [] : [];
  const organized = [...organizedYear1, ...organizedYear2];
  const visibleDrafted =
    game.phase === 'organize' ? me?.organizeRemaining ?? [] : me?.drafted ?? [];
  const handCards =
    (game.phase === 'draft'
      ? me?.draftHand
      : game.phase === 'organize'
        ? visibleDrafted
         : me?.hand) ?? [];
  const sortedHand = handCards.filter((card) => game.phase !== 'play' || handFilter === 'all' ||
    CARD_BY_ID.get(card.i)?.type === handFilter).sort((a, b) => {
    if (handSort === 'default' || game.phase !== 'play') return 0;
    const ac = CARD_BY_ID.get(a.i)!; const bc = CARD_BY_ID.get(b.i)!;
    const total = (cost: typeof ac.cost) => ELEMENTS.reduce((sum, element) => sum + cost[element], 0);
    return (handSort === 'type' ? ac.type.localeCompare(bc.type) : 0) ||
      total(ac.cost) - total(bc.cost) || ac.cost.crystal - bc.cost.crystal;
  });
  const handStyle = {
    '--ss-hand-count': String(Math.max(1, Math.min(10, handCards.length))),
  } as CSSProperties;
  const fullArt = hovered ? cardFullArt(hovered.i) ?? cardArt(hovered.i) : undefined;
  const wheelIndex = ((game.month % 12) + 12) % 12;
  const [markerX, markerY] = MONTH_PLACEMENT[wheelIndex] ?? MONTH_PLACEMENT[0];
  const markerStyle = {
    left: `${(markerX / 400) * 100}%`,
    top: `${(markerY / 400) * 100}%`,
  };
  const yearMarker = YEAR_PLACEMENT[Math.min(2, Math.max(0, game.year - 1))] ?? YEAR_PLACEMENT[0];
  const yearStyle = {
    left: `${((yearMarker.x - yearMarker.size / 2) / 400) * 100}%`,
    top: `${((yearMarker.y - yearMarker.size / 2) / 400) * 100}%`,
    width: `${(yearMarker.size / 400) * 100}%`,
  };
  const myReserve = me ? energySlots(me) : [];
  const handDiscount = actionStage?.kind === 'summon' && me
    ? me.played.reduce((sum, card) => sum + (card.lockedBy ? 0 : CARD_BY_ID.get(card.i)?.effect?.abilities
      ?.filter((ability) => ability.kind === 'cost_reduction').reduce((n, ability) => n + (ability.amount ?? 0), 0) ?? 0), 0) : 0;
  const summonDef = actionStage?.kind === 'summon' ? CARD_BY_ID.get(actionStage.card.i) : undefined;
  const summonCost = summonDef ? { ...summonDef.cost, ...summonDef.costByPlayers?.[String(game.playerCount) as '2'] } : undefined;
  const declaredCost = summonDef?.costFlexible ? declaredElements : ELEMENTS.flatMap((element) =>
    Array.from({ length: summonCost?.[element] ?? 0 }, () => element));
  const discountCount = Math.min(handDiscount, Math.max(0, declaredCost.length - 1));
  const discountOptions = declaredCost.filter((element, index) =>
    declaredCost.slice(0, index + 1).filter((item) => item === element).length >
    discountedElements.filter((item) => item === element).length);
  const choosingSummon = actionStage?.kind === 'summon' && summonStep !== 'pay';
  const actionReady =
    !!actionStage &&
    !!paymentRequirement &&
    actionPayment.length >= paymentRequirement.amount &&
    !choosingSummon &&
    (actionStage.kind !== 'badge' || actionStage.type !== 1 || actionReceived.length === 2);
  const paymentPlayer = me && game.pendingChoice?.kind === 'energy_swap' && isMyPendingChoice
    ? { ...me, energies: Object.fromEntries(ELEMENTS.map((element) =>
      [element, Number((game.pendingChoice!.options.current as Partial<Record<Element, number>>)?.[element] ?? me.energies[element]) +
        Number((game.pendingChoice!.options.incoming as Partial<Record<Element, number>>)?.[element] ?? 0)])) as Record<Element, number> }
    : me;
  const batchBonus = me ? me.transmuteBonus + me.played.reduce((sum, card) => sum +
    (card.lockedBy ? 0 : CARD_BY_ID.get(card.i)?.effect?.abilities?.filter((ability) =>
      ability.kind === 'transmute_bonus').reduce((n, ability) => n + (ability.amount ?? 0), 0) ?? 0), 0) : 0;
  const batchValue = (element: Element) => (game.transmuteValues.find((item) =>
    item.element === (winterStaff && batchAsEarth ? 'earth' : element))?.value ?? 0) + batchBonus;

  const actionBar = (<fieldset className="ss-opbar" disabled={replaying}>
            {choosingSummon && actionStage?.kind === 'summon' ? (
              <div className="ss-summon-choice">
                <img className="ss-summon-reference" src={cardArt(actionStage.card.i)} alt={cardName(actionStage.card.i)} />
                <div className="ss-summon-options">
                  <b>{summonStep === 'declare' ? `声明「${cardName(actionStage.card.i)}」的元素费用`
                    : `财富之手 ${discountedElements.length + 1}：选择减免一个元素`}</b>
                  {discountedElements.length > 0 && <span className="ss-choice-row">已减免：
                    {discountedElements.map((element, index) => <img key={index} className="ss-op-element"
                      src={elementArt(element)} alt={ELEMENT_NAME[element]} />)}</span>}
                  <div className="ss-choice-row">
                    {(summonStep === 'declare' ? ELEMENTS : [...new Set(discountOptions)]).map((element) =>
                      <button type="button" className="ss-slot" key={element}
                        aria-label={summonStep === 'declare' ? `声明${ELEMENT_NAME[element]}` : `减免${ELEMENT_NAME[element]}`}
                        aria-pressed={summonStep === 'declare' && declaredElements.includes(element)}
                        onClick={() => {
                          if (summonStep === 'declare') setDeclaredElements((current) => current.includes(element)
                            ? current.filter((item) => item !== element) : [...current, element]);
                          else {
                            const next = [...discountedElements, element];
                            setDiscountedElements(next);
                            if (next.length === discountCount) finishSummonChoices(next);
                          }
                        }}><img src={elementArt(element)} alt={ELEMENT_NAME[element]} /></button>)}
                  </div>
                  {summonStep === 'declare' && <button type="button" className="ss-op-action ss-op-primary"
                    disabled={declaredElements.length < (summonDef?.costFlexible?.min ?? 1) ||
                      declaredElements.length > (summonDef?.costFlexible?.max || 4)}
                    onClick={() => discountCount > 0 ? setSummonStep('discount') : finishSummonChoices([])}>确认声明</button>}
                  <button type="button" className="ss-op-action" onClick={cancelAction}>取消</button>
                </div>
              </div>
            ) : actionStage && paymentRequirement ? (
              <>
                <b className="ss-op-prompt">{paymentRequirement.title}</b>
                {me && <ReserveBank player={me} selected={actionPayment} paying compact
                  onSelect={toggleActionPayment} reserveOnly={!!paymentRequirement.reserveOnly} />}
                <span className="ss-op-label">
                  已选 {actionPayment.length} / {paymentRequirement.amount}
                </span>
                {actionPayment.map((source, index) => (
                  <img
                    className="ss-op-element"
                    key={`paid-${index}`}
                    src={elementArt(source.element)}
                    alt={ELEMENT_NAME[source.element]}
                  />
                ))}
                {paymentRequirement.earthWild && <small className="ss-op-label">可将所选任意元素视为土支付</small>}
                {actionStage.kind === 'badge' && actionStage.type === 1 && (
                  <>
                    <span className="ss-op-label">获得</span>
                    <ElementAllocation amount={2} value={Object.fromEntries(ELEMENTS.map((element) =>
                      [element, actionReceived.filter((item) => item === element).length]))}
                      onChange={(alloc) => setActionReceived(ELEMENTS.flatMap((element) =>
                        Array.from({ length: alloc[element] }, () => element)))} />
                  </>
                )}
                <button
                  type="button"
                  className="ss-op-action ss-op-primary"
                  disabled={!actionReady}
                  onClick={confirmAction}
                >
                  确认
                </button>
                <button type="button" className="ss-op-action" onClick={cancelAction}>
                  取消
                </button>
                <small className="ss-op-label">{paymentRequirement.hint}</small>
              </>
             ) : abilityCard ? (
               <AbilityPicker card={abilityCard} onCancel={() => setAbilityCard(null)}
                 onPick={(abilityKey) => { send({ type: 'activate', cardUid: abilityCard.u, abilityKey }); setAbilityCard(null); }} />
             ) : game.pendingChoice?.choosingSeat === mySeat ? (
              game.pendingChoice.key === 'die_draw'
                ? <b className="ss-op-prompt">骰面抽牌</b>
                  : <ChoiceModal key={`${game.pendingChoice.kind}:${game.pendingChoice.key}:${JSON.stringify(game.pendingChoice.options)}`}
                      game={game} mySeat={mySeat!} onSend={send}
                     paidSources={actionPayment} payTokens={!!paymentRequirement}
                     onSource={toggleActionPayment} paymentPlayer={paymentPlayer ?? undefined}
                     reserveOnly={!!paymentRequirement?.reserveOnly} />
            ) : game.phase === 'play' ? (
              <>
                {batchPick && me && (
                  <div className="ss-batch-mask">
                  <div className="ss-batch-panel" role="dialog" aria-label="晶化能量">
                    <h4>晶化能量</h4>
                    <ReserveBank player={me} selected={batchPick} paying compact onSelect={(source) =>
                      setBatchPick(batchPick.some((item) => sourceKey(item) === sourceKey(source))
                        ? batchPick.filter((item) => sourceKey(item) !== sourceKey(source)) : [...batchPick, source])} />
                    {winterStaff && <label><input type="checkbox" checked={batchAsEarth}
                      onChange={(event) => setBatchAsEarth(event.target.checked)} />视为土元素</label>}
                    <b className="ss-batch-total">
                      共 {me.played.some((card) => card.i === 88 && !card.lockedBy) ? 0 :
                        batchPick.reduce((sum, source) => sum + batchValue(source.element), 0)} 水晶
                    </b>
                    <button type="button" className="ss-op-action ss-op-primary"
                      disabled={!batchPick.length}
                      onClick={() => {
                        const elements = ELEMENTS.map((element) => ({ element,
                          count: batchPick.filter((source) => (winterStaff && batchAsEarth ? 'earth' : source.element) === element).length }))
                          .filter((entry) => entry.count > 0);
                        send({ type: 'transmute-batch', elements, paidSources: batchPick });
                        setBatchPick(null);
                      }}>确认晶化</button>
                    <button type="button" className="ss-op-action" onClick={() => setBatchPick(null)}>取消</button>
                  </div>
                  </div>
                )}
                {me?.canTransmute && (
                  <span className="ss-op-label">
                    元素晶化{me.transmuteBonus ? `（徽章每枚 +${me.transmuteBonus}）` : ''}
                  </span>
                )}
                {me?.canTransmute && <button type="button" className="ss-op-action" disabled={!canPlay}
                  onClick={() => { setBatchPick([]); setBatchAsEarth(false); }}>晶化</button>}
                {me?.canTransmute && <span className="ss-transmute-rates">{game.transmuteValues.map(({ element, value }) =>
                  <span key={element}><img src={elementArt(element)} alt={ELEMENT_NAME[element]} />{value}</span>)}</span>}
                {me?.canTransmute && <span className="ss-op-divider" />}
              </>
            ) : (
              <b>
                {game.phase === 'draft'
                  ? `轮抽 · 第 ${game.draftRound + 1} / 9 轮`
                  : game.phase === 'organize'
                    ? `组牌 · 剩余 ${handCards.length} 张`
                    : game.phase === 'ended'
                      ? '对局结束'
                      : ''}
              </b>
            )}
            {game.phase === 'play' && <>
              <button type="button" className="ss-op-action ss-op-primary" disabled={!canPlay}
                onClick={() => send({ type: 'end-turn' })}>结束回合</button>
              <button type="button" className="ss-op-action ss-undo" disabled={!game.canUndo || disabled}
                title="撤回上一步主动操作" onClick={() => {
                  setActionStage(null); setActionPayment([]); setActionReceived([]);
                  setAbilityCard(null); setBatchPick(null); setDraftKeep(null);
                  send({ type: 'undo' });
                }}><Undo2 size={16} />撤回</button>
            </>}
          </fieldset>);
  return (
    <CardInspection inspect={(id, anchor) => inspect({ i: id, u: -id }, anchor.x, anchor.y)}>
    <div
      className="ss-shell"
      style={{
        ...(boardArt ? { '--ss-board': `url("${boardArt}")` } : {}),
        ...(yearIcons ? { '--ss-year-image': `url("${yearIcons}")` } : {}),
      } as CSSProperties}
    >
      <div className={`ss-stage ss-size-${cardSize}`}>
        <main
          className="ss-table"
          style={{
            ...(boardArt ? { '--ss-board': `url("${boardArt}")` } : {}),
            ...(yearIcons ? { '--ss-year-image': `url("${yearIcons}")` } : {}),
          } as CSSProperties}
        >
          <div className="ss-table-top">
            <section className="ss-wheel" aria-label="季节轮">
              <img src={tableArt('season-wheel')} alt="" draggable={false} />
              <span className="ss-month-cube" style={markerStyle} title={`第 ${game.month + 1} 月`} />
              <span
                className={`ss-year-highlight ss-year-highlight-${game.year}`}
                style={yearStyle}
                aria-label={`第 ${game.year} 年`}
              />
            </section>
            <section className="ss-center">
              {replayControls}
              <div className="ss-table-status"><strong>四季物语</strong>
                <span>{game.phase === 'ended' ? '对局结束' : game.phase === 'play'
                  ? `第 ${game.year} 年 · ${game.season?.name ?? ''}` : game.phase === 'draft' ? '轮抽' : '组牌'}</span>
                {game.phase === 'ended' && game.result && <button type="button"
                  className="ss-op-action" onClick={() => setFinalScores(true)}>终局结算</button>}
                <span>牌堆 {game.deckCount}</span>
                <span>弃牌 {game.discardCount}</span>
                {game.phase === 'play' && game.turnOwner === null && game.currentPicker !== null ? (
                  <strong className={`ss-wait-banner${canPickDie ? ' ss-my-turn-banner' : ''}`}>
                    {canPickDie
                      ? '到你选择季节骰子'
                      : `等待 ${seatLabel(game.currentPicker)} 选择季节骰子`}
                  </strong>
                ) : game.myTurn ? (
                  <strong className="ss-wait-banner ss-my-turn-banner">
                    {game.pendingChoice
                      ? '轮到你 · 请完成选择'
                      : game.phase === 'draft'
                        ? '轮到你 · 请选牌'
                        : game.phase === 'organize'
                          ? '轮到你 · 请组牌'
                          : '轮到你行动'}
                  </strong>
                ) : waitingSeat !== null ? (
                  <strong className="ss-wait-banner">等待 {seatLabel(waitingSeat)}{game.pendingChoice ? ' 完成选择' : ' 行动'}</strong>
                ) : null}
                {mySeat === null && <label><input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />跟随当前玩家</label>}

                <button
                  type="button"
                  className="ss-feedback-button"
                  aria-label="Bug/建议反馈入口"
                  title="Bug/建议反馈入口"
                  onClick={() => setFeedback(true)}
                >
                  ✉ Bug/建议
                </button>
                <button type="button" className="ss-icon-button" aria-label="术语与骰面图例" title="术语与骰面图例" onClick={() => setGlossary(true)}>?</button>
                <button type="button" className="ss-icon-button" aria-label="战况对比" title="战况对比" onClick={() => setScores((value) => !value)}>战况</button>
                <span className="ss-size-switch" role="group" aria-label="卡图大小">
                  {(['small', 'medium', 'large'] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={`ss-size-button${cardSize === size ? ' ss-size-active' : ''}`}
                      aria-pressed={cardSize === size}
                      onClick={() => changeCardSize(size)}
                    >
                      {size === 'small' ? '小' : size === 'medium' ? '中' : '大'}
                    </button>
                  ))}
                </span>
              </div>
              <section className="ss-dice-panel" aria-label={game.phase === 'play' || game.phase === 'ended' ? '季节骰' : '轮抽候选'}>
                {game.phase === 'play' || game.phase === 'ended' ? (
                  game.dice.map((die, index) => {
                    const art = dieArt(die.letter, die.id, die.face);
                    const pickable = canPickDie && die.pickedBy === null;
                    return (
                      <button
                        type="button"
                        key={die.id}
                        className={`ss-die ss-die-${die.letter}${die.pickedBy !== null ? ' ss-die-picked' : ''}`}
                        aria-disabled={!pickable}
                        onClick={() => pickable && send({ type: 'draft-dice', dieIndex: index })}
                        onContextMenu={(event) => { event.preventDefault(); setReferenceDie(die); }}
                        aria-label={
                          die.rewards.summon
                            ? '召唤等级 +1 骰子'
                            : die.rewards.card
                              ? '抽牌骰子'
                              : `骰子 ${die.letter.toUpperCase()}`
                        }
                      >
                        {art ? (
                          <img src={art} alt="" draggable={false} />
                        ) : (
                          <span className="ss-die-fallback">
                            {die.rewards.summon ? (
                              <b aria-label="召唤等级 +1">✦+1</b>
                            ) : die.rewards.card ? (
                              <b aria-label="抽牌">▣</b>
                            ) : (
                              ELEMENTS.filter((element) => (die.rewards[element] ?? 0) > 0).map(
                                (element) => (
                                  <img
                                    key={element}
                                    src={elementArt(element)}
                                    alt={ELEMENT_NAME[element]}
                                    draggable={false}
                                  />
                                ),
                              )
                            )}
                          </span>
                        )}
                        {die.pickedBy !== null && (
                          <span className="ss-die-picked-mark" aria-hidden>
                            已选
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <>
                    {visibleDrafted.map((card) => (
                      <div className="ss-picked-card" key={card.u}>
                        <CardFace card={card} disabled onInspect={inspect} />
                      </div>
                    ))}
                    {!visibleDrafted.length && (
                      <span className="ss-empty-copy">
                        {game.phase === 'draft' ? `已选 ${visibleDrafted.length} 张 · 等待其他玩家` : '组牌'}
                      </span>
                    )}
                  </>
                )}
              </section>

              {(game.otusPool?.length ?? 0) > 0 && <div className="ss-otus-pool" aria-label="猫头鹰的神谕中央牌">
                {game.otusPool!.map((card) => <TableCard key={card.u} card={card}
                  disabled={!canPlay || (game.otusUsedThisRound?.[mySeat!] ?? 0) > 0}
                  onClick={() => summon(card, true)} />)}
              </div>}
            </section>

          </div>
          <section className="ss-hand" aria-label="手牌">
                <header>
                  <b>{game.phase === 'draft' ? '轮抽手牌' : game.phase === 'organize' ? '组牌' : '你的手牌'}</b>
                  <small>
                    {game.pendingChoice?.key === 'die_draw'
                      ? `抽牌候选 ${drawDecision?.cards.length ?? 0} 张`
                      : `手牌 ${handCards.length}`}
                  </small>
                  {game.phase === 'play' && <select aria-label="手牌类型" value={handFilter} onChange={(event) => setHandFilter(event.target.value)}>
                    <option value="all">全部类型</option><option value="magic_item">魔器</option><option value="familiar">神仆</option>
                  </select>}
                  {game.phase === 'play' && <select aria-label="手牌排序" value={handSort} onChange={(event) => setHandSort(event.target.value)}>
                    <option value="default">原始顺序</option><option value="cost">按费用</option><option value="type">按类型</option>
                  </select>}
                </header>
                <div className="ss-hand-track" style={handStyle}>
                   {game.pendingChoice?.key === 'die_draw' && <div className="ss-draw-candidates">
                     {(drawDecision?.cards ?? []).map((card) => (
                      <CardFace
                        key={`draw-${card.u}`}
                        card={card}
                        selected={draftKeep?.u === card.u}
                        disabled={!isMyPendingChoice}
                        onClick={() => isMyPendingChoice && setDraftKeep(card)}
                        onInspect={inspect}
                      />
                     ))}</div>}
                  {sortedHand.map((card) => {
                    const canChooseHand =
                      me?.badgeDraw || game.pendingChoice?.key === 'die_draw'
                        ? false
                        : game.phase === 'draft'
                          ? canPickDraft
                          : game.phase === 'organize'
                            ? canOrganize
                            : canPlay;
                    return (
                      <CardFace
                        key={card.u}
                        card={card}
                        selected={
                          game.pendingChoice?.key === 'die_draw' ? false : organizePicked.includes(card.u)
                        }
                        disabled={!canChooseHand}
                        onClick={canChooseHand
                          ? () => {
                              if (game.phase === 'draft') send({ type: 'draft-pick', cardUid: card.u });
                              else if (game.phase === 'organize') organize(card);
                              else summon(card);
                            }
                          : undefined}
                        onInspect={inspect}
                      />
                    );
                  })}
                </div>
                 {game.phase === 'organize' && me && <div className="ss-organize-preview">
                   <div className="ss-organize-controls">
                     <b>第 {(me.organizeYear1?.length ?? 0) === 3 ? 2 : 1} 年 · 已选 {organizePicked.length}/3</b>
                     <button type="button" className="ss-button" disabled={!canOrganize || organizePicked.length !== 3}
                       onClick={() => { send({ type: 'organize', cardUids: organizePicked as [number, number, number] }); setOrganizePicked([]); }}>确认分组</button>
                     <button type="button" className="ss-button" disabled={!canOrganize}
                       onClick={() => { setOrganizePicked([]); send({ type: 'organize-reset' }); }}>重置</button>
                   </div>
                   {[organizedYear1, organizedYear2, (me.organizeYear2?.length ?? 0) === 3 ? visibleDrafted.map((card) => card.u) : []].map((uids, index) =>
                     <div className="ss-year-preview" key={index}><b>{['I', 'II', 'III'][index]}</b>
                       {uids.map((uid) => <TableCard key={uid} card={me.drafted?.find((card) => card.u === uid) ?? { u: uid, i: 0 }} disabled />)}
                     </div>)}
                 </div>}
                 {(drawDecision || me?.badgeDraw) && (
                  <div className="ss-keep-actions" role="group" aria-label="选择保留的抽牌">
                    <button
                      type="button"
                      className="ss-op-action ss-op-primary"
                      disabled={!draftKeep || !(drawDecision?.cards ?? me?.badgeDraw ?? []).some((card) => card.u === draftKeep.u)}
                      onClick={() => {
                        if (!draftKeep) return;
                        if (me?.badgeDraw) {
                          send({ type: 'badge-keep', cardUid: draftKeep.u });
                        } else if (game.pendingChoice?.key === 'die_draw') {
                          send({
                            type: 'resolve-choice',
                            choice: [draftKeep.u],
                          });
                        }
                        setDrawDecision(null);
                        setDraftKeep(null);
                      }}
                    >
                      保留
                    </button>
                    {game.pendingChoice?.key === 'die_draw' && !game.pendingChoice.options.mandatoryKeep && (
                      <button
                        type="button"
                        className="ss-op-action"
                        onClick={() => {
                          cancelAction();
                          setDrawDecision(null);
                          setDraftKeep(null);
                          send({ type: 'resolve-choice', choice: [] });
                        }}
                      >
                        弃置
                      </button>
                    )}
                  </div>
                )}
              </section>
<div className="ss-player-board">
            {[...game.players]
              .sort((left, right) => Number(right.seat === mySeat) - Number(left.seat === mySeat))
              .map((player) => (
              <section
                className={`ss-player-row${player.seat === mySeat ? ' ss-player-row-me' : ''}`}
                data-player-seat={player.seat}
                key={player.seat}
              >
                <PlayerIdentity
                  player={player}
                  finalScore={game.result?.players.find((score) => score.seat === player.seat)}
                  name={playerName(view, player.seat)}
                  isMe={player.seat === mySeat}
                  isFirst={game.startPlayer === player.seat}
                  seat={player.seat}
                   canAct={player.seat === mySeat && canPlay}
                    drawUpgrade={player.seat === mySeat && game.pendingChoice?.key === 'die_draw_bonus' && isMyPendingChoice &&
                      game.dice.some((die) => die.pickedBy === mySeat && die.rewards.card)}
                  selectedDice={game.phase === 'play'
                    ? game.dice.filter((die) => die.pickedBy === player.seat)
                    : []}
                  onBadge={badgeAction}
                  onInspect={inspect}
                  onSend={send}
                  payment={player.seat === mySeat ? actionPayment : []}
                   paying={player.seat === mySeat && !!paymentRequirement}
                  onSource={toggleActionPayment}
                  reserveOnly={!!paymentRequirement?.reserveOnly ||
                    ['fairy_monolith_store', 'chalice_of_eternity_store'].includes(game.pendingChoice?.key ?? '')}
                />
                <div className="ss-player-field">
                   {player.seat === mySeat ? actionBar : null}
                 <div className="ss-summon-slots" aria-label={`${playerName(view, player.seat)} 的场牌，每行最多 10 张`}>
                  {player.played.length === 0 && player.gauge === 0 && (
                    <span className="ss-field-empty">尚未召唤</span>
                  )}
                  {player.played.map((card) => (
                    <div className="ss-summon-slot ss-summon-filled" key={card.u}>
                      <CardFace
                        card={card}
                        reserve={card.stored}
                        disabled={player.seat !== mySeat || !canPlay || !isActivatable(card.i) || card.used || !!card.lockedBy}
                        onClick={player.seat === mySeat && canPlay && isActivatable(card.i) && !card.used && !card.lockedBy
                          ? () => activate(card)
                          : undefined}
                        onInspect={inspect}
                      />
                    </div>
                  ))}
                  {Array.from(
                    { length: Math.max(0, player.gauge - player.played.length) },
                    (_, index) => (
                      <span className="ss-summon-slot" key={`empty-${index}`} aria-label="空召唤位" />
                    ),
                  )}
                </div>
                </div>
              </section>
              ))}
          </div>
        </main>
        <LogPanel game={game} formatMessage={logText} />
      </div>
      {detailOpen && hovered && (
        <InspectionDetail cardId={hovered.i} anchor={hoverPos} onClose={closeDetail} />
      )}
      {game.phase === 'ended' && game.result && finalScores && (
        <FinalScoreDialog game={game} mySeat={mySeat} nameOf={(seat) => playerName(view, seat)} onClose={closeFinalScores} />
      )}
      {scores && <ScoreBoard game={game} mySeat={mySeat} nameOf={(seat) => playerName(view, seat)} onClose={() => setScores(false)} />}
      {glossary && <Glossary onClose={() => setGlossary(false)} />}
      {referenceDie && <DiceReference die={referenceDie} onClose={() => setReferenceDie(null)} />}
      {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
      {me && me.badgeDraw && me.badgeDraw.length > 0 && (
        <div className="ss-modal-backdrop" role="presentation">
          <div className="ss-modal" role="dialog" aria-modal="true">
            <h3>选择保留的牌</h3>
            <div className="ss-badge-keep-row">
              {me.badgeDraw.map((card) => (
                <CardFace
                  key={card.u}
                  card={card}
                  onClick={() => send({ type: 'badge-keep', cardUid: card.u })}
                  onInspect={inspect}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
    </CardInspection>
  );
}

const BADGE_PENALTY = [0, 5, 12, 20] as const;

/** 战况对比浮窗（反馈 #8）：双方水晶/等级/手牌/徽章/卡分/估算总分。 */
function ScoreBoard({ game, mySeat, nameOf, onClose }: {
  game: SeasonsGameView;
  mySeat: number | null;
  nameOf: (seat: number) => string;
  onClose: () => void;
}) {
  const rows = [...game.players]
    .map((player) => {
      const cardPoints = player.played.reduce(
        (sum, card) => sum + (CARD_BY_ID.get(card.printedId ?? card.i)?.points ?? 0), 0);
      const penalty = BADGE_PENALTY[Math.min(3, player.badgesUsed)] ?? 0;
      const finalScore = game.result?.players.find((score) => score.seat === player.seat);
      const crystals = player.crystals + (finalScore?.effectPoints ?? 0);
      const estimate = finalScore?.score ?? (crystals + cardPoints - player.handCount * 5 - penalty);
      return { player, cardPoints, penalty, crystals, estimate };
    })
    .sort((left, right) => right.estimate - left.estimate);
  return (
    <div className="ss-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="ss-modal ss-score-board" role="dialog" aria-modal="true" aria-label="战况对比"
        onClick={(event) => event.stopPropagation()}>
        <h3>战况对比 <small>{game.result?.players.length ? '已计入终局卡牌效果' : '估算分不含卡牌特殊计分'}</small></h3>
        <table>
          <thead>
            <tr><th>玩家</th><th>水晶</th><th>等级</th><th>手牌</th><th>徽章</th><th>卡分</th><th>{game.result?.players.length ? '总分' : '估算'}</th></tr>
          </thead>
          <tbody>
            {rows.map(({ player, cardPoints, penalty, crystals, estimate }) => (
              <tr key={player.seat} className={player.seat === mySeat ? 'ss-score-me' : undefined}>
                <th scope="row">{nameOf(player.seat)}{player.seat === mySeat ? '（你）' : ''}</th>
                <td>{crystals}</td>
                <td>{player.gauge}</td>
                <td>{player.handCount}<small> -{player.handCount * 5}</small></td>
                <td>{player.badgesUsed}<small> -{penalty}</small></td>
                <td>{cardPoints}</td>
                <td className="ss-score-total">{estimate}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="ss-op-action" onClick={onClose}>关闭</button>
      </div>
    </div>
  );
}
