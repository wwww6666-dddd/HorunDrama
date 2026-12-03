/**
 * 液态玻璃折射层。
 *
 * 参考并移植自 archisvaze/liquid-glass（MIT）的 SVG 位移图思路：
 * 用凸圆角 SDF + Snell 折射算出每像素的偏移量，生成 R/G 位移贴图，
 * 再通过 feDisplacementMap 作用在 backdrop-filter 上。这样背景是在
 * 玻璃边缘被真实弯折，而不是单纯加一层模糊。
 *
 * 原项目：https://github.com/archisvaze/liquid-glass
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { JSX, RefObject } from 'react';

export interface LiquidGlassOptions {
  /** CSS 圆角，内部会按元素实际尺寸夹取 */
  radius?: number;
  /** 边缘折射带宽度（px） */
  bezel?: number;
  /** 玻璃厚度，越大边缘弯曲越明显 */
  thickness?: number;
  /** 折射率，空气→玻璃约 1.5 */
  ior?: number;
  /** 背景模糊，保持很小，避免抹掉折射 */
  blur?: number;
  /** 背景饱和度 */
  saturation?: number;
  /** 位移强度倍率，控制“玻璃有多弯” */
  strength?: number;
  /** 位移贴图最大宽度，贴图会被拉伸到元素实际尺寸 */
  maxMapWidth?: number;
}

interface LiquidFilter {
  defs: string;
  filterId: string;
}

const DEFAULTS: Required<LiquidGlassOptions> = {
  radius: 24,
  bezel: 16,
  thickness: 36,
  ior: 1.55,
  blur: 0.35,
  saturation: 1.35,
  strength: 0.42,
  maxMapWidth: 900,
};

/** Apple 风格的凸圆角截面；x 从 0（边缘）到 1（中心）。 */
function convexSquircle(x: number): number {
  return Math.pow(1 - Math.pow(1 - x, 4), 0.25);
}

/**
 * 按斯涅尔定律算一条从边缘到中心的折射剖面。
 * 返回值单位是 px，后面会归一化进 R/G 通道。
 */
function refractionProfile(
  thickness: number,
  bezel: number,
  ior: number,
  samples = 128,
): Float64Array {
  const eta = 1 / ior;

  function refract(nx: number, ny: number): [number, number] | null {
    const dot = ny;
    const k = 1 - eta * eta * (1 - dot * dot);
    if (k < 0) return null;
    const sq = Math.sqrt(k);
    return [-(eta * dot + sq) * nx, eta - (eta * dot + sq) * ny];
  }

  const profile = new Float64Array(samples);
  for (let i = 0; i < samples; i += 1) {
    const x = i / samples;
    const y = convexSquircle(x);
    const delta = x < 1 ? 0.0001 : -0.0001;
    const y2 = convexSquircle(x + delta);
    const derivative = (y2 - y) / delta;
    const magnitude = Math.sqrt(derivative * derivative + 1);
    const refracted = refract(-derivative / magnitude, -1 / magnitude);
    if (refracted === null) {
      profile[i] = 0;
      continue;
    }
    const ray = refracted[1];
    profile[i] = ray === 0 ? 0 : refracted[0] * ((y * bezel + thickness) / ray);
  }
  return profile;
}

/**
 * 生成圆角矩形位移贴图。
 * 注意这里用缩略尺寸绘制，再由 feImage 拉伸到元素尺寸；
 * 折射剖面按真实元素尺寸计算，所以缩图不会改变弯曲幅度。
 */
function displacementMap(
  width: number,
  height: number,
  radius: number,
  bezel: number,
  profile: Float64Array,
  maxDisplacement: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return '';

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 128;
    data[i + 1] = 128;
    data[i + 2] = 0;
    data[i + 3] = 255;
  }

  const r = Math.max(1, Math.min(radius, width / 2, height / 2));
  const rSq = r * r;
  const r1Sq = (r + 1) * (r + 1);
  const rBSq = Math.max(r - bezel, 0) ** 2;
  const innerWidth = width - r * 2;
  const innerHeight = height - r * 2;
  const samples = profile.length;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const localX = x < r ? x - r : x >= width - r ? x - r - innerWidth : 0;
      const localY = y < r ? y - r : y >= height - r ? y - r - innerHeight : 0;
      const distanceSq = localX * localX + localY * localY;
      if (distanceSq > r1Sq || distanceSq < rBSq) continue;

      const distance = Math.sqrt(distanceSq);
      const fromSide = r - distance;
      const opacity =
        distanceSq < rSq
          ? 1
          : 1 - (distance - Math.sqrt(rSq)) / (Math.sqrt(r1Sq) - Math.sqrt(rSq));
      if (opacity <= 0 || distance === 0) continue;

      const cos = localX / distance;
      const sin = localY / distance;
      const index = Math.min(Math.floor((fromSide / bezel) * samples), samples - 1);
      const displacement = profile[index] ?? 0;
      const dx = (-cos * displacement) / maxDisplacement;
      const dy = (-sin * displacement) / maxDisplacement;
      const offset = (y * width + x) * 4;
      data[offset] = Math.round(128 + dx * 127 * opacity);
      data[offset + 1] = Math.round(128 + dy * 127 * opacity);
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

/** 生成一个元素专属的滤镜定义。 */
function buildLiquidFilter(
  id: string,
  width: number,
  height: number,
  options: Required<LiquidGlassOptions>,
): LiquidFilter {
  const radius = Math.max(2, Math.min(options.radius, width / 2, height / 2));
  const bezel = Math.max(1, Math.min(options.bezel, radius - 1, Math.min(width, height) / 2 - 1));
  const profile = refractionProfile(options.thickness, bezel, options.ior);
  const maxDisplacement = Math.max(...Array.from(profile, Math.abs)) || 1;
  const scale = maxDisplacement * options.strength;

  const mapScale = Math.min(1, options.maxMapWidth / width);
  const mapWidth = Math.max(2, Math.round(width * mapScale));
  const mapHeight = Math.max(2, Math.round(height * mapScale));
  const mapRadius = radius * mapScale;
  const mapBezel = bezel * mapScale;
  const map = displacementMap(mapWidth, mapHeight, mapRadius, mapBezel, profile, maxDisplacement);

  const defs = `<filter id="${id}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceGraphic" stdDeviation="${options.blur.toFixed(2)}" result="blurred" />
<feImage href="${map}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map" />
<feDisplacementMap in="blurred" in2="map" scale="${scale.toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="refracted" />
<feColorMatrix in="refracted" type="saturate" values="${options.saturation.toFixed(2)}" />
</filter>`;

  return { defs, filterId: id };
}

/**
 * 监听元素尺寸，生成并挂载液态玻璃滤镜。
 * 返回的 defs 必须渲染到同一文档内；元素自身通过 CSS 变量 --liquid-filter 引用。
 */
export function useLiquidGlass(
  ref: RefObject<HTMLElement | null>,
  idPrefix: string,
  options: LiquidGlassOptions = {},
): { filterId: string; defs: string; ready: boolean } {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const filterId = `liquid-${idPrefix}-${reactId}`;
  const [state, setState] = useState<LiquidFilter>({ defs: '', filterId });
  const [ready, setReady] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const rebuild = useCallback((): void => {
    const element = ref.current;
    if (element === null) return;
    const rect = element.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (width < 2 || height < 2) return;

    const merged = { ...DEFAULTS, ...optionsRef.current };
    const filter = buildLiquidFilter(filterId, width, height, merged);
    setState(filter);
    setReady(true);
    element.dataset.liquid = 'true';
    element.style.setProperty('--liquid-filter', `url(#${filterId})`);
  }, [filterId, ref]);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    let frame = 0;
    let timer = 0;
    let lastWidth = 0;
    let lastHeight = 0;

    const run = (): void => {
      const rect = element.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      rebuild();
    };

    const schedule = (): void => {
      if (timer !== 0) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(run);
      }, 120);
    };

    frame = window.requestAnimationFrame(run);
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer.disconnect();
      element.removeAttribute('data-liquid');
      element.style.removeProperty('--liquid-filter');
    };
  }, [ref, rebuild]);

  return { filterId, defs: state.defs, ready };
}

/** 滤镜定义不能放在 display:none / 0 尺寸容器里以外的地方，这里统一渲染成 0 尺寸 SVG。 */
export function LiquidGlassDefs({ defs }: { defs: string }): JSX.Element | null {
  if (defs === '') return null;
  return (
    <svg className="liquid-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs dangerouslySetInnerHTML={{ __html: defs }} />
    </svg>
  );
}
