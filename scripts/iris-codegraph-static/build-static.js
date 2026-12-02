#!/usr/bin/env node
'use strict';

/**
 * 静态源码建图：从本地 Git 源码树的 *.cls UDL 直接产出 IRISGraph，不连接 IRIS。
 * 输出契约与 plugins/iris-codegraph/scripts/iris-codegraph-build.js 一致，交给同一个 write-sqlite.py 落库。
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function parseArgs() {
  const a = process.argv.slice(2);
  const opts = { root: null, out: null, lines: [], limit: 0, quiet: false, callRule: 'extended', classes: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--root') opts.root = a[++i];
    else if (a[i] === '--out') opts.out = a[++i];
    else if (a[i] === '--line') opts.lines.push(a[++i]);
    else if (a[i] === '--limit') opts.limit = Number(a[++i]);
    else if (a[i] === '--call-rule') opts.callRule = a[++i];
    else if (a[i] === '--classes') opts.classes = a[++i];
    else if (a[i] === '--quiet') opts.quiet = true;
    else if (a[i] === '--help') {
      console.log('用法: node build-static.js --root <backend源码根> [--out <目录>] [--line <产品线目录>]... [--limit N] [--classes <类名清单>] [--call-rule extended|upstream] [--quiet]');
      console.log('  --call-rule upstream: 只按上游 iris-codegraph-build.js 的 ##class 正则（原文、方法名不含 %）抽调用，用于与 MCP 分支对齐结果');
      console.log('  --classes: 按类名清单（每行一个，大小写不敏感）收窄建图范围，用于与 MCP 分支锁定的类集对齐');
      process.exit(0);
    } else throw new Error('未知参数: ' + a[i]);
  }
  if (!['extended', 'upstream'].includes(opts.callRule)) throw new Error('--call-rule 只能是 extended 或 upstream');
  return opts;
}

function workspaceRoot() {
  let dir = __dirname;
  while (path.basename(dir) !== '.agents') {
    const parent = path.dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
  return path.dirname(dir);
}

// 把注释与字符串内容替换为空格，长度与换行位置保持不变，便于按原始行号回指源码。
// ObjectScript 的行注释有 // 、; 、#; 三种；''' 是多行字面串；keepStrings=true 时保留 "..." 内容。
function maskNonCode(text, keepStrings) {
  const out = text.split('');
  const n = text.length;
  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
  };
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      let j = i + 2;
      while (j < n && text[j] !== '\n') j++;
      blank(i, j);
      i = j;
    } else if (c === '/' && text[i + 1] === '*') {
      let j = i + 2;
      while (j < n && !(text[j] === '*' && text[j + 1] === '/')) j++;
      blank(i, Math.min(j + 2, n));
      i = j + 2;
    } else if (c === "'" && text[i + 1] === "'" && text[i + 2] === "'") {
      let j = i + 3;
      while (j < n && !(text[j] === "'" && text[j + 1] === "'" && text[j + 2] === "'")) j++;
      blank(i, Math.min(j + 3, n));
      i = j + 3;
    } else if (c === ';') {
      // 保留 ';' 本身：scanDeclEnd 用它判定声明在语句结束处终止，只屏蔽注释正文
      let j = i;
      while (j < n && text[j] !== '\n') j++;
      blank(i + 1, j);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < n) {
        if (text[j] === '"') {
          if (text[j + 1] === '"') { j += 2; continue; }
          break;
        }
        j++;
      }
      if (!keepStrings) blank(i + 1, j);
      i = j + 1;
    } else i++;
  }
  return out.join('');
}

// XData 块装的是 HTML/SQL/JSON，其中的 ';' 与花括号不代表 ObjectScript 结构：
// 整块屏蔽到列 0 的收尾 '}'（含该行），成对屏蔽后花括号深度不漂移。
function maskXDataBlocks(code) {
  const lines = code.split('\n');
  for (let li = 0; li < lines.length; li++) {
    if (!/^\s*XData\b/.test(lines[li])) continue;
    let j = li + 1;
    lines[li] = lines[li].replace(/[^\r\n]/g, ' ');
    while (j < lines.length && !/^\}/.test(lines[j])) { lines[j] = lines[j].replace(/[^\r\n]/g, ' '); j++; }
    if (j < lines.length) lines[j] = lines[j].replace(/[^\r\n]/g, ' ');
    li = j;
  }
  return lines.join('\n');
}

function topLevelIdx(text, token) {
  let d = 0, inStr = null;
  const isWord = token !== '=';
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    // 默认值字符串里的 as/=/, 不是语法分隔符，例如 Parameter G = "…, as iris_sql_query runs …"
    if (inStr) { if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) d--;
    else if (d !== 0) continue;
    else if (!isWord) { if (c === '=') return k; }
    else if (k > 0 && /\w/.test(text[k - 1])) continue;
    else if (new RegExp('^' + token + '(?![\\w])', 'i').test(text.slice(k))) return k;
  }
  return -1;
}

function splitTopLevel(text, seps) {
  const parts = [];
  let depth = 0, start = 0, inStr = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && seps.includes(c)) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map(s => s.trim()).filter(Boolean);
}

// 关键字块 [ a = b, c ] 按顶层逗号切成属性 map
function parseKeywordBlock(block) {
  const map = {};
  if (!block) return map;
  for (const part of splitTopLevel(block, ',')) {
    const eq = part.indexOf('=');
    if (eq < 0) map[part.replace(/\s+/g, ' ')] = true;
    else map[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return map;
}

// 类体起始 '{'：关键字块 [ Owner = {_PUBLIC} ] 里的花括号不算，必须在 [] 之外。
function findClassBodyOpen(code, from) {
  let brack = 0;
  for (let i = from; i < code.length; i++) {
    const c = code[i];
    if (c === '[') brack++;
    else if (c === ']') brack--;
    else if (c === '{' && brack === 0) return i;
  }
  return -1;
}

// 成员声明的边界：顶层 '{' 是方法体起始；顶层 ';' 表示 Property/Parameter/Index 一类无体声明；
// 顶层 ']' 后直接换行则是 CodeMode = expression 之类把 '{' 写在关键字块里的声明，同样无方法体。
function scanDeclEnd(code, from) {
  let paren = 0, brack = 0;
  for (let i = from; i < code.length; i++) {
    const c = code[i];
    if (c === '(') paren++;
    else if (c === ')') paren--;
    else if (c === '[') brack++;
    else if (c === ']') brack--;
    else if (paren === 0 && brack === 0 && c === '{') return { end: i };
    else if (paren === 0 && brack === 0 && c === ';') return { end: i };
    else if (paren === 0 && brack === 0 && c === '\n' && /\]\s*$/.test(code.slice(from, i))) return { end: i };
  }
  return { end: code.length };
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

function docstringBefore(rawLines, headerLine) {
  const docs = [];
  for (let i = headerLine - 2; i >= 0; i--) {
    const t = rawLines[i].trim();
    if (t.startsWith('///')) docs.unshift(t.replace(/^\/{3}/, '').trim());
    else if (t === '') { if (docs.length) break; continue; }
    else break;
  }
  return docs.length ? docs.join('\n') : null;
}

function parseUdl(fileText, relPath, module, callRule) {
  const rawText = fileText;
  const rawLines = fileText.split(/\r?\n/);
  const code = maskXDataBlocks(maskNonCode(fileText, false));
  // 动态调用（##class("X") / $classmethod("X","M")）的目标名在字符串里，需要一份保留字符串的副本
  const codeKeepStr = maskXDataBlocks(maskNonCode(fileText, true));

  const header = /^[^\S\n]*Class\s+([%\w.]+)\s*(?:Extends\s+([\s\S]*?))?\s*(?:\[([\s\S]*?)\])?\s*\{?\s*$/m.exec(code);
  if (!header) return null;
  const className = header[1];
  const headerLine = lineOf(code, header.index);
  if (module === undefined) module = null;

  // Extends (A, B) 的括号是列表定界符，不是名称的一部分；整体剥掉再按顶层逗号切
  let superText = (header[2] || '').trim();
  while (superText.startsWith('(') && superText.endsWith(')')) {
    let d = 0, closesAtEnd = true;
    for (let i = 0; i < superText.length; i++) {
      if (superText[i] === '(') d++;
      else if (superText[i] === ')') { d--; if (d === 0 && i !== superText.length - 1) { closesAtEnd = false; break; } }
    }
    if (!closesAtEnd) break;
    superText = superText.slice(1, -1).trim();
  }
  if (!superText) {
    // 跨行写法：Extends 换行再接类名。只取到类体 '{' 为止，否则会把方法名当成父类。
    const bodyOpen = findClassBodyOpen(code, header.index);
    const region = code.slice(header.index + header[0].length, bodyOpen < 0 ? header.index + header[0].length : bodyOpen);
    const ext = /\bExtends\b([\s\S]*)/i.exec(region);
    if (ext) {
      const kb = ext[1].indexOf('[');   // 关键字块不属于父类列表
      superText = (kb < 0 ? ext[1] : ext[1].slice(0, kb)).replace(/^\s*,?\s*/, '');
    }
  }
  const supers = splitTopLevel(superText.replace(/\s+/g, ' '), ',');
  const classKeywords = parseKeywordBlock(header[3] || '');
  const classDoc = docstringBefore(rawLines, headerLine) || null;

  const bodyStart = findClassBodyOpen(code, header.index);
  if (bodyStart < 0) return null;

  const members = [];
  let depth = 1;
  // Query 块内的 ClassMethod/XData 是编译后真实存在的方法，与类体同级对待
  let queryOpen = false;
  const memberRe = /^(\s*)((?:Class\s*Method)|Method|Property|Parameter|Query|Trigger|Index|ForeignKey|Constraint|Relationship)\b/;

  // 逐行扫描，维护花括号深度；UDL 成员声明出现在 depth===1（类体内、方法体外）
  let idx = bodyStart + 1;
  let lineNo = lineOf(code, bodyStart);
  while (idx < code.length) {
    const nl = code.indexOf('\n', idx);
    const seg = code.slice(idx, nl < 0 ? code.length : nl);

    if (depth === 1 || (queryOpen && depth === 2)) {
      const m = memberRe.exec(seg);
      if (m) {
        const kw = m[2].replace(/\s+/g, ' ');
        if (kw === 'Query') queryOpen = true;
        const isMethod = /^Class\s*Method$/.test(m[2]) || m[2] === 'Method';
        // 结构判定用屏蔽副本，声明内容取原文：屏蔽会把字符串字面量变成空格，默认值会丢失
        const declEnd = scanDeclEnd(code, idx).end;
        const declText = rawText.slice(idx, declEnd).replace(/\s+$/, '').replace(/;$/, '');
        const kwMatch = /\[([\s\S]*)\]\s*$/.exec(declText);
        const kws = parseKeywordBlock(kwMatch ? kwMatch[1] : '');
        const before = kwMatch ? declText.slice(0, kwMatch.index) : declText;

        if (isMethod) {
          const sig = /^(?:\s*)(Class\s*Method|Method)\s+([%\w]+)\s*\(([\s\S]*)$/.exec(declText);
          let formal = '', ret = '';
          if (sig) {
            const rest = sig[3];
            const close = (() => { let d = 1, k = 0; while (k < rest.length) { if (rest[k] === '(') d++; else if (rest[k] === ')') { d--; if (!d) break; } k++; } return k; })();
            formal = rest.slice(0, close);
            ret = (/As\s+([%\w.]+)/.exec(rest.slice(close)) || [])[1] || '';
          }
          members.push({
            kind: 'method', name: sig ? sig[2] : null, isClassMethod: /^Class\s*Method/.test(declText),
            formal, returns: ret || null, keywords: kws, line: lineNo,
            doc: docstringBefore(rawLines, lineNo)
          });
        } else if (kw === 'Property' || kw === 'Parameter') {
          const isProp = kw === 'Property';
          const re = isProp ? /^Property\s+([\s\S]*)$/ : /^Parameter\s+([\s\S]*)$/;
          const body = ((re.exec(before.replace(/\s+/g, ' ').trim().replace(/;$/, '')) || [])[1] || '');
          const asIdx = topLevelIdx(body, 'As');
          const namesRaw = asIdx < 0 ? body : body.slice(0, asIdx);
          const tail = asIdx < 0 ? '' : body.slice(asIdx + 2).replace(/^\s+/, '');
          const eqTail = topLevelIdx(tail, '=');
          const eqNames = topLevelIdx(namesRaw, '=');
          let def = null, type = null, namePart = namesRaw;
          if (asIdx >= 0) {
            type = (eqTail < 0 ? tail : tail.slice(0, eqTail)).trim();
            if (eqTail >= 0) def = tail.slice(eqTail + 1).trim();
          }
          if (asIdx < 0 && eqNames >= 0) {
            namePart = namesRaw.slice(0, eqNames);
            def = namesRaw.slice(eqNames + 1).trim();
          }
          for (const nm of splitTopLevel(namePart, ',')) {
            const clean = nm.trim().replace(/^"([^"]*)"$/, '$1');
            members.push({
              kind: isProp ? 'property' : 'parameter', name: clean, type: type || null,
              defaultValue: isProp ? null : def, keywords: kws, line: lineNo, doc: docstringBefore(rawLines, lineNo)
            });
          }
        } else if (kw === 'Relationship') {
          // %Dictionary 把 Relationship 落成属性，服务端图因此比只解析 Property 的静态图多这批成员；Inverse 侧源码另有显式声明
          const rel = /^Relationship\s+([%\w]+)\s+As\s+([%\w.]+)/i.exec(before.replace(/\s+/g, ' ').trim());
          if (rel) members.push({
            kind: 'property', name: rel[1], type: rel[2], relTarget: rel[2],
            keywords: kws, line: lineNo, doc: docstringBefore(rawLines, lineNo)
          });
        }
      }
    }

    const depthBefore = depth;
    for (const c of seg) { if (c === '{') depth++; else if (c === '}') depth--; }
    if (queryOpen && depth === 1 && depthBefore > 1) queryOpen = false;
    lineNo++;
    if (depth <= 0) break;
    idx = nl < 0 ? code.length : nl + 1;
  }

  // 调用抽取：以方法体区间为界，注释与字符串已在 code 中屏蔽
  const calls = [];
  const bounds = members.filter(x => x.kind === 'method').map((x, n, arr) => ({
    name: x.name, line: x.line,
    end: n + 1 < arr.length ? arr[n + 1].line - 1 : rawLines.length
  }));
  const push = (targetClass, targetMethod, line, form, confidence) => calls.push({ targetClass, targetMethod, line, form, confidence, owner: ownerOf(line) });
  function ownerOf(line) {
    const hit = bounds.filter(b => line >= b.line && line <= b.end).sort((a, b) => b.line - a.line)[0];
    return hit ? hit.name : null;
  }

  // IRIS 源码里 ##class / ##Class 混用（本仓 5239 处大写），语言本身不分大小写，抽取必须忽略大小写
  const reStatic = /##class\s*\(\s*([%\w.]+)\s*\)\s*\.?\s*([%\w]*)/gi;
  // 与上游 iris-codegraph-build.js:176 完全同式，跑原文（不屏蔽注释），方法名不接受 %；大小写敏感是上游行为，此处刻意保留以复现
  const reUpstream = /##class\(([A-Za-z0-9_.%]+)\)\.([A-Za-z0-9]+)/g;
  const reLiteral = /##class\s*\(\s*"([^"]+)"\s*\)/gi;
  const reClassmethod = /\$\{\s*classmethod\s*\}\s*\(\s*"([^"]+)"\s*,\s*"([^"]+)"/gi;
  const reClassmethodPlain = /\$classmethod\s*\(\s*"([^"]+)"\s*,\s*"([^"]+)"/gi;
  const codeLines = code.split('\n');
  const dynLines = codeKeepStr.split('\n');
  if (callRule === 'upstream') {
    for (let ln = 0; ln < rawLines.length; ln++) {
      let m;
      reUpstream.lastIndex = 0;
      while ((m = reUpstream.exec(rawLines[ln])) !== null) push(m[1], m[2], ln + 1, 'static', 1.0);
    }
  } else
  for (let ln = 0; ln < rawLines.length; ln++) {
    const dyn = dynLines[ln] || '';
    const masked = codeLines[ln] || '';
    let m;
    reStatic.lastIndex = 0;
    while ((m = reStatic.exec(masked)) !== null) push(m[1], m[2] || null, ln + 1, 'static', 1.0);
    reLiteral.lastIndex = 0;
    while ((m = reLiteral.exec(dyn)) !== null) push(m[1].trim(), null, ln + 1, 'literal-class-name', 0.6);
    for (const re of [reClassmethod, reClassmethodPlain]) {
      re.lastIndex = 0;
      while ((m = re.exec(dyn)) !== null) push(m[1].trim(), m[2], ln + 1, 'classmethod-dynamic', 0.6);
    }
  }

  return {
    className, relPath, module, headerLine, supers, classKeywords, docstring: classDoc,
    members, calls, parseOf: { file: relPath, lines: rawLines.length }
  };
}

function walk(dir, acc) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    // web/ 下的 *.cls 是 CSP 页面类（菜单入口），必须入图；只按扩展名收集，无需按目录名排除。
    if (ent.isDirectory()) { if (ent.name !== '.git') walk(full, acc); }
    else if (ent.name.endsWith('.cls')) acc.push(full);
  }
  return acc;
}

function main() {
  const opts = parseArgs();
  if (!opts.root) throw new Error('必须指定 --root（本地 ObjectScript 源码根目录）');
  const root = path.resolve(workspaceRoot(), opts.root);
  const outDir = path.resolve(workspaceRoot(), opts.out || '.');
  const graphDir = path.join(outDir, '.iris-codegraph');
  fs.mkdirSync(graphDir, { recursive: true });

  let files = walk(root, []);
  if (opts.lines.length) files = files.filter(f => opts.lines.some(l => path.relative(root, f).split(path.sep)[0] === l));
  if (opts.limit) files = files.slice(0, opts.limit);

  const parsed = [];
  const skipped = [];
  const t0 = Date.now();
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    const module = rel.split('/')[0];
    let text = fs.readFileSync(f, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const r = parseUdl(text, rel, module, opts.callRule);
    if (!r) skipped.push(rel);
    else parsed.push(r);
    if (!opts.quiet && parsed.length % 400 === 0) console.log(`  已解析 ${parsed.length}/${files.length} ...`);
  }

  // 与 MCP 分支对齐时用类清单收窄，保证两侧比较的是同一批类
  let scoped = parsed;
  if (opts.classes) {
    const keep = new Set(fs.readFileSync(path.resolve(workspaceRoot(), opts.classes), 'utf8')
      .split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean));
    scoped = parsed.filter(c => keep.has(c.className.toLowerCase()));
    if (!opts.quiet) console.log(`  类清单收窄: 解析 ${parsed.length} → 保留 ${scoped.length}（清单 ${keep.size} 个类名）`);
  }

  // 与上游一致的 graph-data 结构
  const nodes = [], edges = [], fileList = [];
  const classId = new Map();
  let nextId = 1;
  const addNode = n => { const id = nextId++; nodes.push(Object.assign({ id }, n)); if (n.kind === 'class') classId.set(n.qualified_name, id); return id; };

  for (const c of scoped) {
    fileList.push({ path: c.relPath, language: 'objectscript', module: c.module, last_modified: fs.statSync(path.join(root, c.relPath)).mtimeMs });
    addNode({
      kind: 'class', name: c.className.split('.').pop(), qualified_name: c.className, file_path: c.relPath,
      start_line: 1, docstring: c.docstring, language: 'objectscript', module: c.module,
      metadata: {
        super: c.supers.length ? c.supers.join(',') : null,
        abstract: !!c.classKeywords.Abstract,
        classType: typeof c.classKeywords.ClassType === 'string' ? c.classKeywords.ClassType : null,
        sourcePath: c.relPath
      }
    });
  }

  for (const c of scoped) {
    const cid = classId.get(c.className);
    for (const m of c.members) {
      if (m.kind === 'method') {
        const formalNorm = (m.formal || '').replace(/\s+/g, ' ').trim();
        const node = {
          kind: 'method', name: m.name, qualified_name: `${c.className}::${m.name}`, file_path: c.relPath,
          start_line: m.line, signature: `${m.name}(${formalNorm})${m.returns ? ' As ' + m.returns : ''}`,
          visibility: m.keywords.Private ? 'private' : 'public', is_exported: !m.keywords.Private,
          is_static: !!m.isClassMethod, docstring: m.doc, language: 'objectscript', module: c.module,
          metadata: { returnType: m.returns || null, formalSpec: formalNorm || null, final: !!m.keywords.Final }
        };
        const mid = addNode(node);
        edges.push({ kind: 'contains', source: cid, target: mid, file_path: c.relPath, start_line: m.line, confidence: 1.0 });
      } else if (m.kind === 'property') {
        const mid = addNode({
          kind: 'property', name: m.name, qualified_name: `${c.className}::${m.name}`, file_path: c.relPath,
          start_line: m.line, visibility: m.keywords.Private ? 'private' : 'public', is_exported: !m.keywords.Private,
          docstring: m.doc, language: 'objectscript', module: c.module,
          metadata: { type: m.type || null, collection: /%List|%Dictionary/i.test(m.type || '') ? m.type : null }
        });
        edges.push({ kind: 'contains', source: cid, target: mid, file_path: c.relPath, start_line: m.line, confidence: 1.0 });
      } else if (m.kind === 'parameter') {
        const mid = addNode({
          kind: 'parameter', name: m.name, qualified_name: `${c.className}::${m.name}`, file_path: c.relPath,
          start_line: m.line, language: 'objectscript', module: c.module,
          metadata: { type: m.type || null, defaultValue: m.defaultValue, final: !!m.keywords.Final }
        });
        edges.push({ kind: 'contains', source: cid, target: mid, file_path: c.relPath, start_line: m.line, confidence: 1.0 });
      }
    }
  }

  for (const c of scoped) {
    const cid = classId.get(c.className);
    for (const sup of c.supers) {
      let sid = classId.get(sup);
      if (sid == null) sid = addNode({ kind: 'class', name: sup.split('.').pop(), qualified_name: sup, file_path: null, metadata: { stub: true } });
      edges.push({ kind: 'extends', source: cid, target: sid, file_path: c.relPath, start_line: c.headerLine, confidence: 1.0 });
    }
  }

  const classSeen = new Set();
  for (const c of scoped) {
    for (const call of c.calls) {
      let tid = classId.get(call.targetClass);
      if (tid == null && !classSeen.has(call.targetClass)) {
        classSeen.add(call.targetClass);
        tid = addNode({ kind: 'class', name: call.targetClass.split('.').pop(), qualified_name: call.targetClass, file_path: null, metadata: { stub: true, referencedOnly: true } });
      }
      if (tid == null) continue;
      // 边拓扑与上游保持一致（class → class），方法归属只作为 metadata 保留，
      // 否则 icg-query.js 的 callers/callees 按类节点 join 会查不到结果。
      const src = classId.get(c.className);
      edges.push({
        kind: 'calls', source: src, target: tid, file_path: c.relPath, start_line: call.line, confidence: call.confidence,
        metadata: { targetClass: call.targetClass, targetMethod: call.targetMethod, form: call.form, callerClass: c.className, callerMethod: call.owner }
      });
    }
  }

  const byKind = {};
  nodes.forEach(n => byKind[n.kind] = (byKind[n.kind] || 0) + 1);
  const metadata = {
    index_state: 'complete',
    indexed_at: new Date().toISOString(),
    namespace: 'STATIC-GIT-TREE',
    indexed_with_version: 'iris-codegraph-build-static-0.1',
    indexed_with_extraction_version: 'udl-mask-parse-no-server',
    total_classes: parsed.length,
    total_methods: byKind.method || 0,
    total_properties: byKind.property || 0,
    total_parameters: byKind.parameter || 0,
    source_root: root,
    files_skipped_no_header: skipped.length
  };

  const dataPath = path.join(graphDir, 'graph-data.json');
  fs.writeFileSync(dataPath, JSON.stringify({ files: fileList, nodes, edges, metadata }, null, 2), 'utf8');

  const py = path.resolve(__dirname, '../../plugins/iris-codegraph/scripts/write-sqlite.py');
  const r = spawnSync('python', [py, dataPath], { encoding: 'utf8', stdio: 'pipe' });
  if (r.status !== 0) throw new Error('SQLite 写入失败: ' + (r.stderr || r.stdout));

  console.log(`[完成] 静态图谱: ${path.join(graphDir, 'iris-codegraph.db')}`);
  console.log(`  类 ${parsed.length} / 方法 ${byKind.method || 0} / 属性 ${byKind.property || 0} / 参数 ${byKind.parameter || 0} / 边 ${edges.length}`);
  console.log(`  Relationship 落成属性 ${scoped.reduce((n, c) => n + c.members.filter(m => m.relTarget).length, 0)} 条（Inverse 侧在源码里另有显式 Property 声明，无需跨类补点）`);
  console.log(`  无 Class 头跳过 ${skipped.length}${skipped.length ? '（' + skipped.slice(0, 3).join(', ') + '）' : ''}，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (skipped.length) fs.writeFileSync(path.join(outDir, 'skipped.txt'), skipped.join('\n'), 'utf8');
}

main();
