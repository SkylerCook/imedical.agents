'use strict';
const fs = require('node:fs');
const path = require('node:path');
const remote = require('./iris-remote-operations');
const configuration = require('./project-configuration');
const {hash, failure} = require('./iris-session-manager');
const mcp = require('../iris-mcp');
const verifiedBinaries=new Map();

function verifyVendor(executable) {
  executable=fs.realpathSync(executable);
  const stat=fs.statSync(executable),metadata=path.join(path.dirname(executable),'..','managed-build.json');
  if(!fs.existsSync(metadata))throw failure('session-patched-vendor-required');
  const build=JSON.parse(fs.readFileSync(metadata,'utf8').replace(/^\uFEFF/,''));
  if(build.schema!=='iris-managed-vendor/v1' || !['managed-sessions-v5','managed-sessions-v6'].includes(build.patch))throw failure('session-patched-vendor-mismatch');
  const fingerprint=hash([executable,stat.size,stat.mtimeMs,build.sha256]);
  if(!verifiedBinaries.has(fingerprint)) {
    const actual=require('node:crypto').createHash('sha256').update(fs.readFileSync(executable)).digest('hex');
    if(actual!==build.sha256)throw failure('session-patched-vendor-mismatch');
    verifiedBinaries.set(fingerprint,true);
  }
  return build;
}

function configuredServerName(context) {
  const profile=require('./iris-selected-target').selection(context);
  if (profile) return profile.serverName;
  return require('./project-environment').read(context,{optional:true,inherit:false}).config.mcp?.serverName || 'iris-agentic-dev';
}
function describe(projectRoot, serverName, {localOnly=false} = {}) {
  const context = require('./workspace-context').resolveWorkspaceContext(path.resolve(projectRoot));
  const selected = require('./iris-selected-target').selected(context);
  serverName ||= selected?.serverName || configuredServerName(context);
  selected?.checkName(serverName,'.mcp.json');
  if(!localOnly)remote.assertRemoteAllowed(context);
  const config = JSON.parse(fs.readFileSync(path.join(context.workspaceRoot, '.mcp.json'), 'utf8').replace(/^\uFEFF/, ''));
  const server = config.mcpServers?.[serverName];
  selected?.checkServer(server,'.mcp.json',true);
  if (!server || !localOnly && server.disabled === true) throw failure('session-server-disabled-or-missing');
  const env = {IRIS_TLS_VERIFY:'false', ...(server.env || {})};
  if(env.IRIS_TOOLSET && env.IRIS_TOOLSET!=='merged')throw failure('session-toolset-review-required');
  if (!env.IRIS_HOST || !env.IRIS_NAMESPACE || !env.IRIS_WEB_PORT) throw failure('session-target-incomplete');
  const connection = {protocol: (env.IRIS_SCHEME || 'https') + ':', hostname: env.IRIS_HOST, port: Number(env.IRIS_WEB_PORT),
    namespace: env.IRIS_NAMESPACE, username: env.IRIS_USERNAME, password: env.IRIS_PASSWORD,
    rejectUnauthorized: String(env.IRIS_TLS_VERIFY ?? 'false').toLowerCase() !== 'false'};
  const instance = remote.instanceIdentity(connection);
  let policy = configuration.inspect(context, 'irisRemotePolicy').value;
  if (policy) {
    if (!localOnly && policy.enabled !== true) throw failure('session-policy-explicitly-disabled');
    if (policy.schema !== 'iris-remote-policy/v1') throw failure('session-policy-invalid');
    remote.frameworkSessionLimit(policy);
    if(!require('node:path').isAbsolute(policy.coordinationRoot || '') || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(policy.poolKey || '') || policy.maxConcurrent!==undefined && policy.maxConcurrent!==1)throw failure('session-policy-invalid');
    policy=remote.managedPolicy(context,policy,true,connection);
    if (!localOnly) {
      // Resource admission belongs to owner.run/SessionManager after effects and scope are derived.
      remote.poolStatus({policy:{...policy,coordinationRoot:policy.legacyCoordinationRoot || policy.coordinationRoot}});
    }
  }
  let backend = configuration.inspect(context, 'irisSessionBackend').value;
  if (!backend && /(?:^|[\\/])iris-agentic-dev(?:\.exe)?$/i.test(server.command || '')) {
    backend = {schema: 'iris-session-backend/v1', serverName, command: server.command,
      args: server.args || ['mcp']};
  }
  if (!backend || backend.schema !== 'iris-session-backend/v1' || backend.serverName !== serverName) throw failure('session-managed-entry-required');
  if (!backend.command || !Array.isArray(backend.args)) throw failure('session-backend-invalid');
  const executable=fs.realpathSync(path.resolve(context.workspaceRoot,backend.command)),stat=fs.statSync(executable);
  let runtimeIdentity=[executable,stat.size,stat.mtimeMs];
  if(!localOnly && /(?:^|[\\/])iris-agentic-dev(?:\.exe)?$/i.test(executable)) {
    const build=verifyVendor(executable);
    runtimeIdentity=['managed-vendor',build.sha256];
  }
  backend={...backend,command:executable};
  const effectiveArgs=[];
  for(let i=0;i<backend.args.length;i++) {
    const flag=backend.args[i];
    if(flag==='--config') {const configPath=path.resolve(context.workspaceRoot,backend.args[++i]);effectiveArgs.push(flag,hash(fs.readFileSync(configPath,'utf8')));}
    else if(flag==='--workspace') {i++;}
    else effectiveArgs.push(flag);
  }
  // Credentials are resolved here, in the user's process, never sent in CLI arguments or receipts.
  const admission = policy?.enabled ? [policy.poolKey, policy.coordinationRoot, policy.legacyCoordinationRoot] : null;
  return {context, connection, env, backend, policy, pool: policy?.allowSharedPool === true ? policy.poolKey : instance,
    identity: hash([instance, Object.fromEntries(Object.entries(env).sort(([a],[b])=>a.localeCompare(b))), connection.rejectUnauthorized, runtimeIdentity, effectiveArgs, env.IRIS_NAMESPACE, admission])};
}
async function verifyBackendConfiguration(client, expected, assertSession) {
  assertSession();
  const response = await client.request('tools/call', {name:'check_config', arguments:{}});
  assertSession();
  if (response.error || response.result?.isError) throw failure('session-backend-config-check-failed');
  const check = mcp.extractToolText(response);
  if (check.connected !== true) throw failure('session-backend-connection-unavailable');
  if (String(check.host).toLowerCase() !== expected.hostname.toLowerCase() || Number(check.port) !== expected.port || check.namespace !== expected.namespace) {
    throw failure('session-backend-target-mismatch');
  }
  return check;
}
async function open(operation) {
  const d = describe(operation.projectRoot, operation.serverName);
  if (d.identity !== (operation.configurationIdentity || operation.identity) || d.pool !== operation.pool) throw failure('session-configuration-changed');
  const owner = d.policy?.coordinationRoot && d.policy?.poolKey
    ? remote.createRemoteOperation({policy:d.policy,connection:d.connection,channel:operation.channel,writeRiskOwner:'session-manager',writeRiskFile:operation.writeRiskFile}) : null;
  try {owner?.acquire();} catch(error) {error.beforeSend=true;throw error;}
  if (operation.channel === 'atelier') {
    const client = require('./atelier-client').createAtelierClient({connection: operation.connection, context: d.context, managedHost:true,owner:owner || undefined});
    return {call: op => {if(describe(op.projectRoot,op.serverName).identity!==d.identity)throw failure('session-configuration-changed');return client.request(...op.args);}, close: async () => {const exit=await client.close();return owner?owner.close(exit):exit;}};
  }
  const inherited=Object.fromEntries(Object.keys(process.env).filter(key=>/^IRIS_/i.test(key)).map(key=>[key,undefined]));
  const client = new mcp.JsonLineMcpClient(d.backend.command, d.backend.args, {...inherited,...d.env, IRIS_MANAGED_NO_RETRIES:'1'}, {cwd: d.context.workspaceRoot});
  const assertSession = (beforeSend = true) => {
    const stopped=client.stderr.match(/IMEDICAL_HTTP_STOP=(401|403|503)/);
    if(stopped)throw Object.assign(failure(stopped[1]==='503'?'session-service-unavailable':'session-authentication-failed',beforeSend),{status:Number(stopped[1])});
    if (client.stderr.includes('IMEDICAL_SESSION_STOP=identity-unverified')) throw Object.assign(failure('session-identity-unverified',beforeSend),{sessionUncertain:true,...(beforeSend ? {} : {writeOutcome:'unknown'})});
  };
  try {
    await client.request('initialize', {protocolVersion: '2024-11-05', capabilities: {}, clientInfo: {name: 'imedical-session-manager', version: '1.0.0'}});
    client.notify('notifications/initialized', {});
    await verifyBackendConfiguration(client, {...d.connection, namespace:d.env.IRIS_NAMESPACE}, assertSession);
  } catch(e) {
    const exit = await client.close();
    e.beforeSend = true;
    e.backendExit = {processExited:exit.processExited, localResourcesClosed:exit.processExited,
      cleanupVerified:exit.processExited && exit.gracefulExit && exit.logout?.completed===true && exit.logout.attempted===exit.logout.acknowledged && !client.stderr.includes('IMEDICAL_SESSION_STOP=')};
    owner?.close(e.backendExit);
    throw e;
  }
  return {
    async call(op) {
      // Re-read local authorization/configuration at dispatch, including queued requests.
      const current = describe(op.projectRoot, op.serverName);
      if (current.identity !== d.identity) throw failure('session-configuration-changed');
      const params = structuredClone(op.params);
      if(params.name==='iris_symbols_local') {
        params.arguments ||= {};
        params.arguments.workspace_path=path.resolve(current.context.workspaceRoot,params.arguments.workspace_path || '.');
      }
      if(params.name==='kb' && params.arguments?.path)params.arguments.path=path.resolve(current.context.workspaceRoot,params.arguments.path);
      if (params.arguments?.namespace && params.arguments.namespace !== d.env.IRIS_NAMESPACE) throw failure('session-namespace-mismatch');
      const execute = async () => {
      assertSession();
      const dispatchBefore = [...client.stderr.matchAll(/IMEDICAL_HTTP_SEND=(\d+)/g)].at(-1)?.[1];
      const result = await client.request(op.method, params, op.timeoutMs || 60000);
      const payload = mcp.extractToolText(result);
      const carrierRejected = params.name === 'iris_execute_method' && payload?.error_code === 'IRIS_EXECUTE_ERROR' &&
        payload.error === 'PUT doc failed: HTTP 405 Method Not Allowed' ||
        params.name === 'iris_execute' && payload?.error_code === 'HTTP_EXECUTION_FAILED' &&
        /^iris_execute: HTTP\/Atelier execution failed \(PUT doc failed: HTTP 405 Method Not Allowed\)\. No docker fallback available \(IRIS_CONTAINER not set\)\./.test(payload.error || '');
      const executionDisabled = ['iris_execute','iris_execute_method'].includes(params.name) &&
        result.result?.isError === true && payload?.error_code === 'DESTRUCTIVE_TOOLS_DISABLED';
       // v1.7.1 rejects these operations before uploading or compiling the target.
       const compileGateRejected = result.result?.isError === true && payload?.success === false && payload.error_code === 'COMPILE_TIME_EXEC_BLOCKED' &&
         (params.name === 'iris_compile' || params.name === 'iris_doc' && params.arguments?.mode === 'put');
      try { assertSession(false); }
      catch (error) {
        error.toolResponse = result;
        const dispatchAfter = [...client.stderr.matchAll(/IMEDICAL_HTTP_SEND=(\d+)/g)].at(-1)?.[1];
        const atelierExecution = payload?.execution_path === 'atelier' || params.name === 'iris_execute' && payload?.error_code === 'HTTP_EXECUTION_FAILED';
        if (atelierExecution && dispatchBefore !== undefined && dispatchAfter === dispatchBefore) {
          error.beforeSend = true;
          delete error.writeOutcome;
        }
        if (typeof payload?.error_code === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(payload.error_code)) error.toolErrorCode = payload.error_code;
        if (payload?.error_code === 'SERVER_ERROR' && /error sending request/i.test(payload.error || '')) error.transportError = 'request-failed';
         if (carrierRejected || executionDisabled || compileGateRejected) error.writeOutcome = 'rejected';
        if (!result.error && !result.result?.isError && payload?.success === true) error.writeOutcome = 'verified-applied';
        throw error;
      }
      if (result.error || result.result?.isError) {
        const unavailable = /(?:HTTP\s*503|503\s+Service Unavailable|"(?:httpStatus|statusCode)"\s*:\s*503)/i.test(JSON.stringify(result));
        if (unavailable) throw Object.assign(failure('session-service-unavailable', false), {status: 503});
        if (/(?:HTTP\s*(401|403)|401\s+Unauthorized|403\s+Forbidden)/i.test(JSON.stringify(result))) throw Object.assign(failure('session-authentication-failed',false),{status:401});
        // A rejected temporary carrier upload has not reached compilation or
        // execution. Match the vendor's exact phase, not an arbitrary HTTP error
        // buried in user code or a multi-step tool's output.
         const rejected = result.error && [-32601, -32602].includes(result.error.code) || carrierRejected || executionDisabled || compileGateRejected ||
          params.name === 'iris_test' && payload?.error_code === 'NAMESPACE_NOT_FOUND';
        if (rejected) return result;
        if (op.effects === 'write') {
          const error = failure('session-write-outcome-unverified', false);
          error.toolResponse = result;
          if (typeof payload?.error_code === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(payload.error_code)) error.toolErrorCode = payload.error_code;
          throw error;
        }
        const error = failure('session-tool-failed', false);
        error.toolResponse = result;
        if (/^[A-Z][A-Z0-9_]{0,79}$/.test(payload?.error_code || '')) error.toolErrorCode = payload.error_code;
        if (payload?.error_code === 'SERVER_ERROR' && /error sending request/i.test(payload.error || '')) error.transportError = 'request-failed';
        throw error;
      }
      return result;
      };
      client.onNotification=op.notify;
      try {return await (owner ? owner.run({effects:op.effects,scope:op.scope,operation:'managed-mcp-call'},execute) : execute());}
      finally {client.onNotification=null;}
    },
    async close() {
      const receipt = await client.close();
      const logoutAcknowledged = receipt.logout?.completed === true && receipt.logout.attempted === receipt.logout.acknowledged && !client.stderr.includes('IMEDICAL_SESSION_STOP=');
      const exit = {...receipt, logoutAcknowledged, cleanupVerified: receipt.processExited && receipt.gracefulExit && logoutAcknowledged,
        serverSessionGoneVerified:false,licenseReleaseVerified: false};
      if(!exit.cleanupVerified)owner?.markUnknown('mcp-process-exit-unverified');
      return owner ? owner.close(exit) : exit;
    }
  };
}
function targetBinding(env) {
  return hash([env.IRIS_HOST,Number(env.IRIS_WEB_PORT),env.IRIS_NAMESPACE,env.IRIS_SCHEME || 'https',
    String(env.IRIS_TLS_VERIFY ?? 'false').toLowerCase(),env.IRIS_USERNAME]);
}
function operation(params) {
  const d = describe(params.projectRoot, params.serverName);
  if (params.expectedTarget && params.expectedTarget!==targetBinding(d.env)) throw failure('session-target-changed-reconnect');
  if (params.channel === 'atelier') {
    const c=params.connection, a=params.args;
    if (!c || c.hostname!==d.connection.hostname || c.port!==d.connection.port || c.protocol!==d.connection.protocol || c.rejectUnauthorized!==d.connection.rejectUnauthorized ||
      c.auth !== (d.connection.username ? d.connection.username+':'+(d.connection.password || '') : undefined) || !Array.isArray(a) || !['GET','HEAD','POST','PUT','DELETE'].includes(a[0])) throw failure('session-atelier-target-mismatch');
    const prefix='/api/atelier/v1/'+encodeURIComponent(d.env.IRIS_NAMESPACE)+'/';
    if(c.path!==prefix || typeof a[1]!=='string' || /(?:^|\/)\.\.(?:\/|$)|[\r\n#]/.test(a[1]) || a[1].startsWith('/') ||
      Object.keys(a[3] || {}).some(key=>['authorization','cookie','host'].includes(key.toLowerCase())))throw failure('session-atelier-path-not-admitted');
    return {...params,scope:require('./iris-operation-scope').fromAtelier(c,a[0],a[1],a[2]),effects:['GET','HEAD'].includes(a[0]) || a[0]==='POST' && a[1]==='docs' ? 'read-only':'write',pool:d.pool,configurationIdentity:d.identity,identity:hash([d.identity,'atelier',c.path,c.ca])};
  }
  if (params.method !== 'tools/call' || typeof params.params?.name !== 'string') throw failure('session-operation-invalid');
  const name = params.params.name, args = params.params.arguments || {};
  if (['iris_add_server','iris_remove_server','iris_import_servers','compare_document','compare_namespace','iris_test_server'].includes(name) || args.server || args.server_name) throw failure('session-multi-target-not-admitted');
  const write = mcp.isWriteLike(name, args);
  const targets = name === 'iris_doc' && ['put','delete'].includes(String(args.mode || '').toLowerCase()) && !args.compile && !args.names && typeof args.name === 'string' && /\.(?:cls|mac|inc|int|csp|js|css|html?)$/i.test(args.name) ? [args.name] : null;
  const scope = require('./iris-operation-scope').makeScope(d.connection,targets);
  if (write && params.allowWrite !== true) throw failure('session-write-authorization-required');
  return {...params, scope, channel: 'mcp', effects: write ? 'write' : 'read-only', identity: d.identity, pool: d.pool};
}
module.exports = {describe, open, operation, verifyVendor, verifyBackendConfiguration,targetBinding,configuredServerName};
