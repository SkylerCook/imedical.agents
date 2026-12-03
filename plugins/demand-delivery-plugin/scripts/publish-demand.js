'use strict';

const { spawnSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const path = require('node:path');
const { pushPlan } = require('./commit-demand');

const sha = /^[a-f0-9]{40}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const digest = value => createHash('sha256').update(value).digest('hex');

function git(repo, args, timeout = 30000, configEnv = {}) {
  return spawnSync('git', ['-C', repo, ...args], {
    encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout,
    env: { ...process.env, ...configEnv, GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  });
}

function effectiveRemote(repo, remote, run) {
  if (!/^[a-z0-9][a-z0-9._/-]*$/i.test(remote || '')) throw new Error('需要注册的 Git remote 名称');
  const read = run(repo, ['remote', 'get-url', '--all', remote]);
  const push = run(repo, ['remote', 'get-url', '--push', '--all', remote]);
  const pushUrl = push.stdout?.trim();
  if (push.status !== 0 || !pushUrl || /[\r\n]/.test(pushUrl)) {
    throw new Error('自动发布需要唯一的 Git 推送目标');
  }
  return { pushUrl, sameReadUrl: read.status === 0 && read.stdout?.trim() === pushUrl };
}

function remoteFingerprint(repo, remote, run = git) {
  return digest(effectiveRemote(repo, remote, run).pushUrl);
}

function assertRemote(target, run) {
  const effective = effectiveRemote(target.worktree, target.remote, run);
  if (digest(effective.pushUrl) !== target.remoteFingerprint) {
    throw new Error('remote 配置与审批计划不一致');
  }
  return effective;
}

function readRemote(target, run, args, finalArg) {
  const effective = assertRemote(target, run);
  if (effective.sameReadUrl) return run(target.worktree, [...args, target.remote, finalArg]);

  const alias = `imedical-release-${randomBytes(8).toString('hex')}`;
  const count = Number(process.env.GIT_CONFIG_COUNT || '0');
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Git 配置环境无效');
  const configEnv = {
    GIT_CONFIG_COUNT: String(count + 1),
    [`GIT_CONFIG_KEY_${count}`]: `remote.${alias}.url`,
    [`GIT_CONFIG_VALUE_${count}`]: effective.pushUrl,
  };
  // Keep the effective destination out of process arguments and user-facing output.
  const resolved = run(target.worktree, ['ls-remote', '--get-url', alias], 30000, configEnv);
  if (resolved.status !== 0 || resolved.stdout?.trim() !== effective.pushUrl) throw new Error('无法安全定位实际推送目标');
  return run(target.worktree, [...args, alias, finalArg], 30000, configEnv);
}

function readRemoteTip(target, run) {
  const { ref } = target;
  let remoteResult;
  try { remoteResult = readRemote(target, run, ['ls-remote', '--refs', '--exit-code'], ref); }
  catch { return { status: 'target-changed' }; }
  if (remoteResult.status === 2) return { status: 'target-changed' };
  if (remoteResult.status !== 0) return { status: 'readback-unavailable' };
  const [tip, returnedRef, ...extra] = remoteResult.stdout.trim().split(/\s+/u);
  if (!sha.test(tip) || returnedRef !== ref || extra.length) return { status: 'readback-unavailable' };
  return { tip };
}

function fetchRemoteObjects(target, run) {
  try {
    return readRemote(target, run, ['fetch', '--refmap=', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--no-auto-maintenance'], target.ref).status === 0;
  } catch {
    return false;
  }
}

function readTarget(target, run) {
  const { worktree, commit } = target;
  const observed = readRemoteTip(target, run);
  let { tip } = observed;
  if (!tip) return observed;
  if (tip === commit) return { status: 'present', tip };
  if (tip === target.base) return { status: 'base', tip };

  if (run(worktree, ['cat-file', '-e', `${tip}^{commit}`]).status !== 0) {
    // Read the observed branch into the object database without updating local refs.
    if (!fetchRemoteObjects(target, run)) return { status: 'readback-unavailable' };
    const refreshed = readRemoteTip(target, run);
    tip = refreshed.tip;
    if (!tip) return refreshed;
    if (tip === commit) return { status: 'present', tip };
    if (tip === target.base) return { status: 'base', tip };
  }
  const ancestor = run(worktree, ['merge-base', '--is-ancestor', commit, tip]);
  if (ancestor.status === 0) return { status: 'present', tip };
  return { status: ancestor.status === 1 ? 'target-changed' : 'readback-unavailable', tip };
}

function transientFailure(result) {
  if (result.status === 0) return false;
  return result.error?.code === 'ETIMEDOUT' || /(?:connection reset by peer|failed to connect|connection timed out|operation timed out|timeout was reached|remote end hung up unexpectedly)/i.test(result.stderr || '');
}

function rejected(result) {
  return result.status !== 0 && /(?:\[(?:remote )?rejected\]|permission denied|authentication failed|protected branch|pre-receive hook declined|non-fast-forward|not allowed to push|terminal prompts disabled)/i.test(`${result.stderr || ''}\n${result.stdout || ''}`);
}

function confirmed(target, tip, attempts) {
  const { key, commit, remote, ref } = target;
  return { key, status: 'succeeded', attempts, receipt: {
    key, commit, remote, ref, remoteHash: tip, verified: true,
    ...(tip === commit ? {} : { containsVerified: true }),
  } };
}

function executeTarget(target, gitArgs, { readbackOnly = false, run = git } = {}) {
  const result = (status, reason, attempts) => ({ key: target.key, status, reason, attempts });
  let observed = readTarget(target, run);
  if (observed.status === 'present') return confirmed(target, observed.tip, 0);
  if (readbackOnly) return result('unknown', observed.status === 'base' ? 'previous-attempt-unconfirmed' : observed.status, 0);
  if (observed.status !== 'base') return result('failed', observed.status, 0);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try { assertRemote(target, run); }
    catch { return result(attempt === 1 ? 'failed' : 'unknown', 'target-changed', attempt - 1); }
    const push = run(target.worktree, gitArgs.slice(2), 60000);
    observed = readTarget(target, run);
    if (observed.status === 'present') return confirmed(target, observed.tip, attempt);
    if (observed.status !== 'base') return result('unknown', observed.status, attempt);
    if (rejected(push)) return result('failed', 'push-rejected', attempt);
    if (!transientFailure(push)) return result('unknown', 'push-not-confirmed', attempt);
  }
  return result('unknown', 'transient-push-not-confirmed', 2);
}

function releaseDigest(id, owner, state) {
  const item = state.demands.find(entry => entry.id === id);
  return digest(JSON.stringify([id, owner, state.scopeHash, item?.release?.planHash,
    ...new Set([state.authorizations.commit?.quote, state.authorizations.push?.quote])]));
}

function planRelease(state, id, owner, api, run = git) {
  const item = state.demands.find(entry => entry.id === id);
  if (!item?.release || !owner || item.claim?.owner !== owner) {
    throw new Error('需要由本需求的发布占用者准备隔离候选');
  }
  api.assertReleasePlan(state, item);
  if (item.publication?.owner !== owner && !item.release.repositories.every(target => target.status === 'succeeded')) {
    throw new Error('需要由本需求的发布占用者准备隔离候选');
  }
  const { commit, push } = state.authorizations;
  if (!commit?.quote || !push?.quote || commit.scopeHash !== state.scopeHash || push.scopeHash !== state.scopeHash) {
    throw new Error('未找到本范围内的用户提交与推送授权');
  }
  const repositories = item.release.repositories.map(target => {
    if (target.status === 'succeeded') return { target };
    assertRemote(target, run);
    let proposed;
    try {
      proposed = pushPlan({ demand: id, repo: target.worktree, kind: item.release.kind, remote: target.remote,
        ref: target.ref, base: target.base, commit: target.commit, files: target.files, quote: push.quote });
    } catch { throw new Error(`仓库 ${target.key} 的隔离候选未通过推送范围校验`); }
    if (proposed.status !== 'ready') throw new Error(`仓库 ${target.key} 的隔离候选不是本需求的单独快进发布`);
    return { target, gitArgs: proposed.gitArgs };
  });
  const quotes = [...new Set([commit.quote, push.quote])];
  const approvalDigest = releaseDigest(id, owner, state);
  const descriptions = repositories.filter(({ target }) => target.status !== 'succeeded').map(({ target }) =>
    `${target.repo} 的 ${target.commit}（远端基线 ${target.base}，${target.files.length} 个文件）推送至 ${target.remote} ${target.ref}`);
  const justification = descriptions.length
    ? `用户授权原话为${quotes.map(quote => `「${quote}」`).join('、')}。需求 ${id} 使用已验收隔离候选发布。${descriptions.join('；')}。获准后执行快进推送并回读远端，计划 ${approvalDigest}。`
    : `需求 ${id} 的全部仓库已有远端发布回执。计划 ${approvalDigest}。`;
  return { id, owner, digest: approvalDigest, planHash: item.release.planHash, repositories, justification };
}

function recordRelease(plan, directory, api, target, status, fields = {}, checkAttempt = false) {
  return api.mutate(directory, state => {
    if (status === 'running' && releaseDigest(plan.id, plan.owner, state) !== plan.digest) {
      throw new Error('发布计划与送审范围不同');
    }
    if (status === 'running' || checkAttempt) {
      const current = state.demands.find(item => item.id === plan.id)?.release?.repositories.find(repo => repo.key === target.key);
      if (!current || current.status !== target.status || current.at !== target.at) throw new Error('发布尝试已变化，请重新核对');
    }
    return api.apply(state, 'record-release', {
      id: plan.id, owner: plan.owner, planHash: plan.planHash, key: target.key, status, ...fields,
    });
  });
}

function publish(plan, directory, api, run = git) {
  const repositories = [];
  for (const { target, gitArgs } of plan.repositories) {
    if (target.status === 'succeeded') {
      repositories.push({ key: target.key, status: 'succeeded', attempts: 0, receipt: target.receipt });
      continue;
    }
    const readbackOnly = ['running', 'unknown'].includes(target.status);
    if (!readbackOnly) recordRelease(plan, directory, api, target, 'running');
    const result = executeTarget(target, gitArgs, { readbackOnly, run });
    if (result.status === 'succeeded') recordRelease(plan, directory, api, target, 'succeeded', { receipt: result.receipt });
    else if (!readbackOnly) recordRelease(plan, directory, api, target, result.status, { evidenceRef: result.reason });
    repositories.push(result);
  }
  return { id: plan.id, ok: repositories.every(item => item.status === 'succeeded'), repositories };
}

function reconcile(plan, directory, api, key, evidence, run = git) {
  const target = plan.repositories.find(entry => entry.target.key === key)?.target;
  if (!['running', 'unknown'].includes(target?.status)) throw new Error('该仓库没有待核对的发布尝试');
  const observed = readTarget(target, run);
  if (observed.status === 'present') {
    const result = confirmed(target, observed.tip, 0);
    recordRelease(plan, directory, api, target, 'succeeded', { receipt: result.receipt });
    return result;
  }
  const advanced = observed.status === 'target-changed' && observed.tip &&
    run(target.worktree, ['merge-base', '--is-ancestor', target.base, observed.tip]).status === 0;
  if ((observed.status === 'base' || advanced) && evidence?.trim()) {
    recordRelease(plan, directory, api, target, 'failed', { evidenceRef: evidence.trim() }, true);
    return advanced ? { key, status: 'needs-replan', remoteHash: observed.tip, attempts: 0 } :
      { key, status: 'ready-to-retry', attempts: 0 };
  }
  return { key, status: 'unknown', reason: observed.status === 'base' || advanced ? 'executor-exit-evidence-required' : observed.status, attempts: 0 };
}

function releaseTarget(repo, remote, ref, fetch) {
  if (!/^refs\/heads\/[^\s]+$/.test(ref || '') || git(repo, ['check-ref-format', ref]).status !== 0) {
    throw new Error('需要完整的 Git 目标分支 ref');
  }
  const target = { worktree: repo, remote, ref, remoteFingerprint: remoteFingerprint(repo, remote) };
  let observed = readRemoteTip(target, git);
  if (!observed.tip) throw new Error('无法回读实际推送目标的基线');
  if (fetch && git(repo, ['cat-file', '-e', `${observed.tip}^{commit}`]).status !== 0) {
    if (!fetchRemoteObjects(target, git)) throw new Error('无法获取实际推送目标的基线对象');
    observed = readRemoteTip(target, git);
    if (!observed.tip || git(repo, ['cat-file', '-e', `${observed.tip}^{commit}`]).status !== 0) {
      throw new Error('实际推送目标在获取期间发生变化，请重新读取基线');
    }
  }
  return { remote, ref, remoteHash: observed.tip, remoteFingerprint: target.remoteFingerprint };
}

function main(argv = process.argv.slice(2)) {
  const [command, ...input] = argv;
  const fetch = command === 'target' && input[0] === '--fetch';
  const flags = fetch ? input.slice(1) : input;
  const basic = ['--directory', '--id', '--owner'];
  const required = { fingerprint: ['--repo', '--remote'], target: ['--repo', '--remote', '--ref'], plan: basic,
    publish: [...basic, '--plan'], reconcile: [...basic, '--plan', '--key'] };
  const options = {};
  try {
    if (command === '--help') {
      process.stdout.write('publish-demand.js <plan|publish|reconcile> --directory <project task dir> --id <demand> --owner <owner> [--plan <digest>] [--key <repository> [--evidence <executor exit evidence>]]\npublish-demand.js target [--fetch] --repo <root> --remote <name> --ref <full branch ref>\npublish-demand.js fingerprint --repo <root> --remote <name>\n');
      return 0;
    }
    if (!Object.hasOwn(required, command) || flags.length % 2 !== 0) throw new Error('参数无效，使用 --help 查看');
    const expected = command === 'reconcile' ? [...required[command], '--evidence'] : required[command];
    for (let i = 0; i < flags.length; i += 2) {
      const [field, value] = flags.slice(i, i + 2);
      if (!expected.includes(field) || Object.hasOwn(options, field) || !value || value.startsWith('--')) throw new Error('参数无效，使用 --help 查看');
      options[field] = value;
    }
    if (required[command].some(field => !Object.hasOwn(options, field))) throw new Error('参数无效，使用 --help 查看');
    if (command === 'fingerprint') {
      process.stdout.write(JSON.stringify({ remoteFingerprint: remoteFingerprint(path.resolve(options['--repo']), options['--remote']) }) + '\n');
      return 0;
    }
    if (command === 'target') {
      process.stdout.write(JSON.stringify(releaseTarget(path.resolve(options['--repo']), options['--remote'], options['--ref'], fetch)) + '\n');
      return 0;
    }
    const api = require('./acceptance-session');
    const directory = path.resolve(options['--directory']);
    const plan = planRelease(api.load(directory), options['--id'], options['--owner'], api);
    if (command === 'plan') {
      const repositories = plan.repositories.map(({ target }) => {
        const { key, repo, remote, ref, base, commit, files, status } = target;
        return { key, repo, remote, ref, base, commit, files, status };
      });
      process.stdout.write(JSON.stringify({ id: plan.id, digest: plan.digest, repositories, justification: plan.justification }, null, 2) + '\n');
      return 0;
    }
    if (!digestPattern.test(options['--plan']) || options['--plan'] !== plan.digest) throw new Error('发布计划与送审范围不同');
    if (command === 'reconcile') {
      const result = reconcile(plan, directory, api, options['--key'], options['--evidence']);
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      return result.status === 'unknown' ? 1 : 0;
    }
    const result = publish(plan, directory, api);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return result.ok ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
}

module.exports = { remoteFingerprint, executeTarget, reconcile, main };
if (require.main === module) process.exitCode = main();
