import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { ChatMessage } from '@bgx/protocol';
import { clock, hueOf } from '../lib/format';

interface ChatProps {
  messages: ChatMessage[];
  meId: string | null;
  onSend: (text: string) => boolean;
  disabled?: boolean;
  /** 半展开模式下隐藏标题栏、压缩气泡，只留消息流与输入。 */
  compact?: boolean;
}

/** 聊天输入框的快速表情：常用 emoji。 */
const EMOJI = [
  '😀', '😄', '😆', '😂', '🤣', '🙂', '😉', '😊', '😍', '😘',
  '😜', '🤪', '😎', '🤔', '😮', '😢', '😭', '😡', '🥺', '😴',
  '🤯', '🙌', '👏', '👍', '👎', '🙏', '💪', '🎉', '🔥', '✨',
  '🌙', '🍀', '🎲', '🃏', '☕', '🍵', '❤️', '💔', '⭐', '🌊',
];

/** 常用颜文字（等宽排版，避免换行错位）。 */
const KAOMOJI = [
  '(๑•̀ㅂ•́)و✧',
  '(｡•́︿•̀｡)',
  '╰(*°▽°*)╯',
  '(＾▽＾)',
  '٩(ˊᗜˋ*)و',
  '(•‿•)',
  'ヽ(°〇°)ﾉ',
  '(￣▽￣)ノ',
  '(づ｡◕‿‿◕｡)づ',
  '(ノ°Д°)ノ',
  '(╯°□°）╯︵ ┻━┻',
  '┬─┬ ノ( ゜-゜ノ)',
  '¯\\_(ツ)_/¯',
  "( •_•)>⌐■-■",
  '(⌐■_■)',
  '(´･ω･`)',
  '(´；ω；`)',
  '(๑>ᴗ<๑)',
  '(*/ω＼*)',
  '(￣ω￣;)',
];

const MAX_LEN = 200;

export function Chat({ messages, meId, onSend, disabled, compact }: ChatProps) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (!emojiOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (emojiRef.current && !emojiRef.current.contains(e.target as Node)) {
        setEmojiOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setEmojiOpen(false);
        inputRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [emojiOpen]);

  /** 在光标位置插入；没有焦点时追加到末尾。插入后光标停在插入内容之后。 */
  function insert(token: string) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + token + text.slice(end)).slice(0, MAX_LEN);
    setText(next);
    const caret = Math.min(start + token.length, MAX_LEN);
    requestAnimationFrame(() => {
      const node = inputRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(caret, caret);
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    const ok = onSend(value);
    if (!ok) {
      setError('发送太频繁了，稍等一下');
      return;
    }
    setError('');
    setText('');
  }

  return (
    <section className={`panel chat-panel${compact ? ' is-compact' : ''}`} aria-label="房间聊天">
      {!compact && (
        <div className="panel-head">
          <h2>房间聊天</h2>
        </div>
      )}

      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <p className="chat-empty">还没有人说话，打个招呼吧。</p>}
        {messages.map((msg) => {
          const mine = msg.userId === meId;
          return (
            <div key={msg.id} className={`chat-row${mine ? ' mine' : ''}`}>
              <Link
                to={`/p/${msg.userId}`}
                className="avatar-link"
                title={`查看 ${msg.name} 的主页`}
                aria-label={`查看 ${msg.name} 的主页`}
              >
                <span
                  className="avatar avatar-xs"
                  style={{ background: `hsl(${hueOf(msg.userId)} 52% 40%)` }}
                >
                  {msg.name.slice(0, 1)}
                </span>
              </Link>
              <div className="chat-bubble">
                <div className="chat-meta">
                  <span className="chat-name">{mine ? '我' : msg.name}</span>
                  <span className="chat-time">{clock(msg.createdAt)}</span>
                </div>
                <p className="chat-text">{msg.body}</p>
              </div>
            </div>
          );
        })}
      </div>

      <form className="chat-input" onSubmit={submit}>
        <div className="chat-emoji" ref={emojiRef}>
          <button
            type="button"
            className={`chat-emoji-toggle${emojiOpen ? ' is-open' : ''}`}
            aria-label="表情与颜文字"
            aria-haspopup="dialog"
            aria-expanded={emojiOpen}
            title="表情与颜文字"
            disabled={disabled}
            onClick={() => setEmojiOpen((v) => !v)}
          >
            <span aria-hidden="true">☺</span>
          </button>
          {emojiOpen && (
            <div className="chat-emoji-pop" role="dialog" aria-label="表情与颜文字">
              <p className="chat-emoji-label">表情</p>
              <div className="chat-emoji-grid">
                {EMOJI.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="chat-emoji-item"
                    onClick={() => insert(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <p className="chat-emoji-label">颜文字</p>
              <div className="chat-emoji-list">
                {KAOMOJI.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="chat-emoji-item chat-emoji-kao"
                    onClick={() => insert(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <input
          ref={inputRef}
          className="input input-sm"
          value={text}
          maxLength={MAX_LEN}
          disabled={disabled}
          aria-label="聊天内容"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={disabled || !text.trim()}>
          发送
        </button>
      </form>
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
