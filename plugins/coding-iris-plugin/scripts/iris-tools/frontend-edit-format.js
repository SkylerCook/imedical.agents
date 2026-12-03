'use strict';

const fs = require('node:fs');
const path = require('node:path');
const encoding = require('./frontend-encoding');
const {resolveSourceFilePath} = require('../../../../scripts/lib/workspace-context');

const schema = 'frontend-edit-baseline/v1';
const terminatorNames = {'\n': 'lf', '\r\n': 'crlf', '\r': 'cr'};
const styles = Object.values(terminatorNames);

function fail(code, details = {}) {
    throw Object.assign(new Error(code), {code, details});
}

function pathKey(filename) {
    return process.platform === 'win32' ? filename.toLowerCase() : filename;
}

function isGitMetadata(filename) {
    return filename.split(path.sep).some(component => component.toLowerCase() === '.git');
}

function describe(text, sourceEncoding) {
    const utf8Bom = sourceEncoding === 'utf8' && text.startsWith('\uFEFF');
    const body = utf8Bom ? text.slice(1) : text;
    const terminators = body.match(/\r\n|[\r\n]/g) || [];
    const lineEndings = {lf: 0, crlf: 0, cr: 0};
    for (const terminator of terminators) lineEndings[terminatorNames[terminator]]++;

    let finalNewlines = 0;
    for (let end = body.length; body[end - 1] === '\n' || body[end - 1] === '\r'; finalNewlines++) {
        end -= body[end - 1] === '\n' && body[end - 2] === '\r' ? 2 : 1;
    }
    return {
        format: {utf8Bom, lineEndings, finalNewlines, empty: body.length === 0},
        normalizedSha256: encoding.digest(body.replace(/\r\n|\r/g, '\n')),
        terminatorsSha256: encoding.digest(terminators.join(',')),
    };
}

function capture(context, file) {
    const filename = resolveSourceFilePath(context, file);
    const stat = fs.lstatSync(filename, {throwIfNoEntry: false});
    if (isGitMetadata(filename) || (stat && !stat.isFile())) fail('frontend-edit-source-invalid', {file});
    const policy = encoding.resolve(context, path.resolve(context.workspaceRoot, file));
    const sample = stat ? describe(encoding.decode(fs.readFileSync(filename), policy.sourceEncoding, file), policy.sourceEncoding) : null;
    return {file, filename, policy, sample};
}

function readBaseline(filename) {
    let baseline;
    try {
        baseline = JSON.parse(fs.readFileSync(filename, 'utf8'));
    } catch {
        fail('frontend-edit-baseline-invalid', {path: filename});
    }
    const validCount = value => Number.isSafeInteger(value) && value >= 0;
    const validDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
    const validSample = sample => sample === null || (
        typeof sample?.format?.utf8Bom === 'boolean' && typeof sample.format.empty === 'boolean' &&
        validCount(sample.format.finalNewlines) && styles.every(style => validCount(sample.format.lineEndings?.[style])) &&
        validDigest(sample.normalizedSha256) && validDigest(sample.terminatorsSha256)
    );
    if (baseline?.schema !== schema || typeof baseline.workspaceRoot !== 'string' || !Array.isArray(baseline.files) ||
        !baseline.files.every(entry => typeof entry?.path === 'string' && path.isAbsolute(entry.path) &&
            typeof entry.sourceEncoding === 'string' && validSample(entry.sample))) {
        fail('frontend-edit-baseline-invalid', {path: filename});
    }
    return baseline;
}

function compare(original, current) {
    const issues = [];
    const warnings = [];
    if (original && !current) warnings.push('file-missing');
    if (!original || !current) return {issues, warnings};

    const before = original.format;
    const after = current.format;
    const previousStyles = styles.filter(style => before.lineEndings[style]);
    const introducedStyle = previousStyles.length > 0 && styles.some(style => after.lineEndings[style] && !before.lineEndings[style]);
    const onlyTerminatorsChanged = original.normalizedSha256 === current.normalizedSha256 &&
        original.terminatorsSha256 !== current.terminatorsSha256;
    if (introducedStyle || onlyTerminatorsChanged) issues.push('line-endings');
    else if (previousStyles.length > 1 && previousStyles.some(style => !after.lineEndings[style])) warnings.push('line-endings');
    if (before.utf8Bom !== after.utf8Bom) issues.push('utf8-bom');
    if (!before.empty && !after.empty && before.finalNewlines !== after.finalNewlines) issues.push('final-newlines');
    return {issues, warnings};
}

function check(context, options) {
    const workspaceRoot = fs.realpathSync.native(context.workspaceRoot);
    const entries = options.files.map(file => capture(context, file));
    const sourcePaths = new Set(entries.map(entry => pathKey(entry.filename)));
    if (sourcePaths.size !== entries.length) fail('frontend-edit-baseline-path-duplicate');

    const filename = path.resolve(options.editBaselineOut || options.editBaselineIn);
    const physicalPath = path.join(fs.realpathSync.native(path.dirname(filename)), path.basename(filename));
    if (sourcePaths.has(pathKey(physicalPath)) || isGitMetadata(physicalPath) || isGitMetadata(filename)) {
        fail('frontend-edit-baseline-path-overlap', {path: filename});
    }
    const results = entries.map(({file, policy, sample}) => ({file, status: 'ready-to-edit', ...policy, editFormat: sample?.format ?? null}));
    if (options.editBaselineOut) {
        const files = entries.map(({filename, policy, sample}) => ({path: filename, sourceEncoding: policy.sourceEncoding, sample}));
        fs.writeFileSync(physicalPath, JSON.stringify({schema, workspaceRoot, files}) + '\n', {flag: 'wx', mode: 0o600});
        return results;
    }

    const baseline = readBaseline(physicalPath);
    const originalFiles = new Map(baseline.files.map(entry => [pathKey(entry.path), entry]));
    if (pathKey(baseline.workspaceRoot) !== pathKey(workspaceRoot) || baseline.files.length !== originalFiles.size ||
        originalFiles.size !== sourcePaths.size || entries.some(entry => !originalFiles.has(pathKey(entry.filename)))) {
        fail('frontend-edit-baseline-mismatch');
    }

    const changes = [];
    for (const [index, {file, filename, policy, sample}] of entries.entries()) {
        const original = originalFiles.get(pathKey(filename));
        if (original.sourceEncoding !== policy.sourceEncoding) fail('frontend-edit-baseline-mismatch', {file});
        const {issues, warnings} = compare(original.sample, sample);
        if (warnings.length) results[index].editFormatWarnings = warnings;
        if (issues.length) changes.push({file, issues, original: original.sample.format, current: sample.format});
    }
    if (changes.length) fail('frontend-edit-format-changed', {files: changes});
    return results;
}

module.exports = {check};
