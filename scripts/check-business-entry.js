'use strict';

const fs = require('node:fs');
const path = require('node:path');

const platformRights = new Set(['login', 'session', 'menu-access', 'caller-auth', 'api-access', 'token']);
const required = { 'his-page': ['login', 'session', 'menu-access'],
  'hospital-api': ['caller-auth', 'api-access', 'token'] };

function check(input, root) {
  if (!Array.isArray(input.entries) || !input.entries.length) throw Error('须列出本次涉及的接入入口');
  for (const entry of input.entries) {
    if (!Object.hasOwn(required, entry.kind)) throw Error('未知入口类型');
    const fields = ['entry', 'owner', 'business', 'minimumRequest'];
    for (const field of fields) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) throw Error('缺少 ' + field);
    }
    if (!Array.isArray(entry.platform) || !required[entry.kind].every(x => entry.platform.includes(x))) {
      throw Error('平台职责不完整：' + entry.entry);
    }
    if (!Array.isArray(entry.newControls)) throw Error('须明确本次新增的业务访问条件，无新增时填 []');
    for (const control of entry.newControls) {
      if (!control || platformRights.has(control.kind) || control.kind !== 'business') {
        throw Error('业务需求不能承接平台职责：' + entry.entry);
      }
      if (!control.rule?.trim() || !control.confirmedRequirement?.trim()) throw Error('新增业务条件缺少已确认需求依据');
    }
    const evidence = entry.evidence;
    if (!evidence || !Number.isSafeInteger(evidence.line) || evidence.line < 1 ||
        typeof evidence.match !== 'string' || !evidence.match.trim()) throw Error('缺少可回读的同类入口证据');
    const file = path.resolve(root, evidence.file);
    const line = fs.readFileSync(file, 'utf8').split(/\r?\n/)[evidence.line - 1];
    if (!line || !line.includes(evidence.match)) throw Error('证据行与当前源码不符：' + evidence.file);
  }
}

module.exports = { check };

if (require.main === module) {
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
    if ('demandBaseline' in input) require('./lib/demand-baseline').checkBaseline(input.demandBaseline, input.workItem || {}, process.cwd());
    else check(input, process.cwd());
    console.log('business-entry-ready');
  } catch (error) {
    console.error('business-entry-blocked: ' + error.message);
    process.exitCode = 1;
  }
}
