/**
 * 把「同一部剧的不同季」归到同一个分组。
 *
 * 上游的季标题并不统一：有的用「XXX第二季」，有的用「XXX：第二季」，
 * 同一个剧甚至会在标点上不一致。这里只做展示分组与下载目录命名，
 * 不改 seriesId，也不改播放/接口语义。
 */

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const CN_UNITS: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
};

function parseSeasonNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let current = 0;
  for (const ch of text) {
    if (CN_DIGITS[ch] !== undefined) {
      current = CN_DIGITS[ch];
    } else if (CN_UNITS[ch] !== undefined) {
      const unit = CN_UNITS[ch];
      total += (current === 0 ? 1 : current) * unit;
      current = 0;
    } else {
      return 0;
    }
  }
  return total + current;
}

const SEASON_SUFFIX = /(?:\s*[：:·\-—]\s*)?第\s*([0-9一二三四五六七八九十百千零〇两]+)\s*季\s*$/;
const SEASON_PREFIX = /^第\s*([0-9一二三四五六七八九十百千零〇两]+)\s*季\s*[：:·\-—\s]*/;
const SEASON_EN_SUFFIX = /(?:\s*[：:·\-—]\s*)?Season\s*(\d+)\s*$/i;

/** 只用于分组 key，不展示给用户。 */
function groupKeyOf(title: string): string {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s:：,，.。·\-—_!！?？'"“”‘’（）()\[\]【】]/g, '');
}

export interface SeriesNameParts {
  /** 去掉季标记后的剧名，用作卡片标题和下载文件夹名。 */
  groupTitle: string;
  /** 标点/空格归一化后的分组 key。 */
  groupKey: string;
  /** 例如「第二季」；没有季标记时为空。 */
  seasonLabel: string;
  /** 季序号，用于排序；没有季标记时为 0。 */
  seasonNumber: number;
}

export function splitSeriesTitle(value: string): SeriesNameParts {
  const raw = String(value ?? '').trim();
  let base = raw;
  let seasonLabel = '';
  let seasonNumber = 0;

  const suffix = raw.match(SEASON_SUFFIX);
  if (suffix !== null) {
    const token = suffix[1] ?? '';
    seasonLabel = `第${token}季`;
    seasonNumber = parseSeasonNumber(token);
    base = raw.slice(0, suffix.index ?? raw.length).trim();
  } else {
    const prefix = raw.match(SEASON_PREFIX);
    if (prefix !== null) {
      const token = prefix[1] ?? '';
      seasonLabel = `第${token}季`;
      seasonNumber = parseSeasonNumber(token);
      base = raw.slice(prefix[0].length).trim();
    } else {
      const en = raw.match(SEASON_EN_SUFFIX);
      if (en !== null) {
        const token = en[1] ?? '';
        seasonLabel = `Season ${token}`;
        seasonNumber = Number(token);
        base = raw.slice(0, en.index ?? raw.length).trim();
      }
    }
  }

  base = base.replace(/[\s:：,，.。·\-—]+$/g, '').trim();
  if (base === '') base = raw;
  return {
    groupTitle: base,
    groupKey: groupKeyOf(base),
    seasonLabel,
    seasonNumber,
  };
}

/** 下载任务在下载目录下的剧集文件夹名（优先保留剧名原始标点）。 */
export function seriesFolderName(value: string): string {
  return splitSeriesTitle(value).groupTitle;
}

/** 下载任务内的文件名；同一剧的多季共用文件夹时，用季标记避免第 1 集重名。 */
export function downloadFileStem(value: string, episodeNo: number): string {
  const { seasonLabel } = splitSeriesTitle(value);
  return `${seasonLabel === '' ? '' : `${seasonLabel} `}第${episodeNo}集`;
}
