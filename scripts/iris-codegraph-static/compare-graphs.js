#!/usr/bin/env node
'use strict';

/**
 * iris-codegraph 等价性校验：比较"MCP 服务端建图"与"静态源码建图"两份 SQLite 图谱。
 * 判定口径是"同一个查询问题是否得到同一个答案"，不是"两份文件字节相同"。
 *
 * 归一化规则（差异只应来自表示法，不应来自事实）：
 *   - 名称大小写不敏感（IRIS 类名不分大小写）
 *   - %Library.X 与 %X 视为同一系统类（%Dictionary 存全名，UDL 写短名）
 *   - 折叠连续空白
 * 分类：MATCH / REPRESENTATION / A_ONLY / B_ONLY / CONFLICT
 *
 * 2026-11-28 基线：同一份服务端 UDL + 同一抽取规则（build-static.js --call-rule upstream --classes <MCP 类集>）
 * 下，类 2248 / 成员 6931 / extends 3220 / calls 8789 四项 0 差异，16 个抽样用例全部一致；
 * 唯一残留是 2 个源码同名 Property+Method（DHCDoc.Common/Util.MapIndex::index）造成的 kind 冲突。
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

function parseArgs() {
  const a = process.argv.slice(2);
  const opts = { a: null, b: null, log: null, cases: 12, labels: ['A', 'B'] };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--a') opts.a = a[++i];
    else if (a[i] === '--b') opts.b = a[++i];
    else if (a[i] === '--log') opts.log = a[++i];
    else if (a[i] === '--cases') opts.cases = Number(a[++i]);
    else if (a[i] === '--label-a') opts.labels[0] = a[++i];
    else if (a[i] === '--label-b') opts.labels[1] = a[++i];
    else if (a[i] === '--help') {
      console.log('用法: node compare-graphs.js --a <mcp图谱db或含.iris-codegraph的目录> --b <静态图谱...> [--cases N] [--log 文件] [--label-a mcp --label-b static]');
      process.exit(0);
    } else throw new Error('未知参数: ' + a[i]);
  }
  if (!opts.a || !opts.b) throw new Error('必须同时指定 --a 与 --b');
  return opts;
}

function resolveDb(p) {
  const abs = path.resolve(p);
  if (abs.endsWith('.db')) return abs;
  return path.join(abs, '.iris-codegraph', 'iris-codegraph.db');
}

const normName = s => String(s || '').trim().replace(/%Library\./gi, '%').replace(/\s+/g, '').toLowerCase();
const normText = s => String(s == null ? '' : s).replace(/%Library\./gi, '%').replace(/\s+/g, ' ').trim();

function loadGraph(dbPath) {
  if (!fs.existsSync(dbPath)) throw new Error('图谱数据库不存在: ' + dbPath);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const g = {
    dbPath,
    classes: new Map(),   // key -> { name, file, super, doc }
    members: new Map(),   // classKey::memberKey -> { kind, classKey, name, signature, visibility, isStatic, doc }
    extends: new Set(),   // classKey|>superKey
    calls: new Set(),     // callerClassKey|>targetClassKey
    callsMeta: new Map(), // callerKey|>targetKey -> Set(method)
    callForms: new Map(), // callerKey|>targetKey -> Set(静态分支的识别规则名)
    raw: {}
  };
  const rows = db.prepare('SELECT id, kind, name, qualified_name, file_path, signature, visibility, is_static, docstring, metadata FROM nodes').all();
  const idToKey = new Map();
  for (const r of rows) {
    if (!r.qualified_name) continue;
    const key = normName(r.qualified_name);
    idToKey.set(r.id, key);
    if (r.kind === 'class') {
      const md = JSON.parse(r.metadata || '{}');
      if (r.file_path == null && md.stub) continue;      // 只比较双方各自有实体来源的类
      g.classes.set(key, {
        name: r.qualified_name, file: r.file_path, doc: normText(r.docstring),
        super: normText(md.super || ''), isStub: r.file_path == null
      });
    } else {
      const cls = r.qualified_name.split('::')[0];
      g.members.set(`${normName(cls)}::${normName(r.name)}`, {
        kind: r.kind, cls: normName(cls), name: r.name, signature: normText(r.signature),
        visibility: r.visibility || null, isStatic: !!r.is_static, doc: normText(r.docstring)
      });
    }
  }
  for (const e of db.prepare('SELECT kind, source, target, metadata FROM edges').all()) {
    const s = idToKey.get(e.source), t = idToKey.get(e.target);
    if (!s || !t) continue;
    if (e.kind === 'extends') g.extends.add(`${s}|>${t}`);
    else if (e.kind === 'calls') {
      const key = `${s}|>${t}`;
      g.calls.add(key);
      const md = JSON.parse(e.metadata || '{}');
      if (md.form) {
        if (!g.callForms.has(key)) g.callForms.set(key, new Set());
        g.callForms.get(key).add(md.form);
      }
      if (md.targetMethod) {
        if (!g.callsMeta.has(key)) g.callsMeta.set(key, new Set());
        g.callsMeta.get(key).add(normName(md.targetMethod));
      }
    }
  }
  g.raw.metadata = Object.fromEntries(db.prepare('SELECT key, value FROM project_metadata').all().map(r => [r.key, r.value]));
  db.close();
  return g;
}

function diffSets(aSet, bSet) {
  const both = [], onlyA = [], onlyB = [];
  for (const x of aSet) (bSet.has(x) ? both : onlyA).push(x);
  for (const x of bSet) if (!aSet.has(x)) onlyB.push(x);
  return { both, onlyA, onlyB };
}

function splitTopList(text, sep) {
  const parts = [];
  let depth = 0, inStr = null, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && c === sep) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts;
}

const normType = t => String(t || '').replace(/%Library\./gi, '%').replace(/\s+/g, ' ').trim().toLowerCase();

// 形参写法差异：服务端 FormalSpec 用 [&][?]名:类型[=默认]，UDL 用 名 [As 类型] [ByRef] [= 默认]
// 注意 UDL 里 `Input As %String` 的首词是形参名（恰好叫 Input），不能当方向关键字剥掉。
function canonArg(raw) {
  let s = String(raw || '').trim();
  const dir = [];
  if (s.startsWith('&')) { dir.push('byref'); s = s.slice(1).trim(); }
  if (s.startsWith('?')) { dir.push('optional'); s = s.slice(1).trim(); }
  if (s.startsWith('*')) { dir.push('output'); s = s.slice(1).trim(); }
  if (/\sByRef$/i.test(s)) { dir.push('byref'); s = s.replace(/\sByRef$/i, '').trim(); }
  // 首词是 ByRef/Output/Input/Optional/ByNum 时：紧跟 As 说明它是形参名（`Input As %String`），否则才是方向关键字（`ByRef inObj As %X`）
  const kw = /^(ByRef|ByNum|Output|Input|Optional)(\s+)(.*)$/i.exec(s);
  if (kw && !/^As\s+/i.test(kw[3])) { dir.push(kw[1].toLowerCase()); s = kw[3].trim(); }
  const eqAt = splitTopList(s, '=').length > 1 ? s.indexOf('=') : -1;
  const def = eqAt >= 0 ? s.slice(eqAt + 1).trim() : '';
  if (eqAt >= 0) s = s.slice(0, eqAt).trim();
  if (/^As\s+/i.test(s)) s = s.replace(/^As\s+/i, '');
  let name = s, type = '';
  const asM = /(^.*\S)\s+As\s+(\S.*$)/i.exec(s);
  if (asM) { name = asM[1]; type = asM[2]; }
  else if (s.includes(':')) { const i = s.indexOf(':'); name = s.slice(0, i); type = s.slice(i + 1); }
  return `${name.trim().toLowerCase()}:${normType(type)}:${[...new Set(dir)].sort().join('+')}:${def.replace(/^\s*\{(.*)\}\s*$/s, '$1').replace(/^"|"$/g, '').replace(/\s+/g, ' ').trim()}`;
}

function canonSignature(sig) {
  const m = /^(.*?)\(([\s\S]*)\)\s*(?:As\s+([\s\S]*))?$/i.exec(String(sig || '').trim());
  if (!m) return String(sig || '').trim().toLowerCase();
  const args = m[2].trim() ? splitTopList(m[2], ',').map(canonArg).sort() : [];
  return `(${args.join('|')}) as ${normType(m[3] || '')}`;
}

function compareMembers(A, B, out) {
  const stat = { MATCH: 0, REPRESENTATION: 0, A_ONLY: 0, B_ONLY: 0, KIND_DIFF: 0, CONFLICT: 0 };
  const genOnlyA = [];
  const onlyA = [], onlyB = [];
  for (const [k, mb] of B.members) if (!A.members.has(k)) { stat.B_ONLY++; onlyB.push(`${k} [${mb.kind}]`); }
  for (const [k, ma] of A.members) {
    const mb = B.members.get(k);
    if (!mb) {
      // 服务端 %Dictionary 会带出编译器生成的成员（%OnNew、%ID、查询生成的 %SQL... ），静态源码不可能有
      if (ma.name.startsWith('%')) genOnlyA.push(k);
      else { stat.A_ONLY++; onlyA.push(`${k} [${ma.kind}]`); }
      continue;
    }
    if (ma.kind !== mb.kind) {
      stat.KIND_DIFF++;
      out.kindDiffs.push({ key: k, a: `${ma.kind} ${ma.signature}`.trim(), b: `${mb.kind} ${mb.signature}`.trim() });
      continue;
    }
    if (canonSignature(ma.signature) !== canonSignature(mb.signature)) { stat.CONFLICT++; out.conflicts.push({ key: k, a: ma.signature, b: mb.signature }); }
    else if (ma.signature !== mb.signature || ma.name !== mb.name || ma.doc !== mb.doc || ma.visibility !== mb.visibility || ma.isStatic !== mb.isStatic) {
      stat.REPRESENTATION++;
      out.representations.push({
        key: k,
        name: ma.name === mb.name ? null : `${ma.name} / ${mb.name}`,
        visibility: ma.visibility === mb.visibility ? null : `${ma.visibility} / ${mb.visibility}`,
        isStatic: ma.isStatic === mb.isStatic ? null : `${ma.isStatic} / ${mb.isStatic}`,
        sig: ma.signature === mb.signature ? null : { a: ma.signature.slice(0, 90), b: mb.signature.slice(0, 90) },
        doc: ma.doc === mb.doc ? null : { a: ma.doc.slice(0, 80), b: mb.doc.slice(0, 80) }
      });
    } else stat.MATCH++;
  }
  stat.GENERATED_A_ONLY = genOnlyA.length;
  out.generatedOnlyA = genOnlyA;
  out.memberOnly = { a: onlyA, b: onlyB };
  const byKind = list => list.reduce((acc, x) => { const k = /\[(\w+)\]$/.exec(x)?.[1] || '?'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  out.memberOnlyKinds = { a: byKind(onlyA), b: byKind(onlyB) };
  return stat;
}

function compareClasses(A, B, out) {
  const d = diffSets(new Set(A.classes.keys()), new Set(B.classes.keys()));
  const stat = { MATCH: 0, REPRESENTATION: 0, A_ONLY: d.onlyA.length, B_ONLY: d.onlyB.length, CONFLICT: 0 };
  for (const k of d.both) {
    const ca = A.classes.get(k), cb = B.classes.get(k);
    if (ca.name !== cb.name) { stat.REPRESENTATION++; out.representations.push({ key: k, name: `${ca.name} / ${cb.name}` }); }
    else stat.MATCH++;
  }
  out.classOnly = { a: d.onlyA, b: d.onlyB };
  return stat;
}

function compareEdges(A, B) {
  const ext = diffSets(A.extends, B.extends);
  const cal = diffSets(A.calls, B.calls);
  const byRule = { staticForm: 0, extraRuleOnly: 0, rules: {} };
  for (const k of cal.onlyB) {
    const forms = B.callForms.get(k) || new Set();
    if (forms.has('static')) byRule.staticForm++;
    else {
      byRule.extraRuleOnly++;
      for (const f of forms) byRule.rules[f] = (byRule.rules[f] || 0) + 1;
    }
  }
  return {
    extends: { MATCH: ext.both.length, A_ONLY: ext.onlyA.length, B_ONLY: ext.onlyB.length },
    calls: { MATCH: cal.both.length, A_ONLY: cal.onlyA.length, B_ONLY: cal.onlyB.length, B_ONLY_RULE_SPLIT: byRule },
    detail: { ext, cal }
  };
}

// 用例层：对同一个类，双方回答是否一致
function answerFor(g, clsKey) {
  const cls = g.classes.get(clsKey);
  const members = [...g.members.values()].filter(m => m.cls === clsKey).map(m => `${m.kind}:${m.name}`).sort();
  const supers = [...g.extends].filter(e => e.startsWith(clsKey + '|>')).map(e => e.slice(clsKey.length + 2)).sort();
  const callees = [...g.calls].filter(e => e.startsWith(clsKey + '|>')).map(e => e.slice(clsKey.length + 2)).sort();
  const callers = [...g.calls].filter(e => e.endsWith('|>' + clsKey)).map(e => e.slice(0, e.length - clsKey.length - 2)).sort();
  return { members, supers, callees, callers, hasClass: !!cls };
}

function runCases(gA, gB, keys, out, labels) {
  const rows = [];
  for (const k of keys) {
    const a = answerFor(gA, k), b = answerFor(gB, k);
    const eq = f => a[f].length === b[f].length && a[f].every((x, i) => x === b[f][i]);
    const r = {
      class: (gA.classes.get(k) || gB.classes.get(k) || {}).name || k,
      members: eq('members') ? 'MATCH' : `A=${a.members.length} B=${b.members.length}`,
      supers: eq('supers') ? 'MATCH' : 'DIFF',
      callees: eq('callees') ? 'MATCH' : `A=${a.callees.length} B=${b.callees.length}`,
      callers: eq('callers') ? 'MATCH' : `A=${a.callers.length} B=${b.callers.length}`
    };
    r.verdict = ['members', 'supers', 'callees', 'callers'].every(f => r[f] === 'MATCH') ? 'MATCH' : 'DIFF';
    rows.push(r);
    if (r.verdict === 'DIFF') out.caseDiffs.push({ key: k, a, b });
  }
  return rows;
}

function pickCases(A, B, n) {
  const shared = [...A.classes.keys()].filter(k => B.classes.has(k));
  const sharedSet = new Set(shared);
  const tally = new Map();
  for (const e of B.calls) {
    const k = e.split('|>')[0];
    tally.set(k, (tally.get(k) || 0) + 1);
  }
  const byMembers = new Map();
  for (const m of B.members.values()) byMembers.set(m.cls, (byMembers.get(m.cls) || 0) + 1);
  const scored = shared.map(k => ({ k, m: byMembers.get(k) || 0, calls: tally.get(k) || 0 }));
  const uniq = new Map();
  const add = (k, why) => { if (sharedSet.has(k) && !uniq.has(k)) uniq.set(k, why); };
  // 覆盖不同形态：热点被调类、CSP 页面类、数据类、成员最多的类
  scored.sort((x, y) => y.calls - x.calls).slice(0, Math.ceil(n / 3)).forEach(s => add(s.k, 'hot-callee'));
  shared.filter(k => k.startsWith('web.') || k.includes('.registeredobject')).slice(0, 3).forEach(k => add(k, 'csp-page'));
  shared.filter(k => k.startsWith('user.') || k.includes('abstract')).slice(0, 3).forEach(k => add(k, 'persistent'));
  scored.sort((x, y) => y.m - x.m).slice(0, Math.ceil(n / 3)).forEach(s => add(s.k, 'most-members'));
  for (const s of scored) { if (uniq.size >= n) break; add(s.k, 'filler'); }
  return [...uniq.entries()].slice(0, n).map(([k, why]) => ({ key: k, why }));
}

function main() {
  const opts = parseArgs();
  const dbA = resolveDb(opts.a), dbB = resolveDb(opts.b);
  const A = loadGraph(dbA), B = loadGraph(dbB);
  const out = { conflicts: [], representations: [], kindDiffs: [], generatedOnlyA: [], classOnly: { a: [], b: [] }, memberOnly: { a: [], b: [] }, memberOnlyKinds: {}, caseDiffs: [] };

  const cls = compareClasses(A, B, out);
  const mem = compareMembers(A, B, out);
  const edges = compareEdges(A, B);
  const picked = pickCases(A, B, opts.cases);
  const rows = runCases(A, B, picked.map(c => c.key), out, opts.labels);
  const caseWhy = Object.fromEntries(picked.map(c => [c.key, c.why]));

  const logPath = path.resolve(opts.log || path.join(path.dirname(dbB), 'compare-graphs.log'));
  const lines = [];
  lines.push(`A = ${dbA}  (${opts.labels[0]})  ns=${A.raw.metadata.namespace || '-'} classes=${A.classes.size} members=${A.members.size}`);
  lines.push(`B = ${dbB}  (${opts.labels[1]})  ns=${B.raw.metadata.namespace || '-'} classes=${B.classes.size} members=${B.members.size}`);
  lines.push('', '== 汇总 ==');
  lines.push(`classes : ${JSON.stringify(cls)}`);
  lines.push(`members : ${JSON.stringify(mem)}`);
  lines.push(`extends : ${JSON.stringify(edges.extends)}`);
  lines.push(`calls   : ${JSON.stringify(edges.calls)}`);
  lines.push('', '== 用例（同一问题的答案是否一致）==');
  for (const r of rows) lines.push(`  ${r.class}  members=${r.members} supers=${r.supers} callees=${r.callees} callers=${r.callers} -> ${r.verdict}  [${caseWhy[normName(r.class)] || '-'}]`);
  lines.push('', `== A 独有类 ${out.classOnly.a.length} ==`, ...out.classOnly.a.map(x => '  ' + x));
  lines.push('', `== B 独有类 ${out.classOnly.b.length} ==`, ...out.classOnly.b.map(x => '  ' + x));
  lines.push('', `== 签名冲突 ${out.conflicts.length} ==`);
  out.conflicts.slice(0, 400).forEach(c => lines.push(`  ${c.key}\n     A ${c.a}\n     B ${c.b}`));
  lines.push('', `== 表示法差异 ${out.representations.length} ==`);
  const repTally = out.representations.reduce((acc, r) => {
    const fields = Object.keys(r).filter(k => k !== 'key' && r[k] != null);
    acc[fields.sort().join('+')] = (acc[fields.sort().join('+')] || 0) + 1;
    return acc;
  }, {});
  lines.push('  按字段: ' + JSON.stringify(repTally));
  out.representations.slice(0, 400).forEach(c => lines.push('  ' + JSON.stringify(c)));
  lines.push('', `== kind 差异 ${out.kindDiffs.length} ==`);
  out.kindDiffs.slice(0, 200).forEach(c => lines.push(`  ${c.key}\n     A ${c.a}\n     B ${c.b}`));
  lines.push('', `== 仅${opts.labels[0]}成员 ${out.memberOnly.a.length} 按kind ${JSON.stringify(out.memberOnlyKinds.a)}（样例）==`);
  out.memberOnly.a.slice(0, 200).forEach(k => lines.push('  ' + k));
  lines.push('', `== 仅${opts.labels[1]}成员 ${out.memberOnly.b.length} 按kind ${JSON.stringify(out.memberOnlyKinds.b)}（样例）==`);
  out.memberOnly.b.slice(0, 200).forEach(k => lines.push('  ' + k));
  lines.push('', `== 仅${opts.labels[1]}的 extends ${edges.detail.ext.onlyB.length} ==`, ...edges.detail.ext.onlyB.slice(0, 60).map(x => '  ' + x));
  lines.push('', `== 仅${opts.labels[1]}的 calls ${edges.detail.cal.onlyB.length} ==`, ...edges.detail.cal.onlyB.slice(0, 60).map(x => '  ' + x));
  lines.push('', `== 仅服务端可见的生成成员 ${out.generatedOnlyA.length}（样例）==`);
  out.generatedOnlyA.slice(0, 60).forEach(k => lines.push('  ' + k));
  lines.push('', `== 用例差异明细 ${out.caseDiffs.length} ==`);
  for (const d of out.caseDiffs.slice(0, 20)) {
    lines.push(`  ${d.key}`);
    for (const f of ['members', 'supers', 'callees', 'callers']) {
      const sa = new Set(d.a[f]), sb = new Set(d.b[f]);
      const onlyA = d.a[f].filter(x => !sb.has(x)), onlyB = d.b[f].filter(x => !sa.has(x));
      if (onlyA.length || onlyB.length) lines.push(`    ${f}: 仅A ${onlyA.slice(0, 12).join(', ') || '-'} | 仅B ${onlyB.slice(0, 12).join(', ') || '-'}`);
    }
  }
  fs.writeFileSync(logPath, lines.join('\n') + '\n', 'utf8');

  const allMatch = rows.every(r => r.verdict === 'MATCH');
  console.log(`对比 ${opts.labels[0]}(${A.classes.size} 类) vs ${opts.labels[1]}(${B.classes.size} 类)`);
  console.log(`  类      MATCH ${cls.MATCH}  表示法 ${cls.REPRESENTATION}  仅${opts.labels[0]} ${cls.A_ONLY}  仅${opts.labels[1]} ${cls.B_ONLY}`);
  console.log(`  成员    MATCH ${mem.MATCH}  表示法 ${mem.REPRESENTATION}  仅${opts.labels[0]} ${mem.A_ONLY} (含生成 ${mem.GENERATED_A_ONLY})  仅${opts.labels[1]} ${mem.B_ONLY}  kind差异 ${mem.KIND_DIFF}  签名冲突 ${mem.CONFLICT}`);
  console.log(`  extends MATCH ${edges.extends.MATCH}  仅${opts.labels[0]} ${edges.extends.A_ONLY}  仅${opts.labels[1]} ${edges.extends.B_ONLY}`);
  console.log(`  calls   MATCH ${edges.calls.MATCH}  仅${opts.labels[0]} ${edges.calls.A_ONLY}  仅${opts.labels[1]} ${edges.calls.B_ONLY}`);
  console.log(`  用例 ${rows.length} 个：${allMatch ? '全部一致' : rows.filter(r => r.verdict !== 'MATCH').length + ' 个不一致'}`);
  console.log(`  明细 ${logPath}`);
}

main();
