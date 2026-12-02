'use strict';
// URL 前缀归属表：从腾讯文档「微服务端口」页签生成快照，并按「第一责任人原则」用请求入口 URL 匹配责任组。
// 快照只是文档内容的本地副本，凭据始终只从 mcp.json 读取；归属规则冲突时保留首条并留痕。

const fs = require('node:fs');
const path = require('node:path');
const { readServerEnv, createClient } = require('./tencent-sheet');

const SNAPSHOT_VERSION = 1;

function toArray(v) { return Array.isArray(v) ? v : (v === undefined || v === null || v === '' ? [] : [v]); }

function localDate(d) {
  const dt = d || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

function normalizePath(url) {
  let raw = String(url || '').trim();
  if (!raw) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).pathname;
    } catch {
      const idx = raw.indexOf('/', raw.indexOf('://') + 3);
      raw = idx >= 0 ? raw.slice(idx) : '/';
    }
  }
  raw = raw.split(/[?#]/)[0];
  if (!raw.startsWith('/')) raw = `/${raw}`;
  raw = raw.replace(/\/{2,}/g, '/');
  if (raw.length > 1) raw = raw.replace(/\/+$/, '');
  return raw;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 支持表里的 `/x/*`、`/x/**`（任意后缀）与少见的中段通配；普通前缀按路径段边界匹配，
// 保证 `/msup/op` 不会命中 `/msup/opca`。
function compilePrefix(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (!text.includes('*')) {
    const base = normalizePath(text);
    return { raw: text, base, re: null };
  }
  const stripped = text.replace(/\*+/g, '*');
  const star = stripped.indexOf('*');
  const before = stripped.slice(0, star);
  const after = stripped.slice(star + 1);
  if (after === '' || after === '/') {
    const base = normalizePath(before);
    return { raw: text, base: base === '/' ? '' : base, re: null };
  }
  const re = new RegExp(`^${stripped.split('*').map(escapeRe).join('.*')}$`, 'i');
  return { raw: text, base: '', re };
}

function cellText(row, idx) {
  const cell = row && Array.isArray(row.values) ? row.values[idx] : null;
  const text = cell && cell.cellValue ? cell.cellValue.text : '';
  return String(text === undefined || text === null ? '' : text).replace(/\u00a0/g, ' ').trim();
}

function detectColumns(headerRow, override) {
  const width = Math.max((headerRow && Array.isArray(headerRow.values) ? headerRow.values.length : 0), 10);
  const find = (re, fallback) => {
    for (let i = 0; i < width; i += 1) {
      if (re.test(cellText(headerRow, i))) return i;
    }
    return fallback;
  };
  const cols = {
    group: find(/^责任组/, 0),
    owner: find(/负责人/, 1),
    module: find(/开发工程目录/, 2),
    service: find(/服务名称/, 4),
    urlPrefix: find(/URL\s*前缀/i, 6),
    port: find(/端口/, 8),
  };
  for (const key of Object.keys(cols)) {
    const v = override && override[key];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 1) cols[key] = n - 1;
    }
  }
  return cols;
}

function resolveKind(group, mapCfg) {
  const g = String(group || '').trim();
  const selfNames = toArray((mapCfg || {}).selfGroupNames).map(String);
  const infraNames = toArray((mapCfg || {}).infraGroupNames).map(String);
  if (selfNames.includes(g)) return { kind: 'self', groupName: '' };
  if (infraNames.includes(g)) return { kind: 'infra', groupName: '' };
  const aliases = (mapCfg || {}).groupAliases || {};
  return { kind: 'external', groupName: aliases[g] || g };
}

function moduleFromName(name) {
  return String(name || '').trim()
    .replace(/-mediway(-boot|-server)?$/i, '')
    .replace(/-boot$/i, '');
}

function splitPrefixes(text) {
  return String(text || '')
    .split(/[\s,，;；、]+/)
    .map((s) => s.trim())
    .filter((s) => s && s !== '-' && s !== '—' && s !== '无');
}

function parseGrid(gridData, mapCfg) {
  const rows = (gridData && Array.isArray(gridData.rows)) ? gridData.rows : [];
  if (rows.length === 0) throw new Error('表格返回为空');
  const columns = detectColumns(rows[0], (mapCfg || {}).columns);
  const skip = new Set(toArray((mapCfg || {}).skipPrefixes).map((p) => normalizePath(p)));

  const rules = [];
  const prefixes = [];
  const skipped = [];
  const conflicts = [];
  const seen = new Map();

  let lastGroup = '';
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rawGroup = cellText(row, columns.group);
    if (rawGroup) lastGroup = rawGroup;
    const group = rawGroup || lastGroup;
    const rawPrefixText = cellText(row, columns.urlPrefix);
    const rawList = splitPrefixes(rawPrefixText);
    if (rawList.length === 0) continue;
    if (!group) {
      skipped.push({ raw: rawPrefixText, reason: '无责任组（上游单元格未填充）' });
      continue;
    }
    const owner = cellText(row, columns.owner);
    const moduleCell = cellText(row, columns.module);
    const service = cellText(row, columns.service);
    const port = cellText(row, columns.port);
    const module = moduleFromName(moduleCell || service);
    const rule = { group, owner, module, service, port, prefixes: rawList };
    rules.push(rule);

    for (const rawPrefix of rawList) {
      const compiled = compilePrefix(rawPrefix);
      if (!compiled) continue;
      const key = (compiled.base || compiled.raw).toLowerCase();
      if (skip.has(normalizePath(rawPrefix))) {
        skipped.push({ raw: rawPrefix, reason: '配置 skipPrefixes 排除（过宽前缀）' });
        continue;
      }
      const prev = seen.get(key);
      if (prev) {
        if (prev.group !== group) {
          conflicts.push({ prefix: rawPrefix, keptGroup: prev.group, droppedGroup: group });
        }
        continue;
      }
      const kindInfo = resolveKind(group, mapCfg);
      const item = {
        raw: compiled.raw,
        base: compiled.base,
        re: compiled.re,
        group,
        groupName: kindInfo.groupName,
        kind: kindInfo.kind,
        owner,
        module,
        service,
      };
      seen.set(key, item);
      prefixes.push(item);
    }
  }

  // 最长前缀优先；正则型（中段通配）排最后
  prefixes.sort((a, b) => {
    const la = a.base ? a.base.length : -1;
    const lb = b.base ? b.base.length : -1;
    if (lb !== la) return lb - la;
    return String(a.raw).localeCompare(String(b.raw));
  });
  return { columns, rules, prefixes, skipped, conflicts };
}

function serializePrefix(p) {
  return {
    raw: p.raw,
    base: p.base,
    group: p.group,
    groupName: p.groupName,
    kind: p.kind,
    owner: p.owner,
    module: p.module,
    service: p.service,
  };
}

function readSnapshot(file) {
  if (!file || !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    console.warn(`[WARN] URL 前缀快照解析失败（${file}）: ${err.message}`);
    return null;
  }
}

function writeSnapshot(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

function snapshotFile(cfg, repoRoot) {
  const mapCfg = (cfg || {}).urlPrefixMap || {};
  if (!mapCfg.referenceFile) return '';
  return path.resolve(repoRoot || process.cwd(), mapCfg.referenceFile);
}

// 每日刷新写运行时缓存，不入库；referenceFile 是随插件分发的基线快照，保证新部署无需腾讯文档凭据也能归属。
function runtimeSnapshotFile(cfg, repoRoot) {
  const mapCfg = (cfg || {}).urlPrefixMap || {};
  if (!mapCfg.runtimeFile) return '';
  return path.resolve(repoRoot || process.cwd(), mapCfg.runtimeFile);
}

function snapshotPaths(cfg, repoRoot) {
  return {
    baseline: snapshotFile(cfg, repoRoot),
    runtime: runtimeSnapshotFile(cfg, repoRoot),
  };
}

function hasPrefixes(snap) {
  return Boolean(snap && Array.isArray(snap.prefixes) && snap.prefixes.length > 0);
}

// 运行时缓存与基线取较新的一份；都不可用时给出原因，供调用方显式报警而不是静默回退。
function pickSnapshot(cfg, repoRoot) {
  const paths = snapshotPaths(cfg, repoRoot);
  const runtimeSnap = paths.runtime ? readSnapshot(paths.runtime) : null;
  const baselineSnap = paths.baseline ? readSnapshot(paths.baseline) : null;
  if (hasPrefixes(runtimeSnap) && hasPrefixes(baselineSnap)) {
    const rt = Date.parse(runtimeSnap.fetchedAt || '') || 0;
    const bt = Date.parse(baselineSnap.fetchedAt || '') || 0;
    return rt >= bt
      ? { snap: runtimeSnap, file: paths.runtime, source: 'runtime', paths }
      : { snap: baselineSnap, file: paths.baseline, source: 'baseline', paths };
  }
  if (hasPrefixes(runtimeSnap)) return { snap: runtimeSnap, file: paths.runtime, source: 'runtime', paths };
  if (hasPrefixes(baselineSnap)) return { snap: baselineSnap, file: paths.baseline, source: 'baseline', paths };
  const reason = (runtimeSnap || baselineSnap) ? 'empty' : 'missing';
  return { snap: null, file: '', source: '', paths, reason };
}

function loadUrlPrefixIndex(cfg, repoRoot) {
  const mapCfg = (cfg || {}).urlPrefixMap || {};
  const picked = pickSnapshot(cfg, repoRoot);
  const snap = picked.snap;
  const rawPrefixes = (snap && Array.isArray(snap.prefixes)) ? snap.prefixes : [];
  const prefixes = rawPrefixes.map((p) => {
    const info = resolveKind(p.group, mapCfg);
    return {
      ...p,
      kind: info.kind,
      groupName: info.groupName,
      base: p.base || normalizePath(p.raw || ''),
      re: p.re ? new RegExp(p.re, 'i') : null,
    };
  }).filter((p) => p.base || p.re);
  prefixes.sort((a, b) => {
    const la = a.base ? a.base.length : -1;
    const lb = b.base ? b.base.length : -1;
    if (lb !== la) return lb - la;
    return String(a.raw).localeCompare(String(b.raw));
  });
  return {
    enabled: mapCfg.enabled !== false && prefixes.length > 0,
    file: picked.file,
    source: picked.source,
    baselineFile: picked.paths.baseline,
    runtimeFile: picked.paths.runtime,
    reason: prefixes.length > 0 ? '' : (picked.reason || 'empty'),
    fetchedAt: (snap && snap.fetchedAt) || '',
    fetchedDate: (snap && snap.fetchedDate) || '',
    stale: Boolean(snap && snap.fetchedDate && snap.fetchedDate !== localDate()),
    prefixes,
    unmatchedPolicy: mapCfg.unmatchedPolicy || 'undetermined',
    moduleFallback: mapCfg.moduleFallback !== false,
    undeterminedLabel: mapCfg.undeterminedLabel || '无法认定组',
    docUrl: mapCfg.docUrl || '',
  };
}

function matchUrl(url, index) {
  const p = normalizePath(url).toLowerCase();
  if (!p || !index || !Array.isArray(index.prefixes)) return null;
  for (const item of index.prefixes) {
    if (item.re) {
      if (item.re.test(p)) return item;
      continue;
    }
    if (!item.base) continue;
    if (p === item.base || p.startsWith(`${item.base}/`)) return item;
  }
  return null;
}

async function refreshSnapshot(cfg, opts = {}) {
  const mapCfg = (cfg || {}).urlPrefixMap || {};
  if (mapCfg.enabled === false) return { status: 'skip', reason: 'urlPrefixMap.enabled=false' };
  const repoRoot = path.resolve(opts.repoRoot || process.cwd());
  const paths = snapshotPaths(cfg, repoRoot);
  const file = paths.runtime || paths.baseline;
  if (!file) throw new Error('urlPrefixMap.referenceFile 未配置');
  if (!mapCfg.encodedId) throw new Error('urlPrefixMap.encodedId 未配置');

  const env = readServerEnv(opts.mcpFile, mapCfg.mcpServer || 'tencent-docs');
  const client = createClient(env);
  const fileId = await client.resolveFileId(mapCfg.encodedId);
  const info = await client.getSheetInfo(fileId);
  const sheets = (info && (info.properties || (info.data && info.data.properties))) || [];
  const target = sheets.find((s) => (mapCfg.sheetId && String(s.sheetId) === String(mapCfg.sheetId)))
    || sheets.find((s) => String(s.title || '').includes(mapCfg.sheetTitle || '微服务端口'));
  if (!target) throw new Error(`未找到页签「${mapCfg.sheetTitle || '微服务端口'}」`);

  const rowTotal = Number(target.rowTotal || target.rowCount || 0) || 500;
  const range = mapCfg.range || `A1:J${rowTotal}`;
  const body = await client.readRange(fileId, target.sheetId, range);
  const parsed = parseGrid(body && body.gridData, mapCfg);
  if (parsed.prefixes.length === 0) throw new Error('页签中未解析出任何有效 URL 前缀，保留旧快照');

  const now = new Date();
  const snapshot = {
    version: SNAPSHOT_VERSION,
    source: {
      docUrl: mapCfg.docUrl || '',
      encodedId: mapCfg.encodedId,
      fileId,
      sheetId: target.sheetId,
      sheetTitle: target.title,
      range,
    },
    fetchedAt: now.toISOString(),
    fetchedDate: localDate(now),
    rowCount: parsed.rules.length,
    ruleCount: parsed.rules.length,
    prefixCount: parsed.prefixes.length,
    columns: parsed.columns,
    rules: parsed.rules,
    prefixes: parsed.prefixes.map(serializePrefix),
    skipped: parsed.skipped,
    conflicts: parsed.conflicts,
  };
  writeSnapshot(file, snapshot);
  return {
    status: 'ok',
    file,
    fetchedAt: snapshot.fetchedAt,
    fetchedDate: snapshot.fetchedDate,
    ruleCount: snapshot.ruleCount,
    prefixCount: snapshot.prefixCount,
    skipped: snapshot.skipped.length,
    conflicts: snapshot.conflicts.length,
  };
}

// 每天首次巡检刷新一次；失败时保留可用快照（运行时缓存或随包基线）并返回 stale，不阻断采集与分类。
async function ensureDailySnapshot(cfg, opts = {}) {
  const mapCfg = (cfg || {}).urlPrefixMap || {};
  if (mapCfg.enabled === false || mapCfg.refresh === 'off') return { status: 'skip', reason: '未启用' };
  const repoRoot = path.resolve(opts.repoRoot || process.cwd());
  const picked = pickSnapshot(cfg, repoRoot);
  const file = picked.paths.runtime || picked.paths.baseline;
  const existing = picked.snap;
  if (!opts.force && existing && existing.fetchedDate === localDate()) {
    return { status: 'skip', file: picked.file, source: picked.source, fetchedDate: existing.fetchedDate, prefixCount: existing.prefixCount || 0 };
  }
  try {
    return await refreshSnapshot(cfg, { ...opts, repoRoot });
  } catch (err) {
    if (existing) {
      return {
        status: 'stale',
        file: picked.file,
        source: picked.source,
        fetchedDate: existing.fetchedDate || '',
        prefixCount: existing.prefixCount || 0,
        error: err.message,
      };
    }
    return {
      status: 'failed',
      file,
      error: `${err.message}（基线 ${picked.paths.baseline || '-'} 与运行时缓存 ${picked.paths.runtime || '-'} 均不可用）`,
    };
  }
}

module.exports = {
  SNAPSHOT_VERSION,
  localDate, normalizePath, compilePrefix, parseGrid, resolveKind, moduleFromName,
  readSnapshot, writeSnapshot, snapshotFile, runtimeSnapshotFile, snapshotPaths,
  loadUrlPrefixIndex, matchUrl, refreshSnapshot, ensureDailySnapshot,
};