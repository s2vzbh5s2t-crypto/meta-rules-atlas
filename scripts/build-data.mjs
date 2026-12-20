#!/usr/bin/env node
/**
 * Build the static dataset used by Meta Rules Atlas.
 *
 *   node scripts/build-data.mjs                 # download latest `meta` branch tarball, build
 *   node scripts/build-data.mjs --source <dir>  # build from a local checkout of the `meta` branch
 *   node scripts/build-data.mjs --out <dir>     # write the generated JSON somewhere else than public/data
 *
 * Outputs go to public/data by default and are plain static files, ready for Cloudflare Pages / Workers assets.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(__dirname, '.cache');
const REPO = 'MetaCubeX/meta-rules-dat';
const BRANCH = 'meta';

const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
const sourceArg = argValue('--source');
const outArg = argValue('--out');
const OUT_DIR = outArg ? path.resolve(outArg) : path.join(ROOT, 'public', 'data');

function log(...parts) {
  console.log('[data]', ...parts);
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function gzipSize(value) {
  return zlib.gzipSync(Buffer.from(value), { level: 9 }).length;
}

async function fetchUpstreamInfo(sourceDir) {
  // Local git metadata is the most reliable when a checkout is available.
  let commit = '';
  let updatedAt = '';
  if (sourceDir) {
    try {
      const gitOpts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
      commit = execFileSync('git', ['-C', sourceDir, 'rev-parse', 'HEAD'], gitOpts).trim();
      updatedAt = execFileSync('git', ['-C', sourceDir, 'log', '-1', '--format=%cI'], gitOpts).trim();
    } catch {
      // Not a git checkout – fall back to the API below.
    }
  }
  if (!commit || !updatedAt) {
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/branches/${BRANCH}`, {
        headers: { 'User-Agent': 'meta-rules-atlas-data-builder', Accept: 'application/vnd.github+json' },
      });
      if (res.ok) {
        const json = await res.json();
        commit ||= json.commit?.sha ?? '';
        updatedAt ||= json.commit?.commit?.committer?.date ?? '';
      }
    } catch {
      // Offline builds still work; metadata degrades gracefully.
    }
  }
  return { commit: commit || 'unknown', updatedAt: updatedAt || null };
}

async function fetchAndExtractSource() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const tgz = path.join(CACHE_DIR, 'meta-branch.tar.gz');
  const extractDir = path.join(CACHE_DIR, 'meta-branch');
  const url = `https://codeload.github.com/${REPO}/tar.gz/refs/heads/${BRANCH}`;
  log('downloading', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download tarball: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(tgz, buf);
  log('downloaded', fmtBytes(buf.length));
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xzf', tgz, '-C', extractDir, '--strip-components=1'], { stdio: 'inherit' });
  return extractDir;
}

function listDir(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile());
}

function readLines(file) {
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function fileSize(file) {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

/**
 * Size of a text artifact exactly as published upstream (LF line endings).
 * A Windows git checkout with autocrlf=true expands LF to CRLF on disk, which would
 * otherwise inflate every .list / .yaml size by one byte per line.
 */
function textFileSize(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch {
    return 0;
  }
  let crlf = 0;
  for (let i = 1; i < buf.length; i += 1) {
    if (buf[i] === 10 && buf[i - 1] === 13) crlf += 1;
  }
  return buf.length - crlf;
}

function classifyGeosite(name) {
  const at = name.indexOf('@');
  const base = at === -1 ? name : name.slice(0, at);
  const attrs = at === -1 ? [] : name.slice(at + 1).split('@').filter(Boolean);
  let group = 'service';
  if (base.startsWith('category-')) group = 'category';
  else if (base === 'cn' || base.startsWith('geolocation-')) group = 'region';
  return { base, attrs, group };
}

function classifyGeoip(name) {
  return { base: name, attrs: [], group: /^[a-z]{2}$/.test(name) ? 'country' : 'special' };
}

function buildStandardCollection({ kind, variant, dir, name }) {
  const baseDir = path.join(dir, name);
  const listFile = `${baseDir}.list`;
  const lines = readLines(listFile);
  const info = kind === 'geosite' ? classifyGeosite(name) : classifyGeoip(name);
  const sizes = { list: textFileSize(listFile) };
  for (const ext of ['mrs', 'yaml']) {
    const s = ext === 'yaml' ? textFileSize(`${baseDir}.${ext}`) : fileSize(`${baseDir}.${ext}`);
    if (s) sizes[ext] = s;
  }
  const record = {
    id: `${kind === 'geosite' ? (variant === 'lite' ? 'geosite-lite' : 'geosite') : variant === 'lite' ? 'geoip-lite' : 'geoip'}/${name}`,
    kind,
    variant,
    name,
    base: info.base,
    attrs: info.attrs,
    group: info.group,
    count: lines.length,
    sizes,
  };
  if (kind === 'geosite') {
    let suffix = 0;
    let exact = 0;
    for (const line of lines) {
      if (line.startsWith('+.')) suffix += 1;
      else exact += 1;
    }
    record.suffixCount = suffix;
    record.exactCount = exact;
  } else {
    let v4 = 0;
    let v6 = 0;
    for (const line of lines) {
      if (line.includes(':')) v6 += 1;
      else v4 += 1;
    }
    record.v4Count = v4;
    record.v6Count = v6;
  }
  return { record, lines };
}

function emptyTotals() {
  return { collections: 0, entries: 0, bytes: { list: 0, mrs: 0, yaml: 0 } };
}

function addToTotals(totals, record) {
  totals.collections += 1;
  totals.entries += record.count;
  totals.bytes.list += record.sizes.list || 0;
  totals.bytes.mrs += record.sizes.mrs || 0;
  totals.bytes.yaml += record.sizes.yaml || 0;
}

function addStat(map, key, record, label) {
  let item = map.get(key);
  if (!item) {
    item = { key, label, collections: 0, entries: 0 };
    map.set(key, item);
  }
  item.collections += 1;
  item.entries += record.count;
}

async function main() {
  const startedAt = Date.now();
  const sourceDir = sourceArg ? path.resolve(sourceArg) : await fetchAndExtractSource();
  log('source:', sourceDir);
  for (const required of ['geo/geosite', 'geo/geoip', 'geo-lite/geosite', 'geo-lite/geoip', 'asn']) {
    if (!fs.existsSync(path.join(sourceDir, required))) {
      throw new Error(`Missing required directory in source: ${required}`);
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const collections = [];
  const geositeData = {};
  const geoV4 = {};
  const geoV6 = {};
  const domains = {};

  // -------- GeoSite (full + lite) --------
  const geositeGroupLabels = { category: '类别规则', region: '地区规则', service: '服务与品牌' };
  const geositeGroupStats = new Map();
  const attrLabels = {
    cn: '中国大陆属性',
    '!cn': '非中国大陆属性',
    ads: '广告属性',
    telemetry: '遥测 / 上报属性',
  };
  const attrStats = new Map();
  let geositeFullEntries = 0;
  let geositeLiteEntries = 0;
  for (const [variant, rel] of [
    ['full', 'geo/geosite'],
    ['lite', 'geo-lite/geosite'],
  ]) {
    const dir = path.join(sourceDir, rel);
    const names = listDir(dir)
      .filter((d) => d.name.endsWith('.list'))
      .map((d) => d.name.slice(0, -5))
      .sort();
    for (const name of names) {
      const { record, lines } = buildStandardCollection({ kind: 'geosite', variant, dir, name });
      collections.push(record);
      domains[record.id] = lines.join('\n');
      if (variant === 'full') geositeFullEntries += record.count;
      else geositeLiteEntries += record.count;
      addStat(geositeGroupStats, record.group, record, geositeGroupLabels[record.group]);
      for (const a of record.attrs) addStat(attrStats, a, record, attrLabels[a] || `${a} 属性`);
    }
  }

  // -------- GeoIP (full + lite) --------
  const geoipGroupLabels = { country: '国家 / 地区', special: '特殊用途' };
  const geoipGroupStats = new Map();
  let geoipFullEntries = 0;
  let geoipLiteEntries = 0;
  for (const [variant, rel] of [
    ['full', 'geo/geoip'],
    ['lite', 'geo-lite/geoip'],
  ]) {
    const dir = path.join(sourceDir, rel);
    const names = listDir(dir)
      .filter((d) => d.name.endsWith('.list'))
      .map((d) => d.name.slice(0, -5))
      .sort();
    for (const name of names) {
      const { record, lines } = buildStandardCollection({ kind: 'geoip', variant, dir, name });
      collections.push(record);
      if (variant === 'full') geoipFullEntries += record.count;
      else geoipLiteEntries += record.count;
      addStat(geoipGroupStats, record.group, record, geoipGroupLabels[record.group]);
      const v4 = [];
      const v6 = [];
      for (const line of lines) (line.includes(':') ? v6 : v4).push(line);
      if (v4.length) geoV4[record.id] = v4.join('\n');
      if (v6.length) geoV6[record.id] = v6.join('\n');
    }
  }

  // -------- ASN --------
  const asnDir = path.join(sourceDir, 'asn');
  const asnEntries = listDir(asnDir).filter((d) => d.name.endsWith('.list'));
  const asnRecords = [];
  const asnV4 = {};
  const asnV6 = {};
  for (const d of asnEntries) {
    const name = d.name.slice(0, -5);
    const numMatch = /^AS(\d+)$/.exec(name);
    if (!numMatch) continue;
    const num = Number(numMatch[1]);
    const listPath = path.join(asnDir, d.name);
    const lines = readLines(listPath);
    const mrsSize = fileSize(path.join(asnDir, `${name}.mrs`));
    const v4 = [];
    const v6 = [];
    for (const line of lines) (line.includes(':') ? v6 : v4).push(line);
    if (v4.length) asnV4[name] = v4.join('\n');
    if (v6.length) asnV6[name] = v6.join('\n');
    asnRecords.push({ num, name, count: lines.length, list: textFileSize(listPath), mrs: mrsSize });
  }
  asnRecords.sort((a, b) => a.num - b.num);

  // -------- Totals & metadata --------
  const totals = {
    all: emptyTotals(),
    geositeFull: emptyTotals(),
    geositeLite: emptyTotals(),
    geoipFull: emptyTotals(),
    geoipLite: emptyTotals(),
    asn: emptyTotals(),
  };
  for (const c of collections) {
    addToTotals(totals.all, c);
    addToTotals(c.kind === 'geosite' ? (c.variant === 'full' ? totals.geositeFull : totals.geositeLite) : c.variant === 'full' ? totals.geoipFull : totals.geoipLite, c);
  }
  for (const a of asnRecords) {
    const record = { count: a.count, sizes: { list: a.list, mrs: a.mrs } };
    addToTotals(totals.all, record);
    addToTotals(totals.asn, record);
  }

  const upstream = await fetchUpstreamInfo(sourceArg ? sourceDir : undefined);
  const meta = {
    repo: REPO,
    branch: BRANCH,
    commit: upstream.commit,
    commitShort: upstream.commit === 'unknown' ? 'unknown' : upstream.commit.slice(0, 7),
    updatedAt: upstream.updatedAt,
    generatedAt: new Date().toISOString(),
    counts: {
      collections: totals.all.collections,
      entries: totals.all.entries,
      geosite: totals.geositeFull.collections + totals.geositeLite.collections,
      geositeFull: totals.geositeFull.collections,
      geositeLite: totals.geositeLite.collections,
      geoip: totals.geoipFull.collections + totals.geoipLite.collections,
      geoipFull: totals.geoipFull.collections,
      geoipLite: totals.geoipLite.collections,
      asn: asnRecords.length,
    },
    entries: {
      all: totals.all.entries,
      geosite: geositeFullEntries + geositeLiteEntries,
      geositeFull: geositeFullEntries,
      geositeLite: geositeLiteEntries,
      geoip: geoipFullEntries + geoipLiteEntries,
      geoipFull: geoipFullEntries,
      geoipLite: geoipLiteEntries,
      asn: totals.asn.entries,
    },
    bytes: {
      all: totals.all.bytes,
      geosite: {
        list: totals.geositeFull.bytes.list + totals.geositeLite.bytes.list,
        mrs: totals.geositeFull.bytes.mrs + totals.geositeLite.bytes.mrs,
        yaml: totals.geositeFull.bytes.yaml + totals.geositeLite.bytes.yaml,
      },
      geoip: {
        list: totals.geoipFull.bytes.list + totals.geoipLite.bytes.list,
        mrs: totals.geoipFull.bytes.mrs + totals.geoipLite.bytes.mrs,
        yaml: totals.geoipFull.bytes.yaml + totals.geoipLite.bytes.yaml,
      },
      asn: totals.asn.bytes,
    },
    geositeGroups: [...geositeGroupStats.values()],
    geoipGroups: [...geoipGroupStats.values()],
    attrs: [...attrStats.entries()]
      .map(([key, value]) => ({ key, label: attrLabels[key] || `${key} 属性`, collections: value.collections, entries: value.entries }))
      .sort((a, b) => b.collections - a.collections),
    topAsn: [...asnRecords]
      .sort((a, b) => b.count - a.count || a.num - b.num)
      .slice(0, 10)
      .map((a) => ({ name: a.name, num: a.num, count: a.count, list: a.list, mrs: a.mrs })),
  };

  // -------- Write files --------
  const write = (name, content) => {
    const file = path.join(OUT_DIR, name);
    if (typeof content === 'string') fs.writeFileSync(file, content);
    else fs.writeFileSync(file, JSON.stringify(content));
    const size = fs.statSync(file).size;
    const gz = gzipSize(fs.readFileSync(file));
    log(`${name.padEnd(20)} ${fmtBytes(size).padStart(10)}  gzip ${fmtBytes(gz).padStart(9)}`);
    return { size, gz };
  };

  const outputs = {};
  outputs['catalog.json'] = write('catalog.json', { meta, collections });
  outputs['asn.json'] = write('asn.json', {
    count: asnRecords.length,
    nums: asnRecords.map((a) => a.num),
    counts: asnRecords.map((a) => a.count),
    list: asnRecords.map((a) => a.list),
    mrs: asnRecords.map((a) => a.mrs),
  });
  outputs['domains.json'] = write('domains.json', domains);
  outputs['ip-geo-v4.json'] = write('ip-geo-v4.json', geoV4);
  outputs['ip-geo-v6.json'] = write('ip-geo-v6.json', geoV6);
  outputs['ip-asn-v4.json'] = write('ip-asn-v4.json', asnV4);
  outputs['ip-asn-v6.json'] = write('ip-asn-v6.json', asnV6);

  fs.writeFileSync(
    path.join(OUT_DIR, 'build-info.json'),
    JSON.stringify({ ...meta, outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, { bytes: v.size, gzipBytes: v.gz }])) }, null, 2),
  );

  log(
    `done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ${meta.counts.collections} collections · ${meta.counts.entries} entries · commit ${meta.commitShort}`,
  );
}

main().catch((err) => {
  console.error('[data] failed:', err);
  process.exitCode = 1;
});
