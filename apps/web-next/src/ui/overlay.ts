import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { OverlayOrigin } from '../store.ts';

/** 把鼠标/触摸事件落成弹层展开的原点，供 CSS transform-origin 使用。 */
export function pointOf(event: { clientX: number; clientY: number }): OverlayOrigin {
  return { x: event.clientX, y: event.clientY };
}

/**
 * 弹层「有来处有去处」的通用节奏：
 * 关闭时先留在树上播收回动画，动画结束才真正把 store 里的 open 置 false。
 */
export function useOverlayPresence(
  open: boolean,
  close: () => void,
  exitMs = 190,
): { visible: boolean; closing: boolean; requestClose: () => void } {
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setClosing(false);
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const requestClose = useCallback(() => {
    if (closing || timer.current !== null) return;
    setClosing(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setClosing(false);
      close();
    }, exitMs);
  }, [closing, close, exitMs]);

  return { visible: open || closing, closing, requestClose };
}

/**
 * 把触发按钮的视口坐标换算成弹层内部坐标，写到两个 CSS 变量上。
 * 弹层就从这个点长出来；关闭时再缩回同一个点。
 */
export function useOverlayOrigin(
  ref: RefObject<HTMLElement | null>,
  origin: OverlayOrigin | null,
  visible: boolean,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!visible || el === null) return;
    if (origin === null) {
      el.style.removeProperty('--overlay-origin-x');
      el.style.removeProperty('--overlay-origin-y');
      return;
    }
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--overlay-origin-x', `${origin.x - rect.left}px`);
    el.style.setProperty('--overlay-origin-y', `${origin.y - rect.top}px`);
  }, [origin, ref, visible]);
}
