'use strict';
// 腾讯文档只读客户端：凭据只从 IDE mcp.json 的 tencent-docs.env 读取，不复制、不落盘、不回显。
// 只用于拉取「微服务端口」页签，生成 URL 前缀归属快照。

const fs = require('node:fs');

const DEFAULT_BASE_URL = 'https://docs.qq.com';
const REQUEST_TIMEOUT_MS = 20000;

function readServerEnv(mcpFile, serverKey) {
  if (!mcpFile || !fs.existsSync(mcpFile)) {
    throw new Error(`mcp.json 不存在: ${mcpFile || '(空)'}`);
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));
  } catch (err) {
    throw new Error(`mcp.json 解析失败: ${err.message}`);
  }
  const server = ((raw || {}).mcpServers || {})[serverKey];
  if (!server) throw new Error(`mcp.json 中未注册 ${serverKey}`);
  return { ...(server.env || {}) };
}

function toApiError(status, body) {
  const code = body && (body.code !== undefined ? body.code : body.ret);
  const message = (body && (body.message || body.msg)) || `HTTP ${status}`;
  return new Error(`腾讯文档接口错误${code !== undefined ? `（${code}）` : ''}：${message}`);
}

function segment(value, name) {
  const text = String(value || '').trim();
  if (!text) throw new Error(`${name} 不能为空`);
  if (!/^[A-Za-z0-9$_.-]+$/.test(text)) throw new Error(`${name} 含非法字符`);
  return text;
}

function createClient(env) {
  const baseUrl = String(env.TD_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const clientId = String(env.TD_CLIENT_ID || '').trim();
  let openId = String(env.TD_OPEN_ID || '').trim();
  let accessToken = String(env.TD_ACCESS_TOKEN || '').trim();
  const clientSecret = String(env.TD_CLIENT_SECRET || '').trim();
  const refreshToken = String(env.TD_REFRESH_TOKEN || '').trim();

  function assertCredentials() {
    const missing = [];
    if (!clientId) missing.push('TD_CLIENT_ID');
    if (!openId) missing.push('TD_OPEN_ID');
    if (!accessToken) missing.push('TD_ACCESS_TOKEN');
    if (missing.length > 0) {
      throw new Error(`缺少腾讯文档凭据：${missing.join('、')}（在 mcp.json 的 tencent-docs.env 中配置）`);
    }
  }

  async function refresh() {
    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error('Access-Token 已失效，且未配置 TD_CLIENT_SECRET / TD_REFRESH_TOKEN 续期');
    }
    const url = new URL(`${baseUrl}/oauth/v2/token`);
    url.search = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }).toString();
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new Error('刷新腾讯文档 Access-Token 失败');
    accessToken = String(body.access_token);
    if (body.user_id) openId = String(body.user_id);
  }

  async function request(path, query) {
    assertCredentials();
    const url = new URL(`${baseUrl}${path}`);
    for (const [k, v] of Object.entries(query || {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const doFetch = () => fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        'Access-Token': accessToken,
        'Client-Id': clientId,
        'Open-Id': openId,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let res = await doFetch();
    let body = await res.json().catch(() => ({}));
    const authFailed = res.status === 401 || Number(body.code) === 37019 || Number(body.ret) === 37019;
    if (authFailed) {
      await refresh();
      res = await doFetch();
      body = await res.json().catch(() => ({}));
    }
    const bizFailed = body && ((body.ret !== undefined && Number(body.ret) !== 0)
      || (body.code !== undefined && Number(body.code) !== 0));
    if (!res.ok || bizFailed) throw toApiError(res.status, body);
    return body;
  }

  async function resolveFileId(encodedId) {
    const value = String(encodedId || '').trim();
    if (!/^D[A-Za-z0-9_-]+$/.test(value)) throw new Error('encodedId 格式非法：应以 D 开头');
    const body = await request('/openapi/drive/v2/util/converter', { type: 2, value });
    const fileId = body && body.data && body.data.fileID;
    if (!fileId) throw new Error('URL 转换 fileId 失败：响应缺少 data.fileID');
    return String(fileId);
  }

  function getSheetInfo(fileId) {
    return request(`/openapi/spreadsheet/v3/files/${segment(fileId, 'fileId')}`, { concise: 0 });
  }

  function readRange(fileId, sheetId, range) {
    const normalized = String(range || '').trim().toUpperCase();
    if (!/^[A-Z]+[1-9][0-9]*(?::[A-Z]+[1-9][0-9]*)?$/.test(normalized)) {
      throw new Error(`range 格式非法：${normalized || '(空)'}`);
    }
    return request(`/openapi/spreadsheet/v3/files/${segment(fileId, 'fileId')}/${segment(sheetId, 'sheetId')}/${normalized}`);
  }

  return { resolveFileId, getSheetInfo, readRange };
}

module.exports = { readServerEnv, createClient };