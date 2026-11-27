'use strict';
// 同步腾讯文档「微服务端口」页签到本地 URL 前缀归属快照。
// 采集脚本每天首轮会自动调用；也可手动执行。凭据只读 mcp.json，不落盘、不回显。
// 退出码: 0 成功 / 已是最新 / 保留旧快照；1 刷新失败且无可用快照；2 配置不可用

const {
  loadConfig, resolveMcpConfigPath, REPO_ROOT,
} = require('./config-env');
const {
  ensureDailySnapshot, refreshSnapshot, loadUrlPrefixIndex, localDate, snapshotPaths,
} = require('../skills/imedicalxc-doctor-graylog-tool-kit/lib/url-prefix-map');

const BOOLEAN_FLAGS = new Set(['force', 'check', 'help']);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const body = token.slice(2);
    const eq = body.indexOf('=');
    if (eq >= 0) {
      args[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (!BOOLEAN_FLAGS.has(body) && next !== undefined && !next.startsWith('--')) {
      args[body] = next;
      i += 1;
    } else {
      args[body] = true;
    }
  }
  return args;
}

function printIndex(cfg) {
  const index = loadUrlPrefixIndex(cfg, REPO_ROOT);
  if (!index.enabled) {
    const why = index.reason === 'missing'
      ? '快照缺失（基线与运行时缓存都不存在）'
      : (index.reason === 'empty' ? '快照存在但没有有效前缀' : 'urlPrefixMap.enabled=false');
    console.log(`[WARN] URL 前缀归属表未启用：${why}`);
    return index;
  }
  const byKind = { self: 0, infra: 0, external: 0 };
  const byGroup = new Map();
  for (const p of index.prefixes) {
    byKind[p.kind] = (byKind[p.kind] || 0) + 1;
    const key = p.kind === 'self' ? '(本组)' : (p.kind === 'infra' ? '(基础设施)' : p.groupName);
    byGroup.set(key, (byGroup.get(key) || 0) + 1);
  }
  console.log(`[INFO] 快照日期 ${index.fetchedDate || '-'}${index.stale ? '（非当日，等待刷新）' : ''}，前缀 ${index.prefixes.length} 条（来源 ${index.source === 'runtime' ? '运行时缓存' : '随包基线'}）`);
  console.log(`[INFO] 前缀分布：本组 ${byKind.self} / 基础设施 ${byKind.infra} / 他组 ${byKind.external}（${byGroup.size - 2 > 0 ? byGroup.size - 2 : 0} 组）`);
  for (const [group, n] of [...byGroup.entries()].sort((a, b) => b[1] - a[1])) {
    if (group === '(本组)' || group === '(基础设施)') continue;
    console.log(`     - ${group}: ${n}`);
  }
  return index;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = loadConfig();
  const mapCfg = cfg.urlPrefixMap || {};
  if (mapCfg.enabled === false) {
    console.log('[SKIP] urlPrefixMap.enabled=false，未启用 URL 前缀归属表');
    process.exit(0);
  }
  if (args.help) {
    console.log('用法: node sync-url-prefix.js [--force] [--check] [--mcp-config <path>]');
    console.log('  --force       忽略「当日已更新」直接拉取');
    console.log('  --check       只查看本地快照状态，不访问腾讯文档');
    process.exit(0);
  }
  const mcpFile = resolveMcpConfigPath(cfg, args['mcp-config']);
  const paths = snapshotPaths(cfg, REPO_ROOT);
  console.log(`[INFO] 基线快照（随包分发）: ${paths.baseline || '-'}`);
  console.log(`[INFO] 运行时缓存（每日刷新，不入库）: ${paths.runtime || '未配置 urlPrefixMap.runtimeFile，刷新将写基线'}`);

  if (args.check) {
    printIndex(cfg);
    process.exit(0);
  }

  const runner = args.force ? refreshSnapshot : ensureDailySnapshot;
  let result;
  try {
    result = await runner(cfg, { repoRoot: REPO_ROOT, mcpFile, force: Boolean(args.force) });
  } catch (err) {
    console.error(`[FAIL] URL 前缀快照刷新失败: ${err.message}`);
    process.exit(1);
  }

  if (result.status === 'ok') {
    console.log(`[OK] 已更新 URL 前缀归属表：${result.prefixCount} 条前缀 / ${result.ruleCount} 行规则（${result.fetchedDate}）`);
    if (result.skipped > 0) console.log(`[INFO] 跳过 ${result.skipped} 个前缀（无责任组或配置排除）`);
    if (result.conflicts > 0) console.warn(`[WARN] ${result.conflicts} 个前缀在表中重复且责任组不一致，已保留首条；请修正文档`);
    printIndex(cfg);
    process.exit(0);
  }
  if (result.status === 'skip') {
    console.log(`[INFO] 当日已更新（${result.fetchedDate || localDate()}），跳过。需要强制刷新用 --force`);
    printIndex(cfg);
    process.exit(0);
  }
  if (result.status === 'stale') {
    console.warn(`[WARN] 刷新失败，沿用 ${result.fetchedDate || '旧'} 快照: ${result.error}`);
    printIndex(cfg);
    process.exit(0);
  }
  console.error(`[FAIL] URL 前缀快照不可用: ${result.error}`);
  console.error('       处理方式：确认 mcp.json 中 tencent-docs 凭据有效、文档已授权，然后执行 --force');
  process.exit(1);
}

main().catch((err) => {
  console.error(`[FAIL] 同步异常: ${err.message}`);
  process.exit(1);
});