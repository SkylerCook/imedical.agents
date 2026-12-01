'use strict';

const { check } = require('../check-business-entry');
function checkBaseline(baseline, item, root) {
  for (const key of ['delivery','preserve','acceptance']) {
    if (typeof baseline?.[key] !== 'string' || !baseline[key].trim()) throw Error('需求基线缺少 ' + key);
  }
  if (!Array.isArray(baseline.changes)) throw Error('须列明已确认的业务变化，无变化填 []');
  for (const change of baseline.changes) {
    for (const key of ['before','after','affected','confirmation']) {
      if (typeof change?.[key] !== 'string' || !change[key].trim()) throw Error('业务变化缺少 ' + key);
    }
  }
  // Inspect the proposed behavior too: a plan author may omit businessChanges.
  // Limit this check to affirmative menu-based refusal of a business operation.
  for (const statement of [item.title, ...(item.completionCriteria || [])]) {
    if (typeof statement !== 'string') continue;
    for (const clause of statement.split(/[。；;\n]/)) {
      if (/(?:移除|删除|撤掉|禁止新增|不得新增|不按|不应按|不再按|不再根据).{0,16}菜单/.test(clause)) continue;
      const checksNavigation = /(?:按|根据|校验|匹配).{0,22}菜单.{0,12}(?:URL|层级|路径)/i.test(clause);
      const refusesOperation = /(?:拒绝|拦截|阻断|禁止).{0,12}(?:访问|查询|操作|结束)|(?:页面或接口|业务查询|业务操作).{0,8}受限/.test(clause);
      if ((checksNavigation || /无菜单授权/.test(clause)) && refusesOperation) {
        throw Error('菜单归平台管理，退回业务入口附加条件：' + clause.trim());
      }
    }
  }
  for (const proposal of item.businessChanges || []) {
    if (!baseline.changes.some(change => change.after === proposal)) throw Error('未确认的业务变化：' + proposal);
  }
  if (item.businessEntries) check({entries:item.businessEntries}, root);
}
module.exports = {checkBaseline};
