const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const srcRoot = path.join(__dirname, '..');
const feedSrc = fs.readFileSync(path.join(srcRoot, 'views/Feed.tsx'), 'utf8');
const layerSrc = fs.readFileSync(path.join(srcRoot, 'ui/DanmakuLayer.tsx'), 'utf8');
const hookSrc = fs.readFileSync(path.join(srcRoot, 'hooks/useDanmaku.ts'), 'utf8');

test('recommend side list auto-loads without a visible load-more footer', () => {
  assert.match(feedSrc, /className="feedv__side-list"[\s\S]*?onScroll=\{onSideScroll\}/);
  assert.doesNotMatch(feedSrc, /feedv__side-foot|feedv__side-more|feedv__side-done/);
  assert.match(feedSrc, /load\(false\)/);
});

test('recommend slide starts without waiting for the whole upgrade', () => {
  assert.match(feedSrc, /api\.play\(item\.episodeId, quality, true, CAN_PLAY_HEVC, false, false\)/);
  assert.doesNotMatch(feedSrc, /api\.play\(item\.episodeId, quality, true, CAN_PLAY_HEVC, false, true\)/);
});

test('danmaku resets on seek and has an animation-end watchdog', () => {
  assert.match(layerSrc, /lastSeekClock/);
  assert.match(layerSrc, /Math\.abs\(delta\) > 1500/);
  assert.match(layerSrc, /bornAt/);
  assert.match(layerSrc, /effectivePaused/);
  assert.match(layerSrc, /setLive\(\(prev\) => prev\.filter\(\(it\) => now - it\.bornAt < 9800\)\)/);
});

test('danmaku ignores stale requests after switching episodes', () => {
  assert.match(hookSrc, /const seq = useRef\(0\)/);
  assert.match(hookSrc, /if \(run !== seq\.current\) return/);
  assert.match(hookSrc, /seq\.current \+= 1/);
});

test('modal close buttons stop pointer/click propagation', () => {
  const files = [
    'ui/DetailDrawer.tsx',
    'ui/LoginDialog.tsx',
    'ui/RewardDialog.tsx',
    'ui/ShareDialog.tsx',
    'ui/UpdateCard.tsx',
    'ui/PlayerBarExtras.tsx',
  ];
  for (const rel of files) {
    const code = fs.readFileSync(path.join(srcRoot, rel), 'utf8');
    assert.match(code, /onPointerDown=\{/, rel);
    assert.match(code, /stopPropagation\(\)/, rel);
  }
});

test('corrupt anonymous device profile is quarantined before SDK boot', () => {
  const clientSrc = fs.readFileSync(path.join(srcRoot, '../../core/src/sources/client.ts'), 'utf8');
  assert.ok(clientSrc.includes("raw.includes('\\0')"));
  assert.match(clientSrc, /renameSync\(PROFILE_PATH, `\$\{PROFILE_PATH\}\.corrupt-/);
  assert.match(clientSrc, /export function getClient\(\): Promise<Client> \{\n  ensureProfile\(\);/);
});

test('v5 signing falls back to JS SM3 when Electron BoringSSL lacks it', () => {
  const signSrc = fs.readFileSync(path.join(srcRoot, '../../core/src/upstream/hongguoweb/core/pure-sign.js'), 'utf8');
  assert.match(signSrc, /require\('\.\/sm3'\)/);
  assert.match(signSrc, /function sm3\(data\) \{\r?\n  return Sm3\.sm3\(data\);/);
  assert.doesNotMatch(signSrc, /缺少 SM3 算法支持/);
});

test('downloads page provides bulk pause, resume and delete', () => {
  const code = fs.readFileSync(path.join(srcRoot, 'views/Downloads.tsx'), 'utf8');
  assert.ok(code.includes("bulkAct('pause', activeItems, '全部暂停')"));
  assert.ok(code.includes("bulkAct('resume', resumableItems, '全部继续')"));
  assert.ok(code.includes("bulkAct('remove', data?.items ?? [], '全部删除')"));
  assert.ok(code.includes("label.startsWith('全部') ? '删除全部' : '删除选中的'"));
  assert.ok(code.includes('并删除本地文件？此操作不可撤销。'));
});

test('downloads page supports multi-select with row checkboxes and selected actions', () => {
  const code = fs.readFileSync(path.join(srcRoot, 'views/Downloads.tsx'), 'utf8');
  assert.ok(code.includes('const [selectMode, setSelectMode] = useState(false)'));
  assert.ok(code.includes('const [selected, setSelected] = useState<Set<string>>'));
  assert.ok(code.includes('data-selectable={selectMode}'));
  assert.ok(code.includes("bulkAct('pause', selectedRunning, '暂停选中')"));
  assert.ok(code.includes("bulkAct('resume', selectedResumable, '继续选中')"));
  assert.ok(code.includes("bulkAct('remove', selectedItems, '删除选中')"));
  assert.ok(code.includes('全选当前'));
  assert.ok(code.includes('清空选择'));
});

test('detail drawer supports multi-select episode downloads', () => {
  const code = fs.readFileSync(path.join(srcRoot, 'ui/DetailDrawer.tsx'), 'utf8');
  assert.ok(code.includes('const [selectMode, setSelectMode] = useState(false)'));
  assert.ok(code.includes('const downloadSelected = async (): Promise<void> =>'));
  assert.ok(code.includes('多选下载'));
  assert.ok(code.includes('下载选中'));
  assert.ok(code.includes("data-select-mode={selectMode}"));
  assert.match(code, /if \(selectMode\) \{\s*toggleEpisode\(ep\.episodeId\);\s*return;/);
});

test('play page has a detail button that pauses before opening the drawer', () => {
  const code = fs.readFileSync(path.join(srcRoot, 'views/Play.tsx'), 'utf8');
  const app = fs.readFileSync(path.join(srcRoot, 'App.tsx'), 'utf8');
  assert.ok(code.includes('IconInfo'));
  assert.ok(code.includes('const openSeriesDetail = (): void => {'));
  assert.match(code, /playerRef\.current\?\.pause\(\);\s*openDetail\(route\.seriesId\)/);
  assert.ok(code.includes('<em>详情</em>'));
  assert.match(app, /<Play route=\{playRoute\} \/>\s*\{detailId !== null && <DetailDrawer seriesId=\{detailId\} \/>\}/);
});

test('recommend feed upgrades openhongguo and keeps batch detail diagnostics', () => {
  const corePkg = JSON.parse(fs.readFileSync(path.join(srcRoot, '../../core/package.json'), 'utf8'));
  const vendorPkg = JSON.parse(fs.readFileSync(path.join(srcRoot, '../../desktop/vendor/openhongguo/package.json'), 'utf8'));
  assert.equal(corePkg.dependencies.openhongguo, '^0.4.1');
  assert.equal(vendorPkg.version, '0.4.1');
  const feed = fs.readFileSync(path.join(srcRoot, '../../core/src/sources/feed.ts'), 'utf8');
  assert.match(feed, /client\.getSeriesBatch\(ids\)/);
  assert.ok(feed.includes('推荐流详情返回'));
  assert.ok(feed.includes('推荐流组装'));
});

test('downloads page merges seasons of the same drama into one card', () => {
  const code = fs.readFileSync(path.join(srcRoot, 'views/Downloads.tsx'), 'utf8');
  assert.match(code, /buildGroups\(items\)/);
  assert.match(code, /item\.groupKey/);
  assert.ok(code.includes('className="dl-group"'));
  assert.ok(code.includes('group.seasons.map'));
  assert.ok(code.includes('group.seasons.length > 1'));
});

test('downloads use drama folder and season-aware filenames', () => {
  const manager = fs.readFileSync(path.join(srcRoot, '../../core/src/media/downloads.ts'), 'utf8');
  assert.match(manager, /seriesDir\(row\.seriesTitle\)/);
  assert.match(manager, /downloadFileStem\(row\.seriesTitle, row\.episodeNo\)/);
  assert.match(manager, /migrateDownloadFolders\(\)/);
  const store = fs.readFileSync(path.join(srcRoot, '../../core/src/store/downloads.ts'), 'utf8');
  assert.match(store, /groupTitle: names\.groupTitle/);
  const names = fs.readFileSync(path.join(srcRoot, '../../core/src/media/series-name.ts'), 'utf8');
  assert.ok(names.includes('SEASON_SUFFIX'));
  assert.ok(names.includes('groupKeyOf'));
});

