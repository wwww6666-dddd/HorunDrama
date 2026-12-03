import { useEffect, useState } from 'react';
import type { JSX } from 'react';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
  life: number;
  action?: ToastAction;
}

let seq = 0;
let items: ToastItem[] = [];
const listeners = new Set<(next: ToastItem[]) => void>();

function publish(): void {
  for (const listener of listeners) listener(items);
}

function dismiss(id: number): void {
  items = items.filter((item) => item.id !== id);
  publish();
}

function push(message: string, kind: ToastKind, action?: ToastAction): void {
  const id = ++seq;
  const life = action === undefined ? 2800 : 4400;
  items = [...items.slice(-2), { id, message, kind, life, action }];
  publish();
  window.setTimeout(() => dismiss(id), life + 160);
}

/** 全局操作反馈：复制、打开目录、定位文件、删除、检查更新都用同一套。 */
export const toast = {
  success: (message: string, action?: ToastAction): void => push(message, 'success', action),
  error: (message: string, action?: ToastAction): void => push(message, 'error', action),
  info: (message: string, action?: ToastAction): void => push(message, 'info', action),
};

export function ToastHost(): JSX.Element {
  const [visible, setVisible] = useState<ToastItem[]>(items);

  useEffect(() => {
    listeners.add(setVisible);
    setVisible(items);
    return () => {
      listeners.delete(setVisible);
    };
  }, []);

  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {visible.map((item) => (
        <div
          key={item.id}
          className="toast"
          data-kind={item.kind}
          style={{ ['--toast-life' as string]: `${item.life}ms` }}
          role={item.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="toast__icon" aria-hidden="true">
            {item.kind === 'success' ? '✓' : item.kind === 'error' ? '!' : 'i'}
          </span>
          <span className="toast__text">{item.message}</span>
          {item.action !== undefined && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                item.action?.onClick();
                dismiss(item.id);
              }}
            >
              {item.action.label}
            </button>
          )}
          <span className="toast__life" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
