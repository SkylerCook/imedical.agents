const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const script = path.join(__dirname, '../check-business-entry.js');
function run(kind, changes = {}) {
  const item = {kind, entry:'治疗业务', owner:'已有接入平台', business:'按科室查询',
    minimumRequest:'当前登录科室', platform:kind === 'his-page' ? ['login','session','menu-access'] : ['caller-auth','api-access','token'],
    newControls:[], evidence:{file:__filename,line:1,match:"require('node:test')"}, ...changes};
  return spawnSync(process.execPath,[script],{input:JSON.stringify({entries:[item]}),encoding:'utf8'});
}
for (const [kind, control] of [['his-page','menu-access'],['hospital-api','token']]) {
  test(kind + ' accepts platform ownership and rejects local control', () => {
    assert.equal(run(kind).status,0);
    assert.equal(run(kind,{newControls:[{kind:control}]}).status,1);
  });
}
test('requires current evidence and an explicit basis for new business rules', () => {
  assert.equal(run('his-page',{platform:[]}).status,1);
  assert.equal(run('his-page',{evidence:{file:__filename,line:1,match:'missing-symbol'}}).status,1);
  assert.equal(run('his-page',{newControls:[{kind:'business',rule:'科室范围'}]}).status,1);
  assert.equal(run('his-page',{newControls:[{kind:'business',rule:'科室范围',confirmedRequirement:'科室仅查看本科记录'}]}).status,0);
});
