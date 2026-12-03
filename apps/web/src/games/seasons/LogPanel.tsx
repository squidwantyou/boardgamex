import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Element, SeasonsGameView } from '@bgx/protocol/games/seasons';
import { elementArt } from './art';

const ELEMENT_BY_NAME: Record<string, Element> = { 水: 'water', 风: 'air', 火: 'fire', 土: 'earth' };
const renderedMessages = new Map<string, ReactNode>();
type LogEntry = SeasonsGameView['log'][number];
const renderedEntries = new WeakMap<LogEntry, {
  message: string; value: number; type: string; node: ReactNode;
}>();
const stableRows = new Map<string, ReactNode>();

function messageWithElements(message: string) {
  const cached = renderedMessages.get(message);
  if (cached !== undefined) return cached;
  // Quoted card names must never be interpreted as resource icons.
  const parts = message.split(/(「[^」]*」|\{\{(?:water|air|fire|earth)\}\}|[水风火土](?:元素|能量)|[水风火土](?=[×+、→]|$)|(?<=\d(?: 个)?)[水风火土](?!晶)|(?<=[、+→]\s*)[水风火土](?!晶))/u);
  const rendered = parts.map((part, index) => {
      const element = part.startsWith('{{') ? part.slice(2, -2) as Element
        : !part.startsWith('「') ? ELEMENT_BY_NAME[part[0]] : undefined;
      const isToken = /^{{|^[水风火土](?:元素|能量)?$/.test(part);
      return element && isToken ? <img key={index} className="ss-log-element" src={elementArt(element)}
        alt={part.replace(/[{}]/g, '')} title={part} /> : part;
    });
  // Old log entries are immutable; avoid parsing all historical tokens after every action.
  if (renderedMessages.size >= 2048) renderedMessages.delete(renderedMessages.keys().next().value!);
  renderedMessages.set(message, rendered);
  return rendered;
}

function logRow(entry: LogEntry, index: number, message: string) {
  const value = entry.seq ?? index + 1;
  const cacheKey = `${value}:${entry.resolution?.action ?? ''}:${entry.t}:${message}`;
  const stable = stableRows.get(cacheKey);
  if (stable) return stable;
  const cached = renderedEntries.get(entry);
  if (cached?.message === message && cached.value === value && cached.type === entry.t) return cached.node;
  const node = <li key={`${value}:${entry.resolution?.action ?? ''}:${entry.msg}`}
    data-log-seq={value} value={value} className={`ss-log-${entry.t}`}>
    {messageWithElements(message)}
  </li>;
  // Weak keys release completed games; names are checked before reusing a row across views.
  renderedEntries.set(entry, { message, value, type: entry.t, node });
  if (stableRows.size >= 4096) stableRows.delete(stableRows.keys().next().value!);
  stableRows.set(cacheKey, node);
  return node;
}

export function LogPanel({ game, formatMessage = (message) => message }: {
  game: SeasonsGameView; formatMessage?: (message: string) => string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const anchor = useRef<{ seq: string; offset: number; top: number } | null>(null);
  const capture = () => {
    const element = list.current?.closest<HTMLElement>('.ss-log');
    if (!element) return;
    const box = element.getBoundingClientRect();
    const row = Array.from(element.querySelectorAll<HTMLElement>('[data-log-seq]'))
      .find((child) => child.getBoundingClientRect().bottom > box.top);
    anchor.current = row ? { seq: row.dataset.logSeq!, offset: row.getBoundingClientRect().top - box.top,
      top: element.scrollTop } : null;
  };
  useLayoutEffect(() => {
    const element = list.current?.closest<HTMLElement>('.ss-log');
    if (!element) return;
    const saved = anchor.current;
    if (saved?.top) {
      const kept = element.querySelector<HTMLElement>(`[data-log-seq="${saved.seq}"]`);
      element.scrollTop = kept ? element.scrollTop +
        kept.getBoundingClientRect().top - element.getBoundingClientRect().top - saved.offset : saved.top;
    }
    capture();
  }, [game.log]);
  return <section className="ss-log" onScroll={capture}>
    <div className="ss-log-head"><h3>对局记录</h3></div>
    <ol className="ss-log-full" ref={list}>
      {game.log.map((entry, index) => logRow(entry, index, formatMessage(entry.msg))).reverse()}
    </ol>
  </section>;
}
