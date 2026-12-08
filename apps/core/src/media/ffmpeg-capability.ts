/**
 * ffmpeg 解码能力探测：进程内只跑一次 `ffmpeg -decoders`，缓存是否支持 VVC（H.266）。
 *
 * 不阻塞启动：懒加载，模块顶层不 spawn；探测失败 / 超时 / 退出码非 0 一律按「不支持」处理。
 * findFfmpeg 沿用 transcode.ts 的解析结果，不另复制一份。
 */
import { spawn } from 'node:child_process';
import { findFfmpeg } from './transcode.ts';
import { createLogger } from '../util/log.ts';

const log = createLogger('ffmpeg-capability');

/** 探测超时：旧机器 / 打包资源里的 ffmpeg 启动慢也不能把播放链路挂住 */
const PROBE_TIMEOUT_MS = 8_000;

let cached: Promise<boolean> | null = null;

function probe(): Promise<boolean> {
  return new Promise((resolve) => {
    const ffmpeg = findFfmpeg();
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(ffmpeg, ['-hide_banner', '-decoders'], { windowsHide: true });
    } catch {
      resolve(false);
      return;
    }

    let settled = false;
    let out = '';
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const onData = (chunk: string): void => {
      out += chunk;
      if (out.length > 1_000_000) out = out.slice(-1_000_000);
    };

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('error', () => finish(false));
    child.on('close', (code) => {
      if (code !== 0) {
        finish(false);
        return;
      }
      // `-decoders` 行格式：`<6 位 flags> <decoder> <description>`，例如
      // ` V....D vvc   VVC (Versatile Video Coding)`；解码器名精确等于 vvc 才算支持
      const supported = out.split(/\r?\n/).some((line) => {
        const m = /^\s*[A-Z.]{6}\s+(\S+)/.exec(line);
        return m?.[1] !== undefined && m[1].toLowerCase() === 'vvc';
      });
      log.info(`ffmpeg VVC 解码能力：${supported ? '支持' : '不支持'}`);
      finish(supported);
    });

    setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* 进程已退出 */
      }
      finish(false);
    }, PROBE_TIMEOUT_MS).unref?.();
  });
}

/** 本机 ffmpeg 是否带 VVC 解码器；进程内只探测一次，结果缓存复用。 */
export function supportsVvc(): Promise<boolean> {
  cached ??= probe();
  return cached;
}

/** 测试用：清掉缓存，下次调用重新探测。 */
export function resetFfmpegCapability(): void {
  cached = null;
}
