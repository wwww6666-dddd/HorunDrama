/**
 * 取流：把 SDK 的播放模型收敛成"一个能播的地址 + 解密信息"。
 *
 * App 源给的是 HEVC + CENC 加密流，浏览器放不了；
 * 所以这里只负责拿到 url / 解密 key / 时长，解码转码交给 media/transcode。
 */
import { getClient, withRetry } from './client.ts';
import { lastAppError, resolveAppStream } from './appplay.ts';
import { supportsVvc } from '../media/ffmpeg-capability.ts';
import { createLogger } from '../util/log.ts';

const log = createLogger('playback');

export interface StreamChoice {
  episodeId: string;
  definition: string;
  codec: string;
  width: number;
  height: number;
  url: string;
  /** 16 字节 hex；空串表示未加密 */
  decryptionKey: string;
  protected: boolean;
  durationSec: number;
  /** 这一集上游实际提供的清晰度（升序，用来渲染选择器） */
  available: string[];
}

/**
 * 本集只有 ByteVC2（H.266/VVC）片源时的错误码与文案。
 *
 * 为什么必须拦在取流层：内置 ffmpeg 是 2018 版（N-92722），没有 VVC 解码器，
 * 上游的 `encv`/`bv2C` 样本条目在它眼里是 `Video: none (bvc2)`，硬转只会报
 * `Decoder (codec none) not found`。起一个注定失败的转码任务，用户看到的就是
 * 一屏 ffmpeg 日志，而不是“这集没有能放的版本”。
 */
export const BVC2_ONLY_CODE = 'BVC2_ONLY';
export const BVC2_ONLY_MESSAGE =
  '本集上游只提供 ByteVC2（H.266/VVC）片源，内置播放器无法解码（不是网络或缓存问题）。可以换集观看，或等上游放出 H.264/HEVC 版本。';

/**
 * 内置 ffmpeg / 浏览器都解不了的编码。
 *
 * 上游业务字段写成 bytevc2 / vvc / h266；mp4 样本条目（stsd/frma）里则是
 * bvc2（字节私有条目）、vvc1 / vvi1（标准 VVC）。两边都要认，否则「按真实
 * 文件编码兜底」那道闸门会漏。
 */
const UNPLAYABLE_CODEC = /^(bytevc2|bvc2|vvc|vvc1|vvi1|h266|h\.266)$/i;

export function isUnplayableCodec(codec: string): boolean {
  return UNPLAYABLE_CODEC.test(codec.trim());
}

export function isBvc2OnlyError(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === BVC2_ONLY_CODE;
}

/** 本集没有可播放编码：带上稳定 code，前端/任务层按 code 判断，不靠文案匹配。 */
export class Bvc2OnlyError extends Error {
  readonly code = BVC2_ONLY_CODE;

  constructor(message = BVC2_ONLY_MESSAGE) {
    super(message);
    this.name = 'Bvc2OnlyError';
  }
}

function rankOf(definition: string | undefined): number {
  const m = /(\d+)/.exec(definition ?? '');
  return m?.[1] === undefined ? 0 : Number.parseInt(m[1], 10);
}

/** App 取流把「整集只有 ByteVC2」写进 lastAppError() 的文案标记（按文案识别是上游模块的遗留）。 */
const BVC2_ERROR_RE = /ByteVC2|H\.266|VVC/;

/**
 * 选流：
 *  - prefer 指定档位（480p/720p/1080p）时，优先同档，其次不高于它的最高档；
 *  - auto / 未指定：不超过 720p 的最高档（再高转码太慢，磁盘也吃不消）；
 *  - 没有 ≤720p 的档就取最低档，避免把 4K 拖去转码。
 */
function pickStream(streams: Array<{ definition?: string; url?: string }>, prefer = 'auto'): number {
  if (prefer !== '' && prefer !== 'auto') {
    const want = rankOf(prefer);
    let exact = -1;
    let bestBelow = -1;
    let bestBelowRank = -1;
    streams.forEach((s, i) => {
      const r = rankOf(s.definition);
      if (r <= 0) return;
      if (r === want) exact = i;
      if (r <= want && r > bestBelowRank) {
        bestBelowRank = r;
        bestBelow = i;
      }
    });
    if (exact >= 0) return exact;
    if (bestBelow >= 0) return bestBelow;
  }

  let best = -1;
  let bestRank = -1;
  streams.forEach((s, i) => {
    const r = rankOf(s.definition);
    if (r > 0 && r <= 720 && r > bestRank) {
      bestRank = r;
      best = i;
    }
  });
  if (best >= 0) return best;
  let lowest = 0;
  let lowestRank = Number.POSITIVE_INFINITY;
  streams.forEach((s, i) => {
    const r = rankOf(s.definition);
    if (r > 0 && r < lowestRank) {
      lowestRank = r;
      lowest = i;
    }
  });
  return lowest;
}

/**
 * 取一集的 App 源流。
 *
 * 优先走我们自己实现的 App 取流（sources/appplay.ts：每次新匿名身份 + 真签名，
 * 能拿到 360p~1080p 的 HEVC/CENC 片源 + 内容密钥）。SDK 那条路
 * （/novel/player/video_model/v1/ + 常驻匿名设备）现在会被上游软拦截成
 * 200 + 空 body，只作为兜底。
 *
 * attempts 默认 2（限流/空响应很常见，退避重试一次）。播放链路会传 1：
 * 官网 360p 直连已经很稳，App 源失败时应该立刻退化，而不是让用户干等重试。
 */
/**
 * 清晰度降级链：默认最高，上游没有该档就自动往下退。
 * 1080p → 720p → 480p → 360p；用户显式选低档时只退到该档以下。
 */
const QUALITY_CHAIN: Record<string, string[]> = {
  '1080p': ['1080p', '720p', '480p', '360p'],
  '720p': ['720p', '480p', '360p'],
  '480p': ['480p', '360p'],
  '360p': ['360p'],
  smooth: ['360p'],
};

export async function resolveEpisodeStream(
  episodeId: string,
  prefer = 'auto',
  attempts = 2,
): Promise<StreamChoice | null> {
  // 本机 ffmpeg 是否支持 VVC：支持时 VVC 档也放行（走文件转码），不支持才按硬限制兜底
  const vvcSupported = await supportsVvc();
  const codecPlayable = (codec: string): boolean => !isUnplayableCodec(codec) || vvcSupported;

  const tiers = QUALITY_CHAIN[prefer];
  if (tiers !== undefined) {
    for (let i = 0; i < tiers.length; i += 1) {
      const want = tiers[i] ?? '360p';
      // 中间档失败不计入熔断计数：这是"上游没有这一档"，不是限流
      const stream = await resolveAppStream(episodeId, want, i === tiers.length - 1);
      if (stream !== null && codecPlayable(stream.codec)) {
        if (rankOf(stream.definition) !== rankOf(want)) {
          log.info(`上游没有 ${want}，这一集实际拿到 ${stream.definition}`);
        }
        return stream;
      }
      // 不支持 VVC 时，整集只有 ByteVC2（H.266）是硬限制：换档位、走 SDK 兜底都没用，
      // 直接抛带 code 的错误，别再起注定失败的转码/live 任务
      if (!vvcSupported && BVC2_ERROR_RE.test(lastAppError())) throw new Bvc2OnlyError();
    }
  } else {
    const direct = await resolveAppStream(episodeId, prefer);
    if (direct !== null && codecPlayable(direct.codec)) return direct;
    if (!vvcSupported && BVC2_ERROR_RE.test(lastAppError())) throw new Bvc2OnlyError();
  }

  const client = await getClient();
  const result = await withRetry('取流', () => client.resolvePlayback(episodeId), attempts);
  const streams = result.playback?.streams ?? [];
  if (streams.length === 0) return null;

  // SDK 兜底同样按编码过滤：bytevc2/vvc/h266 浏览器解不了；本机 ffmpeg 支持 VVC 时
  // 才放行给文件转码，绝不能作为直连 / copy 流；全部档位不可解时抛带稳定 code 的错误。
  const playable = streams.filter((s) => codecPlayable(s.codec ?? ''));
  if (playable.length === 0) {
    if (!vvcSupported) throw new Bvc2OnlyError();
    return null;
  }

  const chosen = playable[pickStream(playable, prefer)];
  if (chosen === undefined) return null;

  const available = [...new Set(streams.map((s) => s.definition ?? '').filter((d) => d !== ''))].sort(
    (a, b) => rankOf(a) - rankOf(b),
  );

  log.debug(
    `取流 ${episodeId}: ${chosen.definition ?? '?'}p ${chosen.codec ?? '?'} protected=${String(result.playback.protected)} prefer=${prefer} available=${available.join(',')}`,
  );

  return {
    episodeId,
    definition: chosen.definition ?? '原画',
    codec: chosen.codec ?? 'bytevc1',
    width: chosen.width ?? 0,
    height: chosen.height ?? 0,
    url: chosen.url ?? '',
    decryptionKey: result.contentKey?.key ?? '',
    protected: result.playback.protected === true,
    durationSec: result.playback.duration_seconds ?? 0,
    available,
  };
}
