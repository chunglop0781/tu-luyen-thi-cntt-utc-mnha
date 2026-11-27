'use strict';
/**
 * GitHub App → TOKEN TẠM cho trình duyệt tự up ảnh (đã mã hoá) lên GitHub, không đi qua Vercel.
 *  • Token là "installation token": hết hạn sau 1 giờ, chỉ gắn với ĐÚNG 1 repo, chỉ quyền Contents.
 *    PAT thật (GITHUB_TOKEN) và private key của App không bao giờ rời backend.
 *  • Cấu hình (.env / Vercel):
 *      GITHUB_APP_ID               số App ID
 *      GITHUB_APP_PRIVATE_KEY      base64 của file .pem (khuyên dùng), hoặc nội dung .pem viết 1 dòng với \n
 *      GITHUB_APP_INSTALLATION_ID  (tuỳ chọn) để trống thì tự dò theo repo: GET /repos/{owner}/{repo}/installation
 *  • Cài App lên tài khoản và chọn "All repositories" để repo ảnh sinh thêm (…-image-1, -2…) cũng được cấp token.
 */
const crypto = require('crypto');
const { HttpError } = require('./http');
const { sleep } = require('./util');

const b64u = (b) => Buffer.from(b).toString('base64url');
const CACHE_MS = 20 * 60 * 1000;   // token sống 60 phút; dùng lại tối đa 20 phút → người nhận luôn còn ≥ 40 phút

/** Nhận PEM nguyên văn, PEM viết 1 dòng với \n, hoặc base64 của file .pem. Trả null nếu không đọc được. */
function parsePrivateKey(input) {
  let k = String(input || '').trim();
  if (!k) return null;
  if (!/-----BEGIN/.test(k)) { try { k = Buffer.from(k, 'base64').toString('utf8'); } catch { return null; } }
  k = k.replace(/\\n/g, '\n').trim() + '\n';
  if (!/-----BEGIN/.test(k)) return null;
  try { return crypto.createPrivateKey(k).asymmetricKeyType === 'rsa' ? k : null; } catch { return null; }
}

function createGithubApp({ cfg, fetchImpl, apiBase = 'https://api.github.com' }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const key = parsePrivateKey(cfg.appPrivateKey);
  const enabled = !!(cfg.directUpload && cfg.appId && /^\d{1,20}$/.test(cfg.appId) && key);
  const instCache = new Map();    // owner/repo → installation id
  const tokCache = new Map();     // owner/repo → { token, expiresAt, at }

  const jwt = (now = Math.floor(Date.now() / 1000)) => {
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const body = b64u(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: cfg.appId }));
    return `${head}.${body}.${b64u(crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(key))}`;
  };

  async function call(method, path, body) {
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 10000);
    let res;
    try {
      res = await doFetch(apiBase + path, {
        method, signal: ac.signal,
        headers: { Authorization: `Bearer ${jwt()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'tu-luyen-thi-cntt-utc-mnha', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { throw new HttpError(503, `Không gọi được GitHub để cấp token tạm: ${e.message}`, 'GH_TOKEN'); } finally { clearTimeout(timer); }
    const text = await res.text().catch(() => ''); let j = null; try { j = JSON.parse(text); } catch { /* không phải JSON */ }
    if (!res.ok) throw Object.assign(new HttpError(503, `GitHub App: HTTP ${res.status}${j && j.message ? ' — ' + j.message : ''}`, 'GH_TOKEN'), { ghStatus: res.status });
    return j || {};
  }

  async function installationId(owner, repo) {
    if (cfg.appInstallationId) return cfg.appInstallationId;
    const k = `${owner}/${repo}`;
    if (instCache.has(k)) return instCache.get(k);
    let j;
    try { j = await call('GET', `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/installation`); }
    catch (e) {
      if (e.ghStatus === 404) throw new HttpError(503, `GitHub App chưa được cài lên repo ${k} (Install App → All repositories).`, 'GH_TOKEN');
      throw e;
    }
    if (!j.id) throw new HttpError(503, `GitHub App chưa được cài lên repo ${k}.`, 'GH_TOKEN');
    instCache.set(k, String(j.id));
    return String(j.id);
  }

  /** { token, expiresAt } — quyền tối thiểu Contents:write, đúng 1 repo. */
  async function mintForRepo(owner, repo) {
    if (!enabled) throw new HttpError(503, 'Chưa cấu hình GitHub App (GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY).', 'DIRECT_OFF');
    const k = `${owner}/${repo}`;
    const hit = tokCache.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return { token: hit.token, expiresAt: hit.expiresAt };
    const id = await installationId(owner, repo);
    let j;
    for (let attempt = 0; ; attempt++) {
      try { j = await call('POST', `/app/installations/${encodeURIComponent(id)}/access_tokens`, { repositories: [repo], permissions: { contents: 'write' } }); break; }
      catch (e) {
        // repo vừa được tạo: GitHub có thể chưa kịp đưa vào installation → thử lại vài lần
        if (e.ghStatus === 422 && attempt < 3) { await sleep(700 * (attempt + 1)); continue; }
        throw e;
      }
    }
    if (!j.token) throw new HttpError(503, 'GitHub không trả token tạm.', 'GH_TOKEN');
    const out = { token: j.token, expiresAt: j.expires_at || null };
    tokCache.set(k, { ...out, at: Date.now() });
    return out;
  }

  return { isConfigured: () => enabled, mintForRepo, _reset: () => { instCache.clear(); tokCache.clear(); } };
}

module.exports = { createGithubApp, parsePrivateKey };
