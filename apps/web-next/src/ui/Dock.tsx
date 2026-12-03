import { useCallback, useLayoutEffect, useEffect, useRef, useState } from 'react';
import type { JSX, PointerEvent as ReactPointerEvent } from 'react';
import { ROUTES } from '../routes.ts';
import { useApp } from '../store.ts';
import {
  IconCategory,
  IconDownload,
  IconFeed,
  IconLibrary,
  IconRank,
  IconSearch,
  IconSettings,
  IconSpark,
  IconTheater,
} from './icons.tsx';
import { LiquidGlassDefs, useLiquidGlass } from './liquidGlass.tsx';

const ICONS = {
  theater: IconTheater,
  feed: IconFeed,
  newreleases: IconSpark,
  rank: IconRank,
  category: IconCategory,
  library: IconLibrary,
  downloads: IconDownload,
  search: IconSearch,
  settings: IconSettings,
} as const;

interface IndicatorMotion {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  ready: boolean;
}

export function Dock(): JSX.Element {
  const view = useApp((s) => s.view);
  const setView = useApp((s) => s.setView);
  const [hidden, setHidden] = useState(false);
  /** 推荐页是沉浸式看片，dock 浮在画面上挡内容：闲置自动收起 */
  const [idle, setIdle] = useState(false);
  const dockRef = useRef<HTMLElement | null>(null);
  const liquid = useLiquidGlass(dockRef, 'dock', {
    radius: 30,
    bezel: 18,
    thickness: 38,
    ior: 1.58,
    blur: 0.4,
    saturation: 1.4,
    strength: 0.44,
  });
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState({ x: 0, y: 7, w: 0, h: 0, visible: false });
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const frameRef = useRef(0);
  const motionRef = useRef<IndicatorMotion>({
    x: 0,
    y: 7,
    w: 0,
    h: 0,
    vx: 0,
    vy: 0,
    vw: 0,
    vh: 0,
    ready: false,
  });

  /** 选中底色用一块独立的滑动胶囊，而不是给每个 item 直接换背景。 */
  const measure = useCallback((): void => {
    const dock = dockRef.current;
    const item = itemRefs.current.get(view);
    if (dock === null || item === undefined) {
      setIndicator((prev) => ({ ...prev, visible: false }));
      return;
    }
    setIndicator({
      x: item.offsetLeft,
      y: item.offsetTop,
      w: item.offsetWidth,
      h: item.offsetHeight,
      visible: true,
    });
  }, [view]);

  useLayoutEffect(() => {
    measure();
    const dock = dockRef.current;
    if (dock === null) return;
    const raf = window.requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  /** 选中胶囊用弹簧驱动，位移速度转成拉伸、压扁和轻微倾斜，切页时像一滴滴过去。 */
  useLayoutEffect(() => {
    const element = indicatorRef.current;
    if (!indicator.visible || element === null) return;

    const motion = motionRef.current;
    const target = indicator;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const apply = (deform: boolean): void => {
      const speed = Math.abs(motion.vx);
      const scaleX = deform ? 1 + Math.min(0.45, speed * 0.00085) : 1;
      const scaleY = deform ? 1 - Math.min(0.26, speed * 0.00045) : 1;
      const skew = deform ? Math.max(-10, Math.min(10, motion.vx * 0.012)) : 0;
      element.style.width = `${motion.w}px`;
      element.style.height = `${motion.h}px`;
      element.style.transform = `translate3d(${motion.x}px, ${motion.y}px, 0) scaleX(${scaleX.toFixed(3)}) scaleY(${scaleY.toFixed(3)}) skewX(${skew.toFixed(2)}deg)`;
      const dock = dockRef.current;
      if (dock !== null) dock.style.setProperty('--dock-x', `${motion.x + motion.w / 2}px`);
    };

    if (!motion.ready || reduceMotion) {
      motion.x = target.x;
      motion.y = target.y;
      motion.w = target.w;
      motion.h = target.h;
      motion.vx = 0;
      motion.vy = 0;
      motion.vw = 0;
      motion.vh = 0;
      motion.ready = true;
      apply(false);
      return;
    }

    window.cancelAnimationFrame(frameRef.current);
    let last = performance.now();
    let settled = false;

    const step = (now: number): void => {
      const dt = Math.min(0.032, Math.max(0.004, (now - last) / 1000));
      last = now;

      const spring = (
        value: number,
        velocity: number,
        goal: number,
        stiffness: number,
        damping: number,
      ): [number, number] => {
        const acceleration = stiffness * (goal - value) - damping * velocity;
        const nextVelocity = velocity + acceleration * dt;
        return [value + nextVelocity * dt, nextVelocity];
      };

      [motion.x, motion.vx] = spring(motion.x, motion.vx, target.x, 215, 28);
      [motion.y, motion.vy] = spring(motion.y, motion.vy, target.y, 250, 31);
      [motion.w, motion.vw] = spring(motion.w, motion.vw, target.w, 185, 24);
      [motion.h, motion.vh] = spring(motion.h, motion.vh, target.h, 250, 30);

      apply(true);

      settled =
        Math.abs(motion.x - target.x) < 0.18 &&
        Math.abs(motion.y - target.y) < 0.18 &&
        Math.abs(motion.w - target.w) < 0.18 &&
        Math.abs(motion.h - target.h) < 0.18 &&
        Math.abs(motion.vx) < 1.2 &&
        Math.abs(motion.vy) < 1.2 &&
        Math.abs(motion.vw) < 1.2 &&
        Math.abs(motion.vh) < 1.2;

      if (settled) {
        motion.x = target.x;
        motion.y = target.y;
        motion.w = target.w;
        motion.h = target.h;
        motion.vx = 0;
        motion.vy = 0;
        motion.vw = 0;
        motion.vh = 0;
        apply(false);
        frameRef.current = 0;
        return;
      }
      frameRef.current = window.requestAnimationFrame(step);
    };

    frameRef.current = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameRef.current);
  }, [indicator]);

  useLayoutEffect(() => {
    return () => window.cancelAnimationFrame(frameRef.current);
  }, []);

  useEffect(() => {
    setHidden(false);
  }, [view]);

  useEffect(() => {
    if (view !== 'feed') {
      setIdle(false);
      return;
    }
    let timer: number | null = null;
    const arm = (): void => {
      setIdle(false);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2500);
    };
    arm();
    window.addEventListener('pointermove', arm, { passive: true });
    window.addEventListener('pointerdown', arm, { passive: true });
    window.addEventListener('wheel', arm, { passive: true });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('pointermove', arm);
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('wheel', arm);
    };
  }, [view]);

  useEffect(() => {
    const main = document.querySelector<HTMLElement>('.app__main');
    if (main === null) return;
    let last = main.scrollTop;
    const onScroll = (): void => {
      const y = main.scrollTop;
      if (y <= 8) {
        setHidden(false);
      } else if (y > last + 6) {
        setHidden(true);
      } else if (y < last - 6) {
        setHidden(false);
      }
      last = y;
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  const trackLight = (event: ReactPointerEvent<HTMLElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--dock-mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--dock-my', `${event.clientY - rect.top}px`);
  };

  const resetLight = (event: ReactPointerEvent<HTMLElement>): void => {
    event.currentTarget.style.setProperty('--dock-mx', '50%');
    event.currentTarget.style.setProperty('--dock-my', '50%');
  };

  return (
    <nav
      className="dock"
      aria-label="主导航"
      data-hidden={hidden}
      data-idle={idle}
      data-liquid={liquid.ready ? 'true' : undefined}
      ref={dockRef}
      onPointerMove={trackLight}
      onPointerLeave={resetLight}
      style={{
        ['--liquid-filter' as string]: liquid.ready ? `url(#${liquid.filterId})` : undefined,
      }}
    >
      <LiquidGlassDefs defs={liquid.defs} />
      {indicator.visible && (
        <span className="dock__indicator" ref={indicatorRef} aria-hidden="true" />
      )}
      {ROUTES.map((route) => {
        const Icon = ICONS[route.view];
        const active = route.view === view;
        return (
          <button
            key={route.view}
            ref={(el) => {
              if (el === null) itemRefs.current.delete(route.view);
              else itemRefs.current.set(route.view, el);
            }}
            type="button"
            className="dock__item"
            data-active={active}
            aria-current={active ? 'page' : undefined}
            onClick={() => setView(route.view)}
            title={route.label}
          >
            <Icon size={18} />
            <span>{route.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
