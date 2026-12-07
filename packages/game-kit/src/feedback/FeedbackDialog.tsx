import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, errorMessage } from '../api.js';
import { useDialog } from '../use-dialog.js';
import './feedback.css';

const CATEGORIES = [
  { id: 'bug', label: '有问题' },
  { id: 'confusing', label: '看不懂' },
  { id: 'idea', label: '建议' },
  { id: 'other', label: '其他' },
] as const;

type Category = (typeof CATEGORIES)[number]['id'];

export interface FeedbackDialogProps {
  /** 'bgx' 表示网站/框架反馈；其余按游戏 id 归档（默认 bgx）。 */
  gameId?: string;
  /** 游戏显示名，用于通用文案；新游戏不用改这里。 */
  gameName?: string;
  matchId?: string | null;
  onClose: () => void;
}

const COPY = {
  bgx: {
    title: '网站反馈',
    intro:
      '这里反馈的是网站/框架本身的问题：打不开、页面错位、账号或房间异常、流程卡住等。' +
      '四季物语的规则、卡牌和对局问题，请在牌桌里点「Bug/建议」，会附上那一局的记录。',
    placeholder: '哪里不对？用的浏览器/设备、点了什么、期望看到什么？',
    done: '关闭',
    doneHint: '反馈会进入开发者的复盘清单，用来优先修网站与流程上的问题。',
  },
  seasons: {
    title: '意见反馈',
    intro: '遇到规则错误、界面看不懂、或者有改进想法，都可以写在这里。',
    placeholder: '发生了什么？当时在哪个阶段、哪张卡、你期望的结果是什么？',
    done: '继续游戏',
    doneHint: '反馈会进入开发者的复盘清单，用来优先修真实对局里遇到的问题。',
  },
} as const;

/**
 * 玩家反馈入口：把真实反馈写进服务端，夜间由维护者导出给开发方分析。
 *
 * 游戏内的入口由框架自动提供（对局页、每个游戏都有），所以新游戏不需要
 * 自己接反馈；只有想写自己文案的游戏才需要传 gameName。
 */
export function FeedbackDialog({
  matchId,
  gameId = 'bgx',
  gameName,
  onClose,
}: FeedbackDialogProps) {
  const name = gameName?.trim() || '这个游戏';
  const copy =
    gameId === 'bgx'
      ? COPY.bgx
      : gameId === 'seasons'
        ? COPY.seasons
        : {
            title: `${name}反馈`,
            intro: '遇到规则错误、界面看不懂、或者有改进想法，都可以写在这里，会带上本局记录。',
            placeholder: '发生了什么？当时在哪个阶段、点了什么、你期望的结果是什么？',
            done: '继续游戏',
            doneHint: '反馈会进入开发者的复盘清单，用来优先修真实对局里遇到的问题。',
          };
  const [category, setCategory] = useState<Category>('bug');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const ref = useDialog(onClose);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    api
      .feedbackCount(gameId)
      .then((result) => alive && setCount(result.count))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [gameId]);

  useEffect(() => {
    areaRef.current?.focus();
  }, []);

  async function submit() {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await api.feedback({
        gameId,
        category,
        message: text,
        contact: contact.trim() || undefined,
        matchId: matchId ?? undefined,
      });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return createPortal(
    <div className="fx-backdrop" onPointerDown={onClose}>
      <div
        ref={ref}
        className="fx-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {sent ? (
          <div className="fx-done">
            <p className="fx-label">Feedback</p>
            <h3>收到，谢谢。</h3>
            <p>{copy.doneHint}</p>
            <button type="button" className="fx-btn fx-btn-primary" onClick={onClose}>
              {copy.done}
            </button>
          </div>
        ) : (
          <>
            <header>
              <p className="fx-label">Feedback</p>
              <h3>{copy.title}</h3>
              <p className="fx-intro">
                {copy.intro}
                {count !== null && count > 0 ? ` 已有 ${count} 条反馈。` : ''}
              </p>
            </header>
            <div className="fx-rule" aria-hidden />
            <div className="fx-cats" role="group" aria-label="反馈类型">
              {CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`fx-chip${category === item.id ? ' is-on' : ''}`}
                  aria-pressed={category === item.id}
                  onClick={() => setCategory(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <textarea
              ref={areaRef}
              className="fx-text"
              value={message}
              maxLength={2000}
              rows={6}
              placeholder={copy.placeholder}
              onChange={(event) => setMessage(event.target.value)}
            />
            <input
              className="fx-contact"
              value={contact}
              maxLength={120}
              placeholder="联系方式（可选，方便追问）"
              onChange={(event) => setContact(event.target.value)}
            />
            {error && <p className="fx-error">{error}</p>}
            <footer className="fx-actions">
              <span className="fx-count">{message.length}/2000</span>
              <button type="button" className="fx-btn fx-btn-ghost" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                className="fx-btn fx-btn-primary"
                disabled={sending || message.trim().length === 0}
                onClick={submit}
              >
                {sending ? '发送中…' : '提交反馈'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
