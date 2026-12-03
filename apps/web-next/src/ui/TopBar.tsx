import { useEffect, useRef, useState } from 'react';
import type { JSX, PointerEvent as ReactPointerEvent } from 'react';
import { api, pingCore, type Health } from '../api.ts';
import { FEEDBACK_URL, copyToClipboard, openExternalUrl } from '../app-info.ts';
import { useApp } from '../store.ts';
import { WindowControls } from './WindowControls.tsx';
import { IconMoon, IconSearch, IconShare, IconSun } from './icons.tsx';
import { LiquidGlassDefs, useLiquidGlass } from './liquidGlass.tsx';
import { pointOf } from './overlay.ts';
import { toast } from './Toast.tsx';

export function TopBar(): JSX.Element {
  const theme = useApp((s) => s.theme);
  const toggleTheme = useApp((s) => s.toggleTheme);
  const setCoreOk = useApp((s) => s.setCoreOk);
  const [health, setHealth] = useState<Health | null>(null);
  const account = useApp((s) => s.account);
  const openLogin = useApp((s) => s.openLogin);
  const setView = useApp((s) => s.setView);
  const openDetail = useApp((s) => s.openDetail);
  const openReward = useApp((s) => s.openReward);
  const openShare = useApp((s) => s.openShare);
  const updateInfo = useApp((s) => s.updateInfo);
  const openUpdateCard = useApp((s) => s.openUpdateCard);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ text: string; keyword?: string }>>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const suggestTimer = useRef<number | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const liquid = useLiquidGlass(barRef, 'topbar', {
    radius: 22,
    bezel: 14,
    thickness: 30,
    ior: 1.52,
    blur: 0.34,
    saturation: 1.32,
    strength: 0.33,
  });

  useEffect(() => {
    let alive = true;
    void pingCore().then((h) => {
      if (!alive) return;
      setHealth(h);
      setCoreOk(h !== null);
    });
    return () => {
      alive = false;
    };
  }, [setCoreOk]);

  const runSearch = (value: string): void => {
    const q = value.trim();
    if (q === '') return;
    localStorage.setItem('horun-search-query', q);
    setQuery(q);
    setSuggestOpen(false);
    setView('search');
  };

  /** 反馈：外链 + 复制链接双保险，并给一个可见反馈。 */
  const openFeedback = (): void => {
    void copyToClipboard(FEEDBACK_URL);
    toast.info('正在打开反馈页；链接已复制，若没弹出可直接粘贴到浏览器');
    void openExternalUrl(FEEDBACK_URL).then((ok) => {
      if (!ok) toast.error('浏览器没打开，反馈链接已复制到剪贴板');
    });
  };

  const changeQuery = (value: string): void => {
    setQuery(value);
    if (suggestTimer.current !== null) window.clearTimeout(suggestTimer.current);
    if (value.trim() === '') {
      setSuggestions([]);
      setSuggestOpen(false);
      return;
    }
    suggestTimer.current = window.setTimeout(() => {
      void api
        .suggest(value.trim())
        .then((rows) => {
          setSuggestions(rows);
          setSuggestOpen(rows.length > 0);
        })
        .catch(() => {
          setSuggestions([]);
          setSuggestOpen(false);
        });
    }, 180);
  };

  const trackLight = (event: ReactPointerEvent<HTMLElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--topbar-mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--topbar-my', `${event.clientY - rect.top}px`);
  };

  const resetLight = (event: ReactPointerEvent<HTMLElement>): void => {
    event.currentTarget.style.setProperty('--topbar-mx', '50%');
    event.currentTarget.style.setProperty('--topbar-my', '50%');
  };

  return (
    <header
      className="topbar"
      ref={barRef}
      data-liquid={liquid.ready ? 'true' : undefined}
      onPointerMove={trackLight}
      onPointerLeave={resetLight}
      style={{
        ['--liquid-filter' as string]: liquid.ready ? `url(#${liquid.filterId})` : undefined,
      }}
    >
      <LiquidGlassDefs defs={liquid.defs} />
      <div className="brand" title="HorunDrama">
        <img className="brand__mark" src="/icon.png" alt="" width={30} height={30} />
        <span className="brand__name">HorunDrama</span>
      </div>

      <div className="search-wrap">
        <label className="search">
          <IconSearch size={17} />
          <input
            type="search"
            placeholder="搜剧名 / 演员 / 关键词"
            aria-label="搜索"
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0) setSuggestOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch(query);
              if (e.key === 'Escape') setSuggestOpen(false);
            }}
          />
        </label>
        {suggestOpen && (
          <div className="search-suggest" role="listbox">
            {suggestions.map((row) => (
              <button
                key={`${row.text}-${row.keyword ?? ''}`}
                className="search-suggest__item"
                type="button"
                onClick={() => {
                  const id = row.keyword ?? '';
                  if (/^\d{6,25}$/.test(id)) {
                    setQuery(row.text);
                    setSuggestOpen(false);
                    openDetail(id);
                  } else {
                    runSearch(row.text);
                  }
                }}
              >
                <IconSearch size={14} />
                <span>{row.text}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="topbar__actions">
        <button
          className="btn btn--ghost btn--icon"
          title="打赏作者"
          aria-label="打赏作者"
          onClick={(event) => openReward(pointOf(event))}
        >
          <span className="topbar__glyph">♥</span>
        </button>
        <button
          className="btn btn--ghost btn--icon"
          title="反馈（GitHub Issues）"
          aria-label="反馈"
          onClick={openFeedback}
        >
          <span className="topbar__glyph">✎</span>
        </button>
        <button
          className="btn btn--ghost btn--icon"
          title="分享续播"
          aria-label="分享续播"
          onClick={(event) => openShare(pointOf(event))}
        >
          <IconShare size={18} />
        </button>
        <button
          className="btn btn--ghost btn--icon"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
          }}
          title={theme === 'dark' ? '切到浅色' : '切到深色'}
          aria-label="切换主题"
        >
          {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
        </button>
        {updateInfo !== null && (
          <button
            className="topbar__update"
            title={`发现新版本 v${updateInfo.latest}，点击查看更新`}
            onClick={openUpdateCard}
          >
            <span className="topbar__update-dot" aria-hidden="true" />
            新版本
          </button>
        )}
        <span
          className="core-dot"
          data-state={account?.loggedIn === true ? 'ok' : 'idle'}
          title={
            account?.loggedIn === true
              ? `已登录：${account.nickname || account.userId}`
              : health === null
                ? '未登录 · 本地核心未连接'
                : '未登录'
          }
        />
        {account?.loggedIn === true ? (
          <button className="account-chip" title={account.nickname || account.userId} onClick={() => setView('settings')}>
            {account.avatar !== '' ? (
              <img className="account-chip__avatar" src={account.avatar} alt="" />
            ) : (
              <span className="account-chip__avatar account-chip__avatar--empty" />
            )}
            <span className="account-chip__name">{account.nickname || '已登录'}</span>
          </button>
        ) : (
          <button className="btn btn--primary" title="登录" onClick={(event) => openLogin(pointOf(event))}>
            登录
          </button>
        )}
        <WindowControls />
      </div>
    </header>
  );
}
