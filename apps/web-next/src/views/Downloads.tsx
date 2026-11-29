import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { api, type DownloadItem, type DownloadsPayload } from '../api.ts';
import { Page } from '../ui/Page.tsx';
import { StateBlock } from '../ui/StateBlock.tsx';
import { playHash } from '../routes.ts';

type Filter = 'all' | 'active' | 'done';
type BulkAction = 'pause' | 'resume' | 'retry' | 'remove';

const STATUS_TEXT: Record<DownloadItem['status'], string> = {
  queued: '排队中',
  working: '下载中',
  ready: '已完成',
  failed: '失败',
  paused: '已暂停',
  canceled: '已取消',
};

function fmtBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function isRunning(item: DownloadItem): boolean {
  return item.status === 'queued' || item.status === 'working';
}

function isResumable(item: DownloadItem): boolean {
  return item.status === 'paused' || item.status === 'canceled' || item.status === 'failed';
}

export function Downloads(): JSX.Element {
  const [data, setData] = useState<DownloadsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [concurrency, setConcurrency] = useState(2);

  useEffect(() => {
    void api
      .settings()
      .then((s) => setConcurrency(s.downloadConcurrency))
      .catch(() => undefined);
  }, []);

  const changeConcurrency = async (next: number): Promise<void> => {
    setConcurrency(next);
    try {
      await api.saveSettings({ downloadConcurrency: next });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await api.downloads();
      setData(next);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeCount = (data?.summary.queued ?? 0) + (data?.summary.working ?? 0);
  // 有在跑的任务才轮询，避免空转
  useEffect(() => {
    if (activeCount <= 0) return;
    const timer = window.setInterval(() => void refresh(), 1200);
    return () => window.clearInterval(timer);
  }, [activeCount, refresh]);

  // 数据刷新后把已经不存在的 id 从选择集里清掉，避免批量操作打到空气。
  useEffect(() => {
    const ids = new Set((data?.items ?? []).map((i) => i.id));
    setSelected((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (ids.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [data]);

  // 换筛选时清空选择，避免“看不见的任务被批量删除”。
  useEffect(() => {
    setSelected(new Set());
  }, [filter]);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (filter === 'active') return list.filter((i) => isRunning(i) || i.status === 'paused');
    if (filter === 'done') return list.filter((i) => i.status === 'ready');
    return list;
  }, [data, filter]);

  const activeItems = useMemo(() => (data?.items ?? []).filter(isRunning), [data]);
  const resumableItems = useMemo(() => (data?.items ?? []).filter(isResumable), [data]);
  const selectedItems = useMemo(() => (data?.items ?? []).filter((i) => selected.has(i.id)), [data, selected]);
  const selectedRunning = selectedItems.filter(isRunning);
  const selectedResumable = selectedItems.filter(isResumable);
  const selectedFailed = selectedItems.filter((i) => i.status === 'failed');
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const rowBusy = busyId !== '' || bulkBusy !== '';

  const act = async (action: 'pause' | 'resume' | 'retry' | 'cancel' | 'remove' | 'reveal', item: DownloadItem): Promise<void> => {
    if (action === 'remove' && !window.confirm(`删除「${item.seriesTitle} 第${item.episodeNo}集」并删除本地文件？`)) return;
    setBusyId(item.id);
    try {
      await api.downloadAction(action, item.id);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId('');
    }
  };

  const bulkAct = async (action: BulkAction, targets: DownloadItem[], label: string): Promise<void> => {
    if (targets.length === 0) return;
    if (action === 'remove') {
      const scope = label.startsWith('全部') ? '删除全部' : '删除选中的';
      if (!window.confirm(`${scope} ${targets.length} 个任务并删除本地文件？此操作不可撤销。`)) return;
    }
    setBulkBusy(label);
    setError(null);
    let failed = 0;
    for (const item of targets) {
      try {
        await api.downloadAction(action, item.id);
      } catch {
        failed += 1;
      }
    }
    await refresh();
    setSelected(new Set());
    setBulkBusy('');
    if (failed > 0) setError(`${label}完成，但有 ${failed} 个任务失败，请重试`);
  };

  const toggleSelected = (id: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectMode = (): void => {
    if (selectMode) setSelected(new Set());
    setSelectMode(!selectMode);
  };

  return (
    <Page
      title="下载"
      sub="已下载的剧集保存在本地，离线也能看"
      actions={
        <div className="dl-actions">
          <label className="dl-concurrency" title="同时下载集数">
            同时下载
            <select value={concurrency} onChange={(e) => void changeConcurrency(Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} 集
                </option>
              ))}
            </select>
          </label>
          <button className="btn" onClick={() => void api.openDownloadDir().catch(() => undefined)}>
            打开下载目录
          </button>
        </div>
      }
    >
      <div className="dl-toolbar">
        <div className="dl-tabs" role="tablist" aria-label="下载筛选">
          {(
            [
              ['all', '全部'],
              ['active', '进行中'],
              ['done', '已完成'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={filter === key}
              className="dl-tab"
              data-active={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="dl-summary">
          共 {data?.summary.total ?? 0} 个任务 · 已完成 {data?.summary.ready ?? 0} · 进行中 {activeCount} · 占用{' '}
          {fmtBytes(data?.summary.bytes ?? 0)}
        </p>
      </div>

      <div className="dl-bulkbar" aria-label="批量操作">
        <div className="dl-bulkbar__group">
          <label className="dl-select-toggle">
            <input type="checkbox" checked={selectMode} onChange={toggleSelectMode} />
            多选
          </label>
          {selectMode && (
            <>
              <button
                className="btn btn--ghost btn--sm"
                disabled={items.length === 0 || rowBusy}
                onClick={() => {
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (allSelected) {
                      for (const item of items) next.delete(item.id);
                    } else {
                      for (const item of items) next.add(item.id);
                    }
                    return next;
                  });
                }}
              >
                {allSelected ? '取消全选' : '全选当前'}
              </button>
              <button
                className="btn btn--ghost btn--sm"
                disabled={selected.size === 0 || rowBusy}
                onClick={() => setSelected(new Set())}
              >
                清空选择
              </button>
              <span className="dl-selected-count">已选 {selected.size} 个</span>
            </>
          )}
        </div>

        <div className="dl-bulkbar__group">
          {selectMode ? (
            <>
              <button
                className="btn btn--ghost btn--sm"
                disabled={selectedRunning.length === 0 || rowBusy}
                onClick={() => void bulkAct('pause', selectedRunning, '暂停选中')}
              >
                暂停选中{selectedRunning.length > 0 ? ` (${selectedRunning.length})` : ''}
              </button>
              <button
                className="btn btn--ghost btn--sm"
                disabled={selectedResumable.length === 0 || rowBusy}
                onClick={() => void bulkAct('resume', selectedResumable, '继续选中')}
              >
                继续选中{selectedResumable.length > 0 ? ` (${selectedResumable.length})` : ''}
              </button>
              <button
                className="btn btn--ghost btn--sm"
                disabled={selectedFailed.length === 0 || rowBusy}
                onClick={() => void bulkAct('retry', selectedFailed, '重试选中')}
              >
                重试选中{selectedFailed.length > 0 ? ` (${selectedFailed.length})` : ''}
              </button>
              <button
                className="btn btn--ghost btn--sm dl-danger"
                disabled={selectedItems.length === 0 || rowBusy}
                onClick={() => void bulkAct('remove', selectedItems, '删除选中')}
              >
                删除选中{selectedItems.length > 0 ? ` (${selectedItems.length})` : ''}
              </button>
            </>
          ) : (
            <>
              <button
                className="btn btn--ghost btn--sm"
                disabled={activeItems.length === 0 || rowBusy}
                onClick={() => void bulkAct('pause', activeItems, '全部暂停')}
              >
                全部暂停{activeItems.length > 0 ? ` (${activeItems.length})` : ''}
              </button>
              <button
                className="btn btn--ghost btn--sm"
                disabled={resumableItems.length === 0 || rowBusy}
                onClick={() => void bulkAct('resume', resumableItems, '全部继续')}
              >
                全部继续{resumableItems.length > 0 ? ` (${resumableItems.length})` : ''}
              </button>
              <button
                className="btn btn--ghost btn--sm dl-danger"
                disabled={(data?.items.length ?? 0) === 0 || rowBusy}
                onClick={() => void bulkAct('remove', data?.items ?? [], '全部删除')}
              >
                全部删除{(data?.items.length ?? 0) > 0 ? ` (${data?.items.length})` : ''}
              </button>
            </>
          )}
          {bulkBusy !== '' && <span className="dl-bulk-note">{bulkBusy}中…</span>}
        </div>
      </div>

      <StateBlock
        loading={loading}
        error={error}
        empty={(data?.items.length ?? 0) === 0}
        emptyText="还没有下载任务：在剧集详情页点「下载本剧」，或在播放页点下载按钮"
      >
        {items.length === 0 ? (
          <p className="dl-empty-filter">这个筛选下没有任务</p>
        ) : (
          <div className="dl-list">
            {items.map((item) => {
              const cover = item.cover !== '' ? `/api/img?url=${encodeURIComponent(item.cover)}` : '';
              const pct = Math.round(Math.max(0, Math.min(1, item.progress)) * 100);
              const busy = rowBusy || busyId === item.id;
              return (
                <article
                  className="dl-row"
                  key={item.id}
                  data-status={item.status}
                  data-selectable={selectMode}
                  data-selected={selected.has(item.id)}
                  onClick={(event) => {
                    if (!selectMode) return;
                    if ((event.target as HTMLElement).closest('button, input')) return;
                    toggleSelected(item.id);
                  }}
                >
                  {selectMode && (
                    <label className="dl-selectbox" onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                        aria-label={`选择 ${item.seriesTitle} 第 ${item.episodeNo} 集`}
                      />
                    </label>
                  )}
                  <div className="dl-row__cover">{cover !== '' && <img src={cover} alt="" loading="lazy" />}</div>
                  <div className="dl-row__main">
                    <p className="dl-row__title">{item.seriesTitle}</p>
                    <p className="dl-row__sub">
                      第 {item.episodeNo} 集
                      {item.quality !== '' && ` · ${item.quality}`}
                      {item.bytes > 0 && ` · ${fmtBytes(item.bytes)}`}
                    </p>
                    <div className="dl-bar" data-state={item.status}>
                      <span style={{ width: `${item.status === 'ready' ? 100 : pct}%` }} />
                    </div>
                    <p className="dl-row__note">
                      <span className="dl-badge" data-status={item.status}>
                        {STATUS_TEXT[item.status]}
                      </span>
                      {item.status === 'failed'
                        ? item.error
                        : item.status === 'ready'
                          ? (item.file !== '' ? item.file : item.message)
                          : item.message}
                    </p>
                  </div>
                  <div className="dl-row__actions">
                    {item.status === 'ready' ? (
                      <>
                        <button
                          className="btn btn--ghost btn--sm"
                          onClick={() => {
                            location.hash = playHash(item.seriesId, item.episodeId, item.episodeNo);
                          }}
                        >
                          播放
                        </button>
                        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void act('reveal', item)}>
                          定位
                        </button>
                      </>
                    ) : null}
                    {(item.status === 'working' || item.status === 'queued') && (
                      <>
                        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void act('pause', item)}>
                          暂停
                        </button>
                        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void act('cancel', item)}>
                          取消
                        </button>
                      </>
                    )}
                    {(item.status === 'paused' || item.status === 'canceled') && (
                      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void act('resume', item)}>
                        继续
                      </button>
                    )}
                    {item.status === 'failed' && (
                      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void act('retry', item)}>
                        重试
                      </button>
                    )}
                    <button className="btn btn--ghost btn--sm dl-danger" disabled={busy} onClick={() => void act('remove', item)}>
                      删除
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </StateBlock>
    </Page>
  );
}
