#!/usr/bin/env node
'use strict';

/**
 * 服务端 → 建图缓存导出器（补齐上游缺失的 export-batch.js 契约）。
 * 产物与 plugins/iris-codegraph/scripts/iris-codegraph-build.js 的输入一致：
 *   <cache>/manifest-<NS>.json        { module, items: [{ name, category:'CLS' }] }
 *   <cache>/class-definitions-<NS>.json { items: [{ Name, Super, Abstract, ClassType, Description }] }
 *   <cache>/cls/<包路径>/<类名>.cls    UDL 源码
 * 连接与凭据一律从工作区根 .mcp.json 的 iris-dev 环境变量读取，不在命令行或本文件出现。
 *
 * 2026-11-28 在目标 DEV 环境实测的服务端约束（改批量大小前先重测）：
 *   - doc 端点必须带 .cls 后缀，否则 HTTP 400 ERROR #16006
 *   - 单次查询绑定参数 ≤200 安全，≥600 触发 ERROR #5002 <STACK>Query^%Api.Atelier.v1.1
 *   - 结果行不截断（COUNT 与行数一致），无需分页
 *   - 并发 8 会出假 401；降到 4 并加退避后消失
 *   - 个别类的 %Dictionary.{Method,Property}Definition.Description 读取固定报 ERROR #5035，
 *     这类只能从服务端建图范围里排除（--names 传可用类清单）
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

function workspaceRoot() {
  let dir = __dirname;
  while (path.basename(dir) !== '.agents') {
    const parent = path.dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
  return path.dirname(dir);
}

function parseArgs() {
  const a = process.argv.slice(2);
  const opts = { cache: '.iris-codegraph-cache', like: [], concurrency: 4, log: null, limit: 0, names: null, metaOnly: false };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--cache') opts.cache = a[++i];
    else if (a[i] === '--like') opts.like.push(a[++i]);
    else if (a[i] === '--names') opts.names = a[++i];
    else if (a[i] === '--concurrency') opts.concurrency = Number(a[++i]);
    else if (a[i] === '--limit') opts.limit = Number(a[++i]);
    else if (a[i] === '--meta-only') opts.metaOnly = true;
    else if (a[i] === '--log') opts.log = a[++i];
    else if (a[i] === '--help') {
      console.log('用法: node export-cache.js [--like <包前缀>...|--names <类名清单文件>] [--cache <目录>] [--concurrency N] [--limit N] [--meta-only] [--log 文件]');
      process.exit(0);
    } else throw new Error('未知参数: ' + a[i]);
  }
  return opts;
}

function loadIris() {
  const mcpPath = path.join(workspaceRoot(), '.mcp.json');
  const cfg = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
  const server = cfg.mcpServers && cfg.mcpServers['iris-dev'];
  if (!server) throw new Error('.mcp.json 中未找到 iris-dev 服务器配置');
  const env = server.env || {};
  if (!env.IRIS_USERNAME || !env.IRIS_PASSWORD) throw new Error('iris-dev 未配置 IRIS_USERNAME / IRIS_PASSWORD');
  return {
    host: env.IRIS_HOST,
    port: parseInt(env.IRIS_WEB_PORT || '52773', 10),
    scheme: env.IRIS_SCHEME || 'https',
    username: env.IRIS_USERNAME,
    password: env.IRIS_PASSWORD,
    namespace: env.IRIS_NAMESPACE || 'USER',
    insecure: String(env.IRIS_INSECURE) === 'true'
  };
}

function request(iris, method, urlPath, bodyObj) {
  return new Promise((resolve, reject) => {
    const client = iris.scheme === 'https' ? https : http;
    const auth = Buffer.from(`${iris.username}:${iris.password}`, 'binary').toString('base64');
    let body = null;
    const headers = { Authorization: `Basic ${auth}`, Accept: 'application/json' };
    if (bodyObj) {
      body = JSON.stringify(bodyObj);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = client.request({
      hostname: iris.host, port: iris.port, path: urlPath, method, headers,
      rejectUnauthorized: !iris.insecure
    }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve({ status: res.statusCode, text: d }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function query(iris, sql, params = []) {
  const res = await request(iris, 'POST', `/api/atelier/v1/${iris.namespace}/action/query`, { query: sql, parameters: params });
  if (res.status !== 200) throw new Error(`查询失败 HTTP ${res.status}：${sql.slice(0, 60)}`);
  const body = JSON.parse(res.text);
  const errs = body.status && body.status.errors;
  if (errs && errs.length) throw new Error(`查询报错：${errs[0].error || JSON.stringify(errs[0])}`);
  return (body.result && body.result.content) || [];
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
      done++;
      if (done % 200 === 0) process.stderr.write(`  已取 ${done}/${items.length}\r`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  process.stderr.write('\n');
  return out;
}

function udlFromDoc(jsonText) {
  const body = JSON.parse(jsonText);
  const doc = (body.result && body.result.doc) || body.result;
  if (!doc || !Array.isArray(doc.content)) throw new Error('响应缺少 result.content');
  return doc.content.map(l => (typeof l === 'string' ? l : l.text)).join('\r\n') + '\r\n';
}

async function main() {
  const opts = parseArgs();
  const iris = loadIris();
  const cacheDir = path.resolve(workspaceRoot(), opts.cache);
  const logPath = opts.log ? path.resolve(workspaceRoot(), opts.log) : path.join(cacheDir, 'export-cache.log');
  fs.mkdirSync(path.join(cacheDir, 'cls'), { recursive: true });
  const log = [];
  const t0 = Date.now();
  log.push(`[${new Date().toISOString()}] target ${iris.scheme}://${iris.host}:${iris.port} ns=${iris.namespace} user=${iris.username}`);

  // 1. 类清单（--names 按精确类名分批取，--like 按包前缀过滤；产品线由源码树路径判断，服务端只给包名）
  const cols = 'Name, Super, Abstract, ClassType, Description';
  let defs = [];
  if (opts.names) {
    const want = fs.readFileSync(path.resolve(workspaceRoot(), opts.names), 'utf8').split(/\r?\n/).filter(Boolean);
    for (let i = 0; i < want.length; i += 150) {
      const batch = want.slice(i, i + 150);
      defs = defs.concat(await query(iris,
        `SELECT ${cols} FROM %Dictionary.ClassDefinition WHERE Name IN (${batch.map(() => '?').join(',')}) ORDER BY Name`, batch));
      process.stderr.write(`  清单 ${Math.min(i + 150, want.length)}/${want.length} 命中 ${defs.length}\r`);
    }
    process.stderr.write('\n');
  } else {
    const where = opts.like.length ? ' WHERE ' + opts.like.map(() => 'Name LIKE ?').join(' OR ') : '';
    const params = opts.like.map(p => p + '%');
    defs = await query(iris, `SELECT ${cols} FROM %Dictionary.ClassDefinition${where} ORDER BY Name`, params);
  }
  if (opts.limit) defs.splice(opts.limit);
  log.push(`类定义 ${defs.length} 条`);

  // 2. 成员定义（build 脚本用 class-definitions-<NS>.json 取 Super/Description）
  fs.writeFileSync(path.join(cacheDir, `class-definitions-${iris.namespace}.json`),
    JSON.stringify({ items: defs }, null, 2), 'utf8');
  fs.writeFileSync(path.join(cacheDir, `manifest-${iris.namespace}.json`),
    JSON.stringify({ module: null, items: defs.map(d => ({ name: d.Name + '.cls', category: 'CLS' })) }, null, 2), 'utf8');

  // 3. 逐个拉 UDL 源码（doc 端点要求带 .cls 扩展名；429/5xx/非法文档名按退避重试，404 视为服务端无此源码）
  if (opts.metaOnly) {
    log.push('仅刷新清单与类定义，未请求 doc 端点');
    fs.writeFileSync(logPath, log.join('\n') + '\n', 'utf8');
    console.log(`[完成] 仅元数据：${defs.length} 个类的 manifest/class-definitions 已写入 ${cacheDir}`);
    return;
  }
  let failed = [];
  let skipped = [];
  await mapLimit(defs, opts.concurrency, async (d) => {
    const rel = d.Name.replace(/\./g, path.sep) + '.cls';
    const full = path.join(cacheDir, 'cls', rel);
    const url = `/api/atelier/v1/${iris.namespace}/doc/${encodeURIComponent(d.Name + '.cls')}`;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const res = await request(iris, 'GET', url);
        if (res.status === 200) {
          fs.mkdirSync(path.dirname(full), { recursive: true });
          fs.writeFileSync(full, udlFromDoc(res.text), 'utf8');
          return;
        }
        if (res.status === 404 || (res.status === 400 && /does NOT exist/.test(res.text))) {
          skipped.push([d.Name, '服务端无源码 HTTP ' + res.status]);
          return;
        }
        if (attempt === 5) { failed.push([d.Name, 'HTTP ' + res.status]); return; }
      } catch (e) {
        if (attempt === 5) { failed.push([d.Name, e.message]); return; }
      }
      await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  });
  skipped.forEach(f => log.push(`  无源码 ${f[0]}: ${f[1]}`));
  failed.forEach(f => log.push(`  失败 ${f[0]}: ${f[1]}`));
  log.push(`完成：${defs.length - failed.length - skipped.length}/${defs.length} 个类源码（无源码 ${skipped.length}，失败 ${failed.length}），用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  fs.writeFileSync(logPath, log.join('\n') + '\n', 'utf8');
  console.log(`[完成] 缓存目录 ${path.join(cacheDir, 'cls')}（类 ${defs.length}，无源码 ${skipped.length}，失败 ${failed.length}）`);
  console.log(`  明细日志 ${logPath}`);
  if (failed.length) console.log('  首个失败示例: ' + failed[0].join(' -> '));
}

main().catch(e => { console.error('[错误]', e.message); process.exit(1); });
