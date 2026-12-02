'use strict';
const {createTempDirectory,ownsTempDirectory}=require('../../../../../scripts/tests/fixtures/temp-directory');
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {plan, connection, compile, validateResponse} = require('../compile-csp');
const good = {status: {errors: [], summary: ''}, result: {content: []}, console: ['Compilation finished successfully.']};

async function server(t, handler) {
  const instance = http.createServer(handler);
  await new Promise(resolve => instance.listen(0, '127.0.0.1', resolve));
  t.after(() => {instance.closeAllConnections(); instance.close();});
  return {protocol:'http:', hostname:'127.0.0.1', port:instance.address().port, path:'/api/atelier/v1/TEST/action/compile?flags=cuk&source=0', auth:'test:fake'};
}

test('single batch compiles exactly requested CSPs with elapsed time', async t => {
  let calls = 0;
  const options = await server(t, (req,res) => {
    if (req.method === 'HEAD') {res.writeHead(401);res.end();return;}
    res.setHeader('Set-Cookie','CSPSESSIONID=compile-fixture; Path=/api/atelier/');
    calls++;
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/api/atelier/v1/TEST/action/compile?flags=cuk&source=0');
    let body=''; req.on('data',d => body+=d); req.on('end', () => {
      assert.deepEqual(JSON.parse(body), ['web/csp/a.show.csp','web/csp/sub/b.csp']);
      res.end(JSON.stringify(good));
    });
  });
  const result = await compile(options, plan(['/web/csp/a.show.csp','web/csp/sub/b.csp','web/csp/a.show.csp'],'web/csp'));
  assert.equal(result.status,'compiled'); assert.equal(calls,1); assert.ok(result.elapsedMs>=0);
  assert.deepEqual(result.documentOutcomes, [
    {document:'web/csp/a.show.csp',outcome:'unverified'},
    {document:'web/csp/sub/b.csp',outcome:'unverified'}
  ]);
});

test('server and document-level failures are not success', () => {
  assert.equal(validateResponse({...good,status:{errors:['failed']}}).status,'compile-failed');
  assert.equal(validateResponse({...good,result:{content:[{name:'a.csp',status:'ERROR #5001'}]}}).status,'compile-failed');
  assert.throws(() => validateResponse({}));
});

test('compile receipt distinguishes regeneration, skipping and insufficient document evidence', () => {
  const documents = ['Fixture.Skipped.cls','Fixture.Changed.cls','Fixture.Unknown.cls','Fixture.Ambiguous.cls'];
  const console = [
    'Class Fixture.Skipped is up-to-date.',
    'Compiling class Fixture.Changed\r\nCompiling routine Fixture.Changed.1',
    'Compiling class Fixture.UnknownChild',
    'Class Fixture.Ambiguous is up-to-date.',
    'Compiling class Fixture.Ambiguous',
    'Compilation finished successfully in 0.774s.'
  ];
  const result = validateResponse({...good, console}, documents);
  assert.equal(result.status,'compiled');
  assert.deepEqual(result.documentOutcomes, [
    {document:documents[0],outcome:'up-to-date'},
    {document:documents[1],outcome:'regenerated'},
    {document:documents[2],outcome:'unverified'},
    {document:documents[3],outcome:'unverified'}
  ]);
  const failure = validateResponse({...good, console, result:{content:[{name:documents[1],status:'ERROR #5001'}]}}, documents);
  assert.equal(failure.status,'compile-failed');
  assert.deepEqual(failure.documentOutcomes[1], {document:documents[1],outcome:'failed'});
  const partial = validateResponse({...good, console:console.slice(0,-1)}, documents);
  assert.equal(partial.documentOutcomes[1].outcome,'unverified');
});

test('timeout makes one request and does not retry', async t => {
  let calls=0;
  const options=await server(t,()=>calls++);
  await assert.rejects(compile(options,plan(['web/csp/a.csp'],'web/csp'),100),/deadline/);
  assert.equal(calls,1);
});

test('redirects and malformed responses fail without following or retrying', async t => {
  for (const [status,body] of [[302,''],[200,'not-json'],[500,'error']]) {
    let calls=0;
    const options=await server(t,(_,res)=>{calls++;res.statusCode=status;res.setHeader('Location','http://127.0.0.1/elsewhere');res.end(body);});
    await assert.rejects(compile(options,plan(['web/csp/a.csp'],'web/csp')));
    assert.equal(calls,1);
  }
});

test('rejects physical paths, traversal, encoded paths and non-CSP targets', () => {
  for (const target of ['/physical/csp/a.csp','web/csp/../a.csp','web/csp/%2e/a.csp','web/csp/a.js','web\\csp\\a.csp']) {
    assert.throws(()=>plan([target],'web/csp'));
  }
  assert.throws(()=>plan([],'web/csp'));
});

test('connection uses MCP facts and explicit TLS setting, rejects namespace conflict', () => {
  const config={iris:{namespace:'TEST'},mcp:{serverName:'iris'}};
  const mcp={mcpServers:{iris:{env:{IRIS_HOST:'example.invalid',IRIS_SCHEME:'https',IRIS_WEB_PORT:'443',IRIS_USERNAME:'test',IRIS_PASSWORD:'fake',IRIS_NAMESPACE:'TEST',IRIS_TLS_VERIFY:'false'}}}};
  assert.equal(connection(config,mcp).rejectUnauthorized,false);
  delete mcp.mcpServers.iris.env.IRIS_TLS_VERIFY;
  assert.equal(connection(config,mcp).rejectUnauthorized,false);
  config.iris.tlsVerify=true;
  assert.equal(connection(config,mcp).rejectUnauthorized,true);
  mcp.mcpServers.iris.env.IRIS_TLS_VERIFY='false';
  assert.equal(connection(config,mcp).rejectUnauthorized,false);
  config.iris.namespace='OTHER'; assert.throws(()=>connection(config,mcp),/Namespace/);
});

test('CLI defaults to local plan without MCP config or remote connection', t => {
  const root=createTempDirectory('csp-plan-');
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'.agents/config'),{recursive:true});
  fs.mkdirSync(path.join(root,'.agents/.git'));
  fs.writeFileSync(path.join(root,'.agents/config/project-env.json'),JSON.stringify({web:{cspBasePath:'web/csp'}}));
  const result=spawnSync(process.execPath,[path.resolve(__dirname,'../compile-csp.js'),'--project-root',root,'--documents','web/csp/a.show.csp'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).status,'planned');
  assert.equal(fs.existsSync(path.join(root,'.mcp.json')),false);
});

test('on-demand standalone CSP compile branches by explicit demand kind without inferring it', async t => {
  const root = createTempDirectory('csp-demand-kind-'); t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const context = {workspaceRoot: root, contextRoot: path.join(root, '.agents')};
  fs.mkdirSync(path.join(context.contextRoot, 'config'), {recursive: true}); fs.mkdirSync(path.join(context.contextRoot, '.git'));
  fs.writeFileSync(path.join(context.contextRoot, 'config/project_context_profile.md'), '- contextMode: intent-first-on-demand-export\n');
  let calls = 0; const client = {compile: async () => {calls++; return good;}};
  const deployment = plan(['web/csp/a.csp'], 'web/csp');
  await assert.rejects(compile({}, deployment, 60000, {context, client}), /explicit-demand-kind-required/); assert.equal(calls, 0);
  await assert.rejects(compile({}, deployment, 60000, {context, client, kind: 'project'}), /on-demand CSP compilation/); assert.equal(calls, 0);
  assert.equal((await compile({}, deployment, 60000, {context, client, kind: 'standard'})).status, 'compiled'); assert.equal(calls, 1);
  fs.writeFileSync(path.join(context.contextRoot, 'config/iris_project_profile.md'), '- 默认需求交付类型：standard\n');
  assert.equal((await compile({}, deployment, 60000, {context, client})).status, 'compiled'); assert.equal(calls, 2);
  await assert.rejects(require('../compile-csp').main(['--project-root', root, '--documents', 'web/csp/a.csp', '--execute', '--kind', 'project']), error => error.code === 'on-demand-managed-compile-required');
  assert.equal(calls, 2);
  assert.equal(require('../compile-csp').args(['--kind', 'standard']).kind, 'standard');
  assert.throws(() => require('../compile-csp').args(['--kind', 'unknown']), /explicit-demand-kind-required/);
});

test('successful compile retains a logout warning without becoming an unknown compilation', async t => {
  let compiles=0,logouts=0;
  const options=await server(t,(req,res)=>{
    if(req.method==='HEAD'){logouts++;res.writeHead(404);res.end();return;}
    compiles++;res.setHeader('Set-Cookie','CSPSESSIONID=compile-warning; Path=/api/atelier/');res.end(JSON.stringify(good));
  });
  const result=await compile(options,plan(['web/csp/a.csp'],'web/csp'));
  assert.equal(result.status,'compiled');assert.equal(result.remoteExit.cleanupVerified,false);assert.equal(result.remoteExit.localResourcesClosed,true);
  assert.equal(compiles,1);assert.equal(logouts,1);
});
