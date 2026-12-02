'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30000, maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1' },
  });
}

function pathIdentity(value) {
  const absolute = path.resolve(value);
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}

function gitRoot(repo) {
  const root = fs.realpathSync.native(repo);
  if (!fs.statSync(root).isDirectory()) throw new Error('Acceptance evidence needs an actual Git worktree root');
  const topLevel = fs.realpathSync.native(git(root, 'rev-parse', '--show-toplevel').trim());
  if (pathIdentity(root) !== pathIdentity(topLevel)) throw new Error('Acceptance evidence needs an actual Git worktree root');
  return root;
}

function commonDirectory(repo) {
  return pathIdentity(fs.realpathSync.native(path.resolve(repo, git(repo, 'rev-parse', '--git-common-dir').trim())));
}

function snapshotHash(repositories, readBlobs) {
  const snapshot = [...repositories].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0).map(repo => {
    const blobs = readBlobs(repo);
    return [repo.key, [...repo.files].sort().map(file => [file, blobs.get(file) || null])];
  });
  return crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

function workingFiles(source, files) {
  if (files.some(file => file.includes('\\') || file.split('/').some(part => !part || part === '.' || part === '..'))) {
    throw new Error('Acceptance evidence needs literal Git-relative paths');
  }
  const attributes = git(source, 'check-attr', '-z', 'filter', '--', ...files).split('\0');
  for (let i = 0; i + 2 < attributes.length; i += 3) {
    const [file, , filter] = attributes.slice(i, i + 3);
    if (!['unspecified', 'unset'].includes(filter)) {
      throw new Error('Acceptance evidence does not run external Git filters: ' + file);
    }
  }
  const blobs = new Map();
  for (const file of files) {
    // Refuse symlinks and junctions inside a source checkout, including
    // an ancestor of a deleted file. Accept the verified root itself.
    let cursor = source;
    let missing = false;
    for (const part of file.split('/')) {
      cursor = path.join(cursor, part);
      const stat = fs.lstatSync(cursor, { throwIfNoEntry: false });
      if (!stat) { missing = true; break; }
      if (stat.isSymbolicLink() || pathIdentity(fs.realpathSync.native(cursor)) !== pathIdentity(cursor)) {
        throw new Error('Acceptance evidence cannot read through a source path link: ' + file);
      }
    }
    if (missing) continue;
    if (!fs.lstatSync(cursor).isFile()) throw new Error('Acceptance evidence requires a regular source file: ' + file);
    blobs.set(file, git(source, 'hash-object', '--path=' + file, '--', file).trim());
  }
  return blobs;
}

function sourceSnapshot(repositories, worktrees) {
  return snapshotHash(repositories, repo => {
    const scoped = gitRoot(repo.root);
    const source = Object.hasOwn(worktrees, repo.key) ? gitRoot(worktrees[repo.key]) : scoped;
    if (pathIdentity(scoped) !== pathIdentity(source) && commonDirectory(scoped) !== commonDirectory(source)) {
      throw new Error('Acceptance evidence worktree belongs to another repository: ' + repo.key);
    }
    return workingFiles(source, repo.files);
  });
}

function committedSnapshot(repositories, records) {
  return snapshotHash(repositories, repo => {
    const record = records.find(entry => entry.key === repo.key);
    const entries = git(record.repo, 'ls-tree', '--full-tree', '-r', '-z', record.hash, '--',
      ...repo.files.map(file => ':(literal)' + file)).split('\0').filter(Boolean);
    const blobs = new Map();
    for (const entry of entries) {
      const tab = entry.indexOf('\t');
      const [mode, type, oid] = entry.slice(0, tab).split(' ');
      const file = entry.slice(tab + 1);
      if (type !== 'blob' || !mode.startsWith('100')) throw new Error('Acceptance evidence requires a regular delivered file: ' + file);
      blobs.set(file, oid);
    }
    return blobs;
  });
}

module.exports = { sourceSnapshot, committedSnapshot };
