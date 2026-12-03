'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { resolveWorkspaceContext, resolveSourceFilePath, resolveGitRootForPath } = require('../../../scripts/lib/workspace-context');
const { TYPES, configureHook, verifyStandardCommitMessage } = require('./commit-message-policy');

const SCHEMA = 'iris-demand-commit-plan/v1';
const KINDS = new Set(['standard', 'project']);
const PROCESS_BUDGET_MS = 120000;
const processStartedAt = Date.now();

function parseArgs(argv) {
  const args = { command: argv[2] || '', files: [], modifications: [] };
  for (let index = 3; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--confirm-commit') args.confirmCommit = true;
    else if (token === '--verify') args.verify = true;
    else if (token === '--isolated') args.isolated = true;
    else if (token === '--no-id') args.noId = true;
    else if (token === '--file') args.files.push(requiredValue(argv, ++index, token));
    else if (token === '--modification') args.modifications.push(requiredValue(argv, ++index, token));
    else if (token.startsWith('--')) args[toCamel(token.slice(2))] = requiredValue(argv, ++index, token);
    else throw new Error(`未知参数: ${token}`);
  }
  return args;
}

function requiredValue(argv, index, option) {
  if (index >= argv.length || argv[index].startsWith('--')) throw new Error(`${option} 缺少值`);
  return argv[index];
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}

function runGit(root, args, options = {}) {
  const remainingBudget = PROCESS_BUDGET_MS - (Date.now() - processStartedAt);
  if (remainingBudget <= 0) throw new Error('提交工具本轮执行已达到 2 分钟上限，请检查当前 Git 卡点后重试');
  if ((process.env.DEMAND_COMMIT_DEBUG === '1' || process.env.IRIS_DEMAND_COMMIT_DEBUG === '1')) process.stderr.write(`[git:start] ${root} :: ${args.join(' ')}\n`);
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: options.encoding || 'utf8',
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 20 * 1024 * 1024,
    timeout: Math.min(options.timeout || 60000, remainingBudget),
    env: { ...process.env, ...options.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' },
  });
  if ((process.env.DEMAND_COMMIT_DEBUG === '1' || process.env.IRIS_DEMAND_COMMIT_DEBUG === '1')) process.stderr.write(`[git:end] status=${result.status} ${args[0]}\n`);
  if (result.error) throw new Error(`git -C ${root} ${args.join(' ')} 执行异常: ${result.error.message}${result.error.code === 'EBUSY' ? '；请检查宿主同步子进程环境（EBUSY 不唯一指向 stdin）' : ''}`);
  if (result.status !== 0 && !options.allowFailure) {
    const message = String(result.stderr || result.stdout || '').trim();
    throw new Error(`git -C ${root} ${args.join(' ')} 失败${message ? `: ${message}` : ''}`);
  }
  return result;
}

function gitText(root, args, options = {}) {
  return String(runGit(root, args, options).stdout || '').trim();
}

function comparable(value) {
  const normalized = path.resolve(value).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isWithin(candidate, root) {
  const child = comparable(candidate);
  const parent = comparable(root);
  return child === parent || child.startsWith(`${parent}${path.sep}`);
}

function existingAncestor(filePath) {
  let current = path.resolve(filePath);
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) throw new Error(`无法为文件定位现有父目录: ${filePath}`);
    current = parent;
  }
  return fs.statSync(current).isDirectory() ? current : path.dirname(current);
}

function findGitRoot(filePath) {
  const start = existingAncestor(filePath);
  let current = start;
  while (true) {
    if (fs.existsSync(path.join(current, '.git'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  const root = gitText(start, ['rev-parse', '--show-toplevel']);
  if (!root) throw new Error(`文件不属于 Git 仓库: ${filePath}`);
  return path.resolve(root);
}

function assertAllowedRepo(context, repoRoot) {
  if (context.mode === 'workspace-overlay') {
    if (!context.gitRoots.some((root) => comparable(fs.realpathSync.native(root)) === comparable(repoRoot))) {
      throw new Error(`仓库不在 workspace-overlay 声明的 GitRoot 中: ${repoRoot}`);
    }
    return;
  }
  if (!isWithin(repoRoot, fs.realpathSync.native(context.workspaceRoot))) throw new Error(`仓库超出 WorkspaceRoot: ${repoRoot}`);
}

function assertSourceRepo(context, filePath, repoRoot) {
  assertAllowedRepo(context, repoRoot);
  if (context.mode === 'workspace-overlay') {
    const physicalContext = { ...context, sourceRoots: context.sourceRoots.map(source => ({
      ...source, target: fs.realpathSync.native(source.target),
    })) };
    const source = resolveGitRootForPath(physicalContext, filePath);
    if (comparable(fs.realpathSync.native(source.gitRoot)) !== comparable(repoRoot)) {
      throw new Error('SourceRoot GitRoot does not match actual repository: ' + filePath);
    }
  }
}

function relativeGitPath(repoRoot, filePath) {
  const relative = path.relative(repoRoot, path.resolve(filePath)).replace(/\\/g, '/');
  if (!relative || relative === '..' || relative.startsWith('../')) throw new Error(`文件超出仓库边界: ${filePath}`);
  return relative;
}

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function legacyFileState(repoRoot, files) {
  const states = [];
  for (const file of files) {
    const status = gitText(repoRoot, ['status', '--porcelain=v1', '--untracked-files=all', '--', file], { allowFailure: false });
    if (!status) throw new Error(`计划文件没有 Git 变更: ${path.join(repoRoot, file)}`);
    const staged = runGit(repoRoot, ['diff', '--cached', '--binary', '--', file]).stdout || '';
    const unstaged = runGit(repoRoot, ['diff', '--binary', '--', file]).stdout || '';
    const absolute = path.join(repoRoot, file);
    let untracked = '';
    if (/^\?\?/.test(status) && fs.existsSync(absolute) && fs.statSync(absolute).isFile()) {
      untracked = hash(fs.readFileSync(absolute));
    }
    states.push({ file, status, stagedHash: hash(staged), unstagedHash: hash(unstaged), untrackedHash: untracked });
  }
  return states;
}

function legacyStateFingerprint(states) {
  return hash(JSON.stringify(states));
}

function caseOnlyRenames(statusByFile, requestedFiles) {
  if (process.platform !== 'win32') return [];
  const additions = new Map();
  for (const [file, item] of statusByFile) {
    if (/^\? |^1 A[^D] /.test(item.status)) {
      const key = file.toLowerCase();
      additions.set(key, additions.has(key) ? null : file);
    }
  }
  const renames = [];
  for (const [from, item] of statusByFile) {
    if (!/^1 (?:D\.|\.D) /.test(item.status)) continue;
    const key = from.toLowerCase();
    const to = additions.get(key);
    if (to === null) throw new Error('大小写改名匹配到多个新路径: ' + from);
    if (!to || from === to) continue;
    if (!requestedFiles.includes(from) || !requestedFiles.includes(to)) {
      throw new Error(`大小写改名须同时指定旧路径和新路径: ${from} -> ${to}`);
    }
    renames.push({ from, to });
  }
  return renames;
}

function parseStatusSnapshot(output, root, files, requestedFiles) {
  const records = String(output || '').split('\0').filter(Boolean);
  const headers = new Map();
  const statusByFile = new Map();
  for (const record of records) {
    if (record.startsWith('# ')) {
      const separator = record.indexOf(' ', 2);
      if (separator > 2) headers.set(record.slice(2, separator), record.slice(separator + 1));
      continue;
    }
    if (record.startsWith('u ')) throw new Error(`计划文件存在未合并状态: ${root}`);
    if (record.startsWith('2 ')) throw new Error(`计划文件存在重命名状态，请使用重命名后的明确路径重新 plan: ${root}`);
    if (record.startsWith('? ')) {
      statusByFile.set(record.slice(2).replace(/\\/g, '/'), { status: record, indexHash: '(untracked)' });
      continue;
    }
    const ordinary = /^1 ([^ ]{2}) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) (.*)$/.exec(record);
    if (ordinary) {
      statusByFile.set(ordinary[8].replace(/\\/g, '/'), { status: record, indexHash: ordinary[7] });
    }
  }
  const head = headers.get('branch.oid') || '';
  const branch = headers.get('branch.head') || '';
  const upstream = headers.get('branch.upstream') || '';
  if (!head || head === '(initial)') throw new Error(`仓库缺少可提交的 HEAD: ${root}`);
  if (!branch || branch === '(detached)') throw new Error(`仓库处于 detached HEAD，禁止自动提交: ${root}`);
  if (process.platform === 'win32') {
    // Git may see the old directory through its new spelling and report only
    // the untracked side. Resolve its tracked counterpart from the index.
    const additions = [...statusByFile].filter(([, item]) => item.status.startsWith('? '));
    if (additions.length) {
      const paths = additions.map(([file]) => ':(icase,literal)' + file);
      const indexed = runGit(root, ['ls-files', '--stage', '-z', '--', ...paths]).stdout;
      for (const entry of indexed.split('\0').filter(Boolean)) {
        const [metadata, file] = entry.split(/\t(.*)/s);
        if (statusByFile.has(file)) continue;
        const disk = path.join(root, file);
        if (!fs.existsSync(disk)) continue;
        const actual = relativeGitPath(root, fs.realpathSync.native(disk));
        if (file !== actual && file.toLowerCase() === actual.toLowerCase() && statusByFile.get(actual)?.status.startsWith('? ')) {
          statusByFile.set(file, { status: '1 .D ' + metadata, indexHash: metadata.split(' ')[1] });
        }
      }
    }
  }
  const renames = caseOnlyRenames(statusByFile, requestedFiles);
  const renamedFrom = new Set(renames.map(({ from }) => from));
  const plannedFiles = [...new Set([...files, ...renamedFrom])].sort();
  const states = plannedFiles.map((file) => {
    const item = statusByFile.get(file);
    if (!item) throw new Error(`计划文件没有 Git 变更: ${path.join(root, file)}`);
    const absolute = path.join(root, file);
    const worktreeHash = !renamedFrom.has(file) && fs.existsSync(absolute) && fs.statSync(absolute).isFile()
      ? hash(fs.readFileSync(absolute))
      : '(missing)';
    return { file, status: item.status, indexHash: item.indexHash, worktreeHash };
  });
  return { head, branch, upstream, states, renames, fingerprint: hash(JSON.stringify(states)) };
}

function repositoryInfo(root, files, requestedFiles = files, options = {}) {
  // On Windows Git must report the tracked spelling and the actual on-disk spelling separately.
  const windows = process.platform === 'win32';
  const config = windows ? ['-c', 'core.ignorecase=false'] : [];
  const pathspecs = windows ? files.map(file => ':(icase,literal)' + file) : files;
  const status = runGit(root, [...config, 'status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--no-renames', '--', ...pathspecs], options);
  const parsed = parseStatusSnapshot(status.stdout, root, files, requestedFiles);
  return {
    root,
    branch: parsed.branch,
    head: parsed.head,
    upstream: parsed.upstream,
    files: parsed.states.map(({ file }) => file),
    states: parsed.states,
    stateVersion: 2,
    fingerprint: parsed.fingerprint,
    ...(parsed.renames.length ? { caseOnlyRenames: parsed.renames } : {}),
  };
}

function validateModification(value) {
  const text = String(value || '').trim();
  if (/\r|\n/.test(text)) throw new Error('修改说明不能包含换行');
  if (text.length < 18) throw new Error(`修改说明过于简略: ${text || '(empty)'}`);
  if (/^(优化|修复|调整|修改|完善)(功能|问题|代码|逻辑|样式|页面)?[。.]?$/.test(text)) {
    throw new Error(`修改说明过于泛化: ${text}`);
  }
  const solution = /(使用|采用|通过|改为|替代|增加|新增|移除|拆分|限制|保持|聚焦|禁用|校验|同步|回填|兼容)/.test(text);
  const outcome = /(避免|确保|使|从而|提示|聚焦|显示|保存|返回|阻止|保留|支持|解决|关闭|生效)/.test(text);
  if (!solution || !outcome) throw new Error(`修改说明必须同时体现具体方案和行为结果: ${text}`);
  return text;
}

function modificationMap(values, repositories) {
  if (repositories.length === 1 && values.length === 1 && !values[0].includes('::')) {
    return new Map([[comparable(repositories[0].root), validateModification(values[0])]]);
  }
  const mapped = new Map();
  for (const value of values) {
    const separator = value.indexOf('::');
    if (separator <= 0) throw new Error('多仓库修改说明必须使用 <repo-root>::<说明>');
    mapped.set(comparable(value.slice(0, separator)), validateModification(value.slice(separator + 2)));
  }
  for (const repo of repositories) {
    if (!mapped.has(comparable(repo.root))) throw new Error(`仓库缺少独立修改说明: ${repo.root}`);
  }
  return mapped;
}

function buildMessage(args, modification) {
  const summary = String(args.subject || args.title).trim();
  const scope = args.noId ? '' : `(${args.demand})`;
  const subject = `${args.type}${scope}:${summary}`;
  const lines = [subject, `修改说明:${modification}`];
  if (args.kind === 'standard') lines.push(`需求描述:${args.demand} ${args.title.trim()}`);
  return `${lines.join('\n')}\n`;
}

function defaultPlanPath(projectRoot, demand) {
  const identity = hash(path.resolve(projectRoot)).slice(0, 16);
  const name = demand == null ? `no-id-${crypto.randomUUID()}` : demand;
  return path.join(os.tmpdir(), 'codex-iris-demand-commit', identity, `${name}.json`);
}

function writeJson(filePath, value) {
  if (value && value.schema === SCHEMA) {
    const unsigned = { ...value };
    delete unsigned.integrity;
    value.integrity = hash(JSON.stringify(unsigned));
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, filePath);
}

function planCommand(args) {
  const projectRoot = path.resolve(args.projectRoot || process.cwd());
  if (!KINDS.has(args.kind)) throw new Error('--kind 必须是 standard 或 project；TODO 必须先由用户补全');
  if (args.noId) {
    if (args.demand !== undefined) throw new Error('--no-id 与 --demand 不能同时使用');
    if (args.kind !== 'project') throw new Error('--no-id 仅支持 project 类型；standard 必须提供数字需求号');
  } else if (!/^\d+$/.test(args.demand || '')) throw new Error('--demand 必须是单个数字需求号；project 暂无需求号时须显式使用 --no-id');
  if (!TYPES.has(args.type)) throw new Error('--type 必须是 feat/fix/refactor/docs/chore');
  if (!String(args.title || '').trim()) throw new Error('--title 不能为空');
  if (/\r|\n/.test(args.title)) throw new Error('--title 不能包含换行');
  if (args.subject !== undefined && !String(args.subject).trim()) throw new Error('--subject 不能为空');
  if (/\r|\n/.test(args.subject || '')) throw new Error('--subject 不能包含换行');
  if (!args.files.length) throw new Error('至少需要一个 --file');

  const context = resolveWorkspaceContext(projectRoot);
  if (!['standard', 'workspace-overlay'].includes(context.mode)) throw new Error(`无效 workspace context: ${context.mode}`);
  const grouped = new Map();
  for (const supplied of args.files) {
    const absolute = resolveSourceFilePath(context, supplied);
    const repoRoot = findGitRoot(absolute);
    assertSourceRepo(context, absolute, repoRoot);
    const key = comparable(repoRoot);
    if (!grouped.has(key)) grouped.set(key, { root: repoRoot, files: [], requestedFiles: [] });
    const repo = grouped.get(key);
    const relative = relativeGitPath(repoRoot, absolute);
    if (!repo.files.includes(relative)) repo.files.push(relative);
    const parts = relative.split('/');
    if (process.platform === 'win32') {
      // Preserve the supplied spelling below a workspace or Junction alias.
      const input = path.resolve(context.workspaceRoot, supplied).split(path.sep);
      for (let i = parts.length - 1; i >= 0; i--) {
        const name = input.pop();
        if (!name || name.toLowerCase() !== parts[i].toLowerCase()) break;
        parts[i] = name;
      }
    }
    repo.requestedFiles.push(parts.join('/'));
  }
  const repositories = [...grouped.values()].sort((left, right) => left.root.localeCompare(right.root));
  const modifications = modificationMap(args.modifications, repositories);
  const planned = repositories.map((repo) => {
    const info = repositoryInfo(repo.root, repo.files, repo.requestedFiles);
    info.modification = modifications.get(comparable(repo.root));
    info.message = buildMessage(args, info.modification);
    info.execution = { status: 'planned', pull: 'pending', commit: '' };
    return info;
  });
  const output = path.resolve(args.output || defaultPlanPath(projectRoot, args.noId ? null : args.demand));
  if (!isWithin(output, os.tmpdir())) throw new Error('--output 必须位于系统临时目录');
  const plan = {
    schema: SCHEMA,
    createdAt: new Date().toISOString(),
    projectRoot,
    kind: args.kind,
    demand: args.noId ? null : args.demand,
    ...(args.noId ? { noId: true } : {}),
    subject: String(args.subject || args.title).trim(),
    title: args.title.trim(),
    type: args.type,
    repositories: planned,
    status: 'planned',
    planPath: output,
  };
  writeJson(output, plan);
  console.log(JSON.stringify(plan, null, 2));
}

function readPlan(planPath) {
  if (!planPath) throw new Error('--plan 不能为空');
  const plan = JSON.parse(fs.readFileSync(path.resolve(planPath), 'utf8').replace(/^\uFEFF/, ''));
  if (plan.schema !== SCHEMA) throw new Error(`不支持的计划 schema: ${plan.schema || '(missing)'}`);
  const unsigned = { ...plan };
  const integrity = unsigned.integrity;
  delete unsigned.integrity;
  if (!integrity || integrity !== hash(JSON.stringify(unsigned))) throw new Error('计划内容已被修改，请重新 plan');
  return plan;
}

function assertRepoUnchanged(repo) {
  if (repo.stateVersion !== 2) {
    const currentHead = gitText(repo.root, ['rev-parse', 'HEAD']);
    if (currentHead !== repo.head) throw new Error(`仓库 HEAD 已变化，请重新 plan: ${repo.root}`);
    const currentBranch = gitText(repo.root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowFailure: true });
    if (currentBranch !== repo.branch) throw new Error(`仓库分支已变化，请重新 plan: ${repo.root}`);
    const upstreamResult = runGit(repo.root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], { allowFailure: true });
    const currentUpstream = upstreamResult.status === 0 ? String(upstreamResult.stdout || '').trim() : '';
    if (currentUpstream !== repo.upstream) throw new Error(`仓库 upstream 已变化，请重新 plan: ${repo.root}`);
    const current = legacyFileState(repo.root, repo.files);
    if (legacyStateFingerprint(current) !== repo.fingerprint) throw new Error(`计划文件状态已变化，请重新 plan: ${repo.root}`);
    return { head: currentHead, branch: currentBranch, upstream: currentUpstream };
  }
  const current = repositoryInfo(repo.root, repo.files);
  assertSnapshotMatches(repo, current);
  return current;
}

function assertSnapshotMatches(repo, current) {
  if (current.head !== repo.head) throw new Error(`仓库 HEAD 已变化，请重新 plan: ${repo.root}`);
  if (current.branch !== repo.branch) throw new Error(`仓库分支已变化，请重新 plan: ${repo.root}`);
  if (current.upstream !== repo.upstream) throw new Error(`仓库 upstream 已变化，请重新 plan: ${repo.root}`);
  if (current.fingerprint !== repo.fingerprint) throw new Error(`计划文件状态已变化，请重新 plan: ${repo.root}`);
}

function assertPlanScope(plan) {
  const context = resolveWorkspaceContext(plan.projectRoot);
  for (const repo of plan.repositories) {
    assertAllowedRepo(context, repo.root);
    for (const file of repo.files) {
      const absolute = path.resolve(repo.root, file);
      const resolved = resolveSourceFilePath(context, absolute);
      assertSourceRepo(context, resolved, repo.root);
      if (comparable(resolved) !== comparable(absolute) || comparable(findGitRoot(resolved)) !== comparable(repo.root)) {
        throw new Error('计划路径归属已变化，请重新 plan: ' + file);
      }
    }
  }
}

function refreshCheckCommand(args) {
  const original = readPlan(args.plan);
  if (original.status !== 'refresh-required') throw new Error('refresh-check 需要来自本轮 pull 的 refresh-required 计划');
  assertPlanScope(original);
  const candidate = args.candidate ? readPlan(args.candidate) : null;
  if (candidate) assertPlanScope(candidate);
  const metadata = ['projectRoot', 'kind', 'demand', 'type', 'subject', 'title'];
  const planChanges = candidate ? metadata.filter(key => original[key] !== candidate[key]) : [];
  if (candidate && Boolean(original.noId) !== Boolean(candidate.noId)) planChanges.push('noId');
  if (candidate && (candidate.status !== 'planned' || candidate.repositories.length !== original.repositories.length)) {
    planChanges.push('candidateState');
  }
  const readOnly = { env: { GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1' } };
  const pathKey = file => process.platform === 'win32' ? file.toLowerCase() : file;
  const repositories = original.repositories.map(repo => {
    const head = gitText(repo.root, ['rev-parse', 'HEAD'], readOnly);
    const branch = gitText(repo.root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { ...readOnly, allowFailure: true });
    const upstream = gitText(repo.root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], { ...readOnly, allowFailure: true });
    const issues = [];
    if (branch !== repo.branch || upstream !== repo.upstream) issues.push('branch-or-upstream-changed');
    const sameHead = head === repo.head;
    if (repo.execution?.synchronizedHead !== head ||
        !(sameHead ? ['up-to-date', 'local-only'] : ['fast-forwarded']).includes(repo.execution?.pull)) {
      issues.push('head-differs-from-pull-result');
    }
    const ancestor = sameHead || runGit(repo.root, ['merge-base', '--is-ancestor', repo.head, head], { ...readOnly, allowFailure: true }).status === 0;
    if (!ancestor) issues.push('not-fast-forward');
    const commits = !sameHead && ancestor && !issues.length
      ? gitText(repo.root, ['rev-list', '--reverse', '--topo-order', repo.head + '..' + head], readOnly).split(/\r?\n/).map(sha => ({
          sha,
          paths: [...new Set(runGit(repo.root, ['diff-tree', '--root', '--no-commit-id', '--name-only', '--no-renames', '-m', '-r', '-z', sha], readOnly).stdout.split('\0').filter(Boolean))],
        }))
      : [];
    const incoming = new Set(commits.flatMap(commit => commit.paths).map(pathKey));
    const planOverlap = repo.files.filter(file => incoming.has(pathKey(file)));
    const dirty = runGit(repo.root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], readOnly).stdout.split('\0').filter(Boolean).map(record => record.slice(3));
    const localOverlap = dirty.filter(file => incoming.has(pathKey(file)));
    if (planOverlap.length) issues.push('upstream-touched-planned-files');
    if (localOverlap.length) issues.push('upstream-touched-dirty-files');

    if (repo.stateVersion === 2) {
      let current;
      try { current = repositoryInfo(repo.root, repo.files, repo.files, readOnly); }
      catch (error) {
        if (!/^(计划文件没有 Git 变更|计划文件存在未合并状态|计划文件存在重命名状态)/.test(error.message)) throw error;
      }
      if (!current || current.fingerprint !== repo.fingerprint) issues.push('planned-file-state-changed');
      if (current && (current.head !== head || current.branch !== branch || current.upstream !== upstream)) issues.push('checkout-changed-during-check');
    } else {
      issues.push('plan-snapshot-version-unsupported');
    }

    if (candidate) {
      const next = candidate.repositories.find(entry => comparable(entry.root) === comparable(repo.root));
      const fields = ['root', 'branch', 'upstream', 'files', 'states', 'fingerprint', 'stateVersion', 'message', 'modification', 'caseOnlyRenames'];
      const differences = next ? fields.filter(key => JSON.stringify(repo[key]) !== JSON.stringify(next[key])) : ['repository'];
      if (next && next.head !== head) differences.push('head');
      if (differences.length) issues.push('candidate-differs:' + differences.join(','));
    }
    return { root: repo.root, previousHead: repo.head, head, branch, upstream, commits, planOverlap, localOverlap, issues };
  });
  const status = planChanges.length || repositories.some(repo => repo.issues.length) ? 'blocked' : 'review-required';
  console.log(JSON.stringify({ status, planChanges, repositories }, null, 2));
  if (status === 'blocked') process.exitCode = 1;
}

function reviewCommand(args) {
  const plan = readPlan(args.plan);
  if (plan.kind !== 'standard' || !['planned','committed','verified'].includes(plan.status) || args.snapshot !== plan.integrity) {
    throw new Error('i18n-review-snapshot-mismatch');
  }
  if (!['passed', 'no-visible-impact'].includes(args.result) || !args.evidence?.trim()) {
    throw new Error('i18n-review-conclusion-required');
  }
  assertPlanScope(plan);
  if (plan.status === 'planned') {
    for (const repo of plan.repositories) {
      assertRepoUnchanged(repo);
      repo.reviewedBlobs = repo.files.map(file => {
        if (repo.caseOnlyRenames?.some(({ from }) => from === file) || !fs.existsSync(path.join(repo.root,file))) return null;
        return gitText(repo.root,['hash-object','--path='+file,'--',file]);
      });
      assertRepoUnchanged(repo);
    }
  }
  plan.i18nReview = {result: args.result, evidence: args.evidence.trim(), reviewedAt: new Date().toISOString()};
  if (plan.status === 'planned') writeJson(plan.planPath, plan);
  else verifyPlan(plan);
  console.log(JSON.stringify(plan, null, 2));
}

function assertCaseRenameIndex(repo, complete = false) {
  if (!repo.caseOnlyRenames?.length) return;
  const staged = runGit(repo.root, ['diff', '--cached', '--name-only', '--no-renames', '-z']).stdout.split('\0').filter(Boolean);
  const unrelated = staged.filter(file => !repo.files.includes(file));
  if (unrelated.length) throw new Error('大小写改名暂存区含计划外文件: ' + unrelated.join(', '));
  if (complete && staged.length !== repo.files.length) throw new Error('大小写改名暂存区与计划不一致: ' + repo.root);
}

// Materialize only the named files through Git's clean filters, exactly as
// commit --only will do. The disposable index never stages user changes.
function inspectMenuPolicy(repo, useCurrentIndex = false) {
  const files = repo.files.filter(file => /\.(?:cls|csp)$/i.test(file) || /(?:^|\/)[^/]+-(?:ws|mc)\/scripts\/.*\.[cm]?js$/i.test(file));
  if (!files.length) return;
  const temp = useCurrentIndex ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'demand-index-'));
  const options = temp ? {env:{GIT_INDEX_FILE:path.join(temp,'index')}} : {};
  try {
    if (temp) {
      runGit(repo.root,['read-tree',repo.head],options);
      const oldNames = (repo.caseOnlyRenames || []).map(pair => pair.from).filter(file => files.includes(file));
      const literal = file => ':(literal)' + file;
      if (oldNames.length) runGit(repo.root,['-c','core.ignorecase=false','rm','--cached','--',...oldNames.map(literal)],options);
      const rest = files.filter(file => !oldNames.includes(file));
      if (rest.length) runGit(repo.root,['-c','core.ignorecase=false','add','-A','--',...rest.map(literal)],options);
    }
    const changed = runGit(repo.root,['diff','--cached','--name-only','--no-renames','--diff-filter=AMT','-z',repo.head,'--',...files.map(file=>':(literal)'+file)],options).stdout;
    for (const file of changed.split('\0').filter(Boolean)) {
      const old = runGit(repo.root,['ls-tree','-z',repo.head,'--',':(literal)'+file]).stdout;
      const before = old ? runGit(repo.root,['show',repo.head+':'+file]).stdout : '';
      const after = runGit(repo.root,['show',':'+file],options).stdout;
      require('./his-menu-auth').inspect(before,after,file);
    }
  } finally {
    if (temp) fs.rmSync(temp,{recursive:true,force:true});
  }
}

function applyCommand(args) {
  if (!args.confirmCommit) throw new Error('缺少 --confirm-commit；没有用户明确授权时禁止提交');
  const plan = readPlan(args.plan);
  assertPlanScope(plan);
  const checked = new Map();
  for (const repo of plan.repositories) {
    checked.set(comparable(repo.root), assertRepoUnchanged(repo));
    assertCaseRenameIndex(repo);
    if (args.isolated) {
      const gitDir = fs.realpathSync.native(gitText(repo.root, ['rev-parse', '--absolute-git-dir']));
      const common = fs.realpathSync.native(path.resolve(repo.root, gitText(repo.root, ['rev-parse', '--git-common-dir'])));
      if (comparable(gitDir) === comparable(common)) throw new Error(`--isolated 只允许在隔离工作树生成候选提交: ${repo.root}`);
    } else if (plan.kind === 'standard' && !repo.upstream) throw new Error(`标版仓库缺少 upstream: ${repo.root}`);
  }

  if (plan.kind === 'standard' && (!['passed','no-visible-impact'].includes(plan.i18nReview?.result) || !plan.i18nReview.evidence?.trim())) {
    throw new Error('i18n-review-required: review the complete standard demand plan before apply');
  }
  let refreshed = false;
  for (const repo of plan.repositories) {
    if (args.isolated) {
      // The accepted candidate is based on a frozen remote SHA; publish-demand rechecks it before the push.
      repo.execution.pull = 'isolated';
      repo.execution.synchronizedHead = repo.head;
      continue;
    }
    if (!repo.upstream) {
      repo.execution.pull = 'local-only';
      repo.execution.synchronizedHead = repo.head;
      continue;
    }
    const before = checked.get(comparable(repo.root)).head;
    runGit(repo.root, ['pull', '--ff-only']);
    const after = repo.stateVersion === 2
      ? repositoryInfo(repo.root, repo.files)
      : { head: gitText(repo.root, ['rev-parse', 'HEAD']) };
    repo.execution.pull = before === after.head ? 'up-to-date' : 'fast-forwarded';
    repo.execution.synchronizedHead = after.head;
    if (before !== after.head) refreshed = true;
  }
  if (refreshed) {
    plan.status = 'refresh-required';
    writeJson(plan.planPath, plan);
    console.log(JSON.stringify(plan, null, 2));
    process.exitCode = 3;
    return;
  }

  for (const repo of plan.repositories) {
    // A later repository's pull may have taken time; read the live snapshot again.
    assertRepoUnchanged(repo);
  }
  assertPlanScope(plan);
  for (const repo of plan.repositories) inspectMenuPolicy(repo);
  plan.status = 'committing';
  writeJson(plan.planPath, plan);
  for (const repo of plan.repositories) {
    assertRepoUnchanged(repo);
    assertCaseRenameIndex(repo);
    const caseRename = repo.caseOnlyRenames?.length;
    const pathspecs = caseRename
      ? repo.states.filter(({ file, status }) => !repo.caseOnlyRenames.some(({ from }) => from === file) && !status.startsWith('1 D. ')).map(({ file }) => ':(literal)' + file)
      : repo.files;
    const config = caseRename ? ['-c', 'core.ignorecase=false'] : [];
    if (caseRename) {
      const oldPaths = repo.caseOnlyRenames.map(({ from }) => ':(literal)' + from);
      runGit(repo.root, [...config, 'rm', '--cached', '--ignore-unmatch', '--', ...oldPaths]);
    }
    runGit(repo.root, [...config, 'add', '--all', '--', ...pathspecs]);
    const messageFile = path.join(path.dirname(plan.planPath), `${hash(repo.root).slice(0, 12)}.message.txt`);
    fs.writeFileSync(messageFile, repo.message, 'utf8');
    // --only would reread the old spelling from the case-insensitive worktree.
    assertCaseRenameIndex(repo, true);
    inspectMenuPolicy(repo, true);
    const commitArgs = caseRename ? [...config, 'commit', '-F', messageFile] : ['commit', '--only', '-F', messageFile, '--', ...repo.files];
    // Reuse the global hook's opt-in gate; all other hook checks still run.
    if (['up-to-date', 'isolated'].includes(repo.execution.pull)) commitArgs.unshift('-c', 'hooks.requireUpToDate=false');
    runGit(repo.root, commitArgs);
    repo.execution.commit = gitText(repo.root, ['rev-parse', 'HEAD']);
    repo.execution.status = 'committed';
    writeJson(plan.planPath, plan);
  }
  plan.status = 'committed';
  writeJson(plan.planPath, plan);
  if (args.verify) verifyPlan(plan);
  console.log(JSON.stringify(plan, null, 2));
}

function verifyPlan(plan) {
  if (!['committed', 'verified'].includes(plan.status)) throw new Error(`计划尚未全部提交: ${plan.status}`);
  for (const repo of plan.repositories) {
    const commit = repo.execution && repo.execution.commit;
    if (!commit) throw new Error(`仓库缺少提交记录: ${repo.root}`);
    const actualMessage = `${gitText(repo.root, ['show', '-s', '--format=%B', commit])}\n`;
    if (actualMessage !== repo.message) throw new Error(`提交信息不一致: ${repo.root}`);
    // Preserve literal paths and count both sides of renames, as the plan does.
    const changed = String(runGit(repo.root, ['diff-tree', '--root', '--no-commit-id', '--name-only', '--no-renames', '-r', '-z', commit]).stdout).split('\0').filter(Boolean);
    const missing = repo.files.filter((file) => !changed.includes(file));
    if (missing.length) throw new Error(`提交缺少计划文件: ${repo.root}: ${missing.join(', ')}`);
    const unexpected = changed.filter((file) => !repo.files.includes(file));
    if (unexpected.length) throw new Error(`提交包含计划外文件: ${repo.root}: ${unexpected.join(', ')}`);
    if (plan.kind === 'standard' && repo.reviewedBlobs) {
      if (gitText(repo.root,['rev-parse',commit+'^']) !== repo.head) throw new Error('i18n-review-parent-changed');
      for (const [index,file] of repo.files.entries()) {
        const blob = runGit(repo.root,['rev-parse','--verify',commit+':'+file],{allowFailure:true});
        if ((blob.status === 0 ? blob.stdout.trim() : null) !== repo.reviewedBlobs[index]) throw new Error('i18n-review-content-changed: '+file);
      }
    }
    repo.execution.status = 'verified';
    repo.execution.remainingStatus = gitText(repo.root, ['status', '--short']);
  }
  if (plan.kind === 'standard') {
    if (!plan.i18nReview?.evidence?.trim() || !['passed','no-visible-impact'].includes(plan.i18nReview.result)) throw new Error('i18n-review-required');
    plan.i18nReview.commits = plan.repositories.map(repo => ({root:repo.root, commit:repo.execution.commit}));
  }
  plan.status = 'verified';
  writeJson(plan.planPath, plan);
}

function verifyCommand(args) {
  const plan = readPlan(args.plan);
  verifyPlan(plan);
  console.log(JSON.stringify(plan, null, 2));
}

function pushPlan(args) {
  const { demand, remote, ref, commit, base, source = commit, quote, kind } = args;
  if (!args.repo || !/^\d+$/.test(demand || '') || !/^[a-z0-9][a-z0-9._/-]*$/i.test(remote || '') ||
      !/^refs\/heads\/[^\s]+$/.test(ref || '') || ![commit, base, source].every(sha => /^[a-f0-9]{40}$/.test(sha || '')) ||
      !KINDS.has(kind) || !quote?.trim() || !args.files.length) {
    throw new Error('push-plan 需要仓库、需求号、类型、remote、完整目标 ref、远端基线 SHA、业务 SHA、用户授权原话和精确文件清单');
  }
  const repo = fs.realpathSync.native(path.resolve(args.repo));
  const readOnly = { env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0' } };
  const read = (...parameters) => gitText(repo, parameters, readOnly);
  const contains = (ancestor, tip) => {
    const result = runGit(repo, ['merge-base', '--is-ancestor', ancestor, tip], { ...readOnly, allowFailure: true });
    if (result.status > 1) throw new Error('无法核对发布提交的祖先关系');
    return result.status === 0;
  };
  if (comparable(fs.realpathSync.native(read('rev-parse', '--show-toplevel'))) !== comparable(repo)) throw new Error('push-plan 需要 Git 仓库根目录');
  read('check-ref-format', ref);
  if (read('remote', 'get-url', '--push', '--all', remote).split(/\r?\n/).length !== 1) throw new Error('remote 配置了多个推送目标');
  for (const sha of new Set([base, commit, source])) {
    if (read('rev-parse', '--verify', `${sha}^{commit}`) !== sha) throw new Error('推送范围必须使用实际提交 SHA');
  }
  if (kind === 'standard') verifyStandardCommitMessage(repo, commit, demand);
  else if (!new RegExp(`^[a-z]+\\(${demand}\\):`).test(read('show', '-s', '--format=%s', commit))) {
    throw new Error('推送提交的需求号与已验收需求不一致');
  }
  const result = { demand, repo, remote, ref, base, commit, source };
  if (contains(commit, base)) return { ...result, status: 'already-published' };
  if (!contains(base, source) || !contains(commit, source)) return { ...result, status: 'requires-isolation' };
  const range = `${base}..${source}`;
  const outgoing = read('rev-list', '--reverse', '--topo-order', range).split(/\r?\n/);
  const expected = source === commit ? [commit] : [commit, source];
  if (outgoing.length !== expected.length || outgoing.some((sha, index) => sha !== expected[index]) ||
      (source !== commit && read('show', '-s', '--format=%P', source) !== `${base} ${commit}`)) {
    return { ...result, status: 'requires-isolation', outgoing };
  }
  const changed = runGit(repo, ['diff', '--no-ext-diff', '--name-only', '--no-renames', '-z', base, source], readOnly).stdout.split('\0').filter(Boolean).sort();
  if (JSON.stringify(changed) !== JSON.stringify([...new Set(args.files)].sort())) throw new Error('推送差异文件与已验收范围不一致');
  return { ...result, status: 'ready', outgoing, files: changed, gitArgs: ['-C', repo, 'push', '--no-follow-tags', '--recurse-submodules=no', remote, `${source}:${ref}`],
    justification: `用户原话为「${quote}」。该调用授权本需求交付及目标分支推送。需求 ${demand} 将 ${repo} 的 ${outgoing.join('、')} 从已核对的远端基线 ${base} 快进推送到 ${remote} ${ref}，涉及 ${changed.length} 个已验收文件。` };
}

function main() {
  const [, , command, action, ...options] = process.argv;
  if (command === 'hook') {
    const args = parseArgs(['node', 'commit-demand.js', command, ...options]);
    if (!['enable', 'status', 'disable'].includes(action) || !args.repo || options.length !== 2) {
      throw new Error('用法: commit-demand.js hook <enable|status|disable> --repo <Git 仓库根目录>');
    }
    console.log(JSON.stringify(configureHook(path.resolve(args.repo), action), null, 2));
    return;
  }
  const args = parseArgs(process.argv);
  if (args.command === 'plan') planCommand(args);
  else if (args.command === 'review') reviewCommand(args);
  else if (args.command === 'refresh-check') refreshCheckCommand(args);
  else if (args.command === 'apply') applyCommand(args);
  else if (args.command === 'verify') verifyCommand(args);
  else if (args.command === 'push-plan') console.log(JSON.stringify(pushPlan(args), null, 2));
  else if (args.command === 'verify-message') {
    if (!args.repo || !args.commit || !args.demand) throw new Error('用法: commit-demand.js verify-message --repo <仓库> --commit <完整 SHA> --demand <需求号>');
    verifyStandardCommitMessage(path.resolve(args.repo), args.commit, args.demand);
    console.log(JSON.stringify({ status: 'verified', commit: args.commit, demand: args.demand }));
  } else throw new Error('用法: commit-demand.js <plan|review|refresh-check|apply|verify|verify-message|push-plan|hook> ...');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[停止] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { main, buildMessage, validateModification, planCommand, applyCommand, verifyCommand, pushPlan };
