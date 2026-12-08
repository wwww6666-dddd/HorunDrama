/**
 * ByteVC2 / VVC 片源归一化：解密（CENC AES-128-CTR）→ 剥离加密信令 → 私有 bv2C 配置盒
 * 改写为标准 vvc1 / vvcC，再交给带 VVC 解码器的新版 ffmpeg 转 H.264。
 *
 * 容器工具全部来自 upstream hongguoweb/core/mp4.js（只读依赖，MIT，本文件不改它一个字）。
 *
 * 失败口径：
 *  - 任一加密轨解密数 ≠ 样本数 / 解密抛错      → reason 'decrypt'
 *  - stripEncryption 布局不符（moov 在尾部等）→ reason 'strip'
 *  - normalizeByteVc2 改写失败                → reason 'normalize'
 *  - 读写异常                                 → reason 'io'
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createLogger } from '../util/log.ts';

const log = createLogger('vvc-normalize');

/** 上游业务字段 / mp4 样本条目里可能出现的 VVC 系编码名。 */
const VVC_CODEC = /^(bytevc2|bvc2|vvc|vvc1|vvi1|h266|h\.266)$/i;

export function isVvcCodec(codec: string): boolean {
  return VVC_CODEC.test(codec.trim().toLowerCase());
}

interface NormalizeTrack {
  handler: string | null;
  sampleCount: number;
  ivs: string[] | null;
  constantIv: string | null;
  kid: string | null;
}

interface DecryptResult {
  decrypted: number;
  total: number;
}

interface Mp4Module {
  analyzeEncryptedTracks: (buf: Buffer) => { tracks: NormalizeTrack[] };
  decryptTrack: (buf: Buffer, track: NormalizeTrack, keyHex: string, baseIvHex: string | null) => DecryptResult;
  stripEncryption: (inPath: string, outPath: string) => boolean;
  normalizeByteVc2: (file: string) => boolean;
}

let mp4: Mp4Module | null = null;

function loadMp4(): Mp4Module {
  if (mp4 === null) {
    const require = createRequire(import.meta.url);
    mp4 = require(path.join(import.meta.dirname, '..', 'upstream', 'hongguoweb', 'core', 'mp4.js')) as Mp4Module;
  }
  return mp4;
}

export interface NormalizeResult {
  ok: boolean;
  /** 失败阶段：decrypt / strip / normalize / io；成功时缺省 */
  reason?: string;
}

function trackEncrypted(track: NormalizeTrack): boolean {
  return track.kid !== null || (track.ivs !== null && track.ivs.length > 0) || track.constantIv !== null;
}

/**
 * 把加密 ByteVC2 原件归一成标准 VVC 明文 mp4。
 *
 * 单集 1080p 约 12–40MB，整文件读入内存（峰值约 2× 文件）；中间文件随产物名走，结束即清理。
 *
 * @param srcPath    加密原件路径
 * @param outPath    归一化明文输出路径
 * @param keyHex     16 字节 content key 的 hex；未加密文件可为空串；加密轨缺 key 直接判失败
 */
export async function normalizeVvcFile(
  srcPath: string,
  outPath: string,
  keyHex: string,
): Promise<NormalizeResult> {
  const mod = loadMp4();
  let stripPath = '';
  try {
    const buf = fs.readFileSync(srcPath);
    const analysis = mod.analyzeEncryptedTracks(buf);
    const tracks = analysis.tracks.filter((t) => t.handler === 'vide' || t.handler === 'soun');

    for (const track of tracks) {
      // 未加密轨（protected=false / 无 IV）跳过解密，直接沿用原文件
      if (!trackEncrypted(track)) continue;
      // 加密轨却拿不到 content key：不能把密文当明文剥壳交 ffmpeg（花屏还可能被缓存）
      if (keyHex === '') {
        log.warn(`加密轨缺 content key ${path.basename(srcPath)}`);
        return { ok: false, reason: 'decrypt' };
      }
      let result: DecryptResult;
      try {
        result = mod.decryptTrack(buf, track, keyHex, null);
      } catch (err) {
        log.warn(`VVC 轨解密抛错 ${path.basename(srcPath)}：${(err as Error).message}`);
        return { ok: false, reason: 'decrypt' };
      }
      if (result.decrypted !== result.total) {
        log.warn(`VVC 轨解密不完整 ${result.decrypted}/${result.total} ${path.basename(srcPath)}`);
        return { ok: false, reason: 'decrypt' };
      }
    }

    fs.writeFileSync(outPath, buf);

    // 减壳：剥掉 encv/enca、sinf、senc、pssh 等加密信令；布局不符（moov 在尾部等）返回 false
    stripPath = `${outPath}.strip.mp4`;
    if (!mod.stripEncryption(outPath, stripPath)) {
      return { ok: false, reason: 'strip' };
    }
    await fsp.copyFile(stripPath, outPath);

    // 私有 bv2C 配置盒 → 标准 vvc1/vvcC；码流本身不动
    if (!mod.normalizeByteVc2(outPath)) {
      return { ok: false, reason: 'normalize' };
    }
    return { ok: true };
  } catch (err) {
    log.warn(`VVC 归一化异常 ${path.basename(srcPath)}：${(err as Error).message}`);
    return { ok: false, reason: 'io' };
  } finally {
    if (stripPath !== '') {
      await fsp.rm(stripPath, { force: true }).catch(() => undefined);
    }
  }
}
