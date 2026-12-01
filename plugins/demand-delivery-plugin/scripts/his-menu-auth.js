'use strict';

// Match the IRIS business entry pattern, and follow a menu predicate only to
// callers in the same source that actually refuse an operation.
function browserFindings(text) {
  const lines = text.split(/\r?\n/);
  const hits = [];
  lines.forEach((line, i) => {
    // Same-function, immediate boolean guard in an iMedical business script.
    const match = /^\s*(?:const|let|var)\s+(\w+)\s*=\s*(?:[\w.]+\.)?(?:getMainMenu|getMenuTree)\([^;]*\.some\([^;]*(?:\.linkUrl|\.url|\.level|\.depth)\s*={2,3}\s*(?:"[^"]+\.csp"|'[^']+\.csp'|\d+)\s*\)/i.exec(line);
    if (!match) return;
    const next = lines.slice(i + 1, i + 4).join('\n');
    const refuse = new RegExp('^\\s*if\\s*\\(\\s*!' + match[1] +
      '\\s*\\)\\s*\\{?\\s*(?:return\\b|throw\\b)');
    if (refuse.test(next)) hits.push({key:line.trim() + '\n' + next.match(refuse)[0].trim(),line:i+1});
  });
  return hits;
}

function findings(text, file) {
  if (/\.[cm]?js$/i.test(file) && /(?:^|\/)[^/]+-(?:ws|mc)\/scripts\//i.test(file)) return browserFindings(text);
  if (!/\.(cls|csp)$/i.test(file) ||
      !(/^(?:Class\s+DHCDoc\.)/im.test(text) || /(?:^|\/)[^/]+-(?:ws|mc)\//i.test(file))) return [];
  const methods = [];
  let method = {name:'page', lines:[]};
  methods.push(method);
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || /^(?:\/\/|;|<!--)/.test(line)) return;
    const def = /^(?:class)?method\s+(\w+)/i.exec(line);
    if (def) { method = {name:def[1],lines:[]}; methods.push(method); }
    method.lines.push({line, number:i+1});
  });
  const hits = [];
  for (const source of methods) {
    const body = source.lines.map(x => x.line).join('\n');
    if (!/(?:GetMainMenu\s*\(|\^websys\.MenuI\s*\()/i.test(body)) continue;
    const comparison = source.lines.find(x =>
      /\.LinkUrl\s*['!]?=+\s*"[^"]+\.csp/i.test(x.line) ||
      /\$o(?:rder)?\(\^websys\.MenuI\("SubMenuOf1",[^,]+,[^)]+\)\)/i.test(x.line) && /\s(?:s|set)\s+\w+\s*=\s*1/i.test(x.line));
    if (!comparison) continue;
    const flag = /\b(?:s|set)\s+(\w+)\s*=\s*(?:\([^)]*\.LinkUrl|1\b)/i.exec(comparison.line)?.[1];
    if (!flag) continue;
    const deniedFlag = new RegExp("(?:if\\s+|(?:quit|q|return):)\\(?['!]" + flag + "\\b", "i");
    const returnsFlag = source.lines.some(x => new RegExp("^(?:q|quit|return)\\s+" + flag + "$","i").test(x.line));
    for (const caller of methods) {
      const predicate = new RegExp('\\.\\.' + source.name + '\\s*\\(', 'i');
      const deny = caller.lines.find(x =>
        /(?:\bq(?:uit)?\s*:|\bif\s+['!]|\breturn\s*:)/i.test(x.line) &&
        /(?:error|拒绝|无权|未开放|禁止|无权限)/i.test(x.line) &&
        (caller === source ? deniedFlag.test(x.line) : returnsFlag && predicate.test(x.line)));
      if (deny) hits.push({key:[source.name,comparison.line,caller.name,deny.line].join('\n'),line:deny.number});
    }
  }
  return hits;
}

function inspect(before, after, file) {
  const existing = new Set(findings(before,file).map(hit => hit.key));
  const added = findings(after,file).find(hit => !existing.has(hit.key));
  if (added) throw Error('HIS-MENU-AUTH ' + file + ':' + added.line +
    ' 菜单配置改变会拒绝原可办理的业务。移除业务菜单判权，沿用平台授权和既有业务校验。');
}
module.exports = {inspect};
