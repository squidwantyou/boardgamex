import { useCallback, useEffect, useState } from 'react';

/**
 * 主题（2026-12-04）
 *
 * 三套主题：paper（默认，和纸纸墨）、ink（墨夜，暖金点睛）、ji（极乐迪斯科式的暗青与锈色）。
 * 做法只有一步：改 <html data-theme>，颜色全部由 styles/theme.css 的 token 决定，
 * 页面组件不需要知道主题存在。选择记在 localStorage.bgx-theme。
 */

export type Theme = 'paper' | 'ink' | 'ji';

export const THEMES: { id: Theme; label: string; hint: string }[] = [
  { id: 'paper', label: '纸', hint: '和纸 · 纸墨' },
  { id: 'ink', label: '墨', hint: '墨夜 · 暖金' },
  { id: 'ji', label: '极', hint: '灰域 · 旧案' },
];

const STORAGE_KEY = 'bgx-theme';
const META_COLOR: Record<Theme, string> = { paper: '#e9e5dd', ink: '#12100d', ji: '#0f1517' };

export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'ink' || saved === 'ji' ? saved : 'paper';
  } catch {
    return 'paper';
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', META_COLOR[theme]);
}

export function writeTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* 隐私模式下写不进去就只影响当前页面 */
  }
}

/** 切换时给全站加 250ms 的颜色过渡，避免生硬跳变。 */
export function setTheme(theme: Theme): void {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  applyTheme(theme);
  writeTheme(theme);
  window.setTimeout(() => root.classList.remove('theme-switching'), 300);
}

export function useTheme(): [Theme, (next: Theme) => void] {
  const [theme, setLocal] = useState<Theme>(() => readTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const change = useCallback((next: Theme) => {
    setLocal(next);
    setTheme(next);
  }, []);

  return [theme, change];
}

/** 一个够小、够安静的切换器：两个字，点一下换一套。 */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const [theme, change] = useTheme();
  const order: Theme[] = ['paper', 'ink', 'ji'];
  const next: Theme = order[(order.indexOf(theme) + 1) % order.length];
  const label: Record<Theme, string> = { paper: '墨', ink: '极', ji: '纸' };
  const hint: Record<Theme, string> = { paper: '换成墨夜', ink: '换成极乐旧案', ji: '换成和纸' };
  return (
    <button
      type="button"
      className={`theme-switch ${className}`.trim()}
      onClick={() => change(next)}
      aria-label={hint[theme]}
      title={hint[theme]}
    >
      <span aria-hidden>{label[theme]}</span>
    </button>
  );
}
