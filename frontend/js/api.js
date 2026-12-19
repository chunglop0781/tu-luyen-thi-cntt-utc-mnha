// Client gọi backend Vercel từ GitHub Pages — bền vững: Bearer token (không cookie), tự refresh, retry, timeout, báo trạng thái kết nối.
const CFG = window.APP_CONFIG || {};
export const API = String(CFG.API_BASE || '').replace(/\/+$/, '');
const KEY = 'utc.auth.v2';

export class ApiError extends Error {
  constructor(status, message, code, extra = {}) { super(message); this.status = status; this.code = code; Object.assign(this, extra); }
}

// ── lưu token (localStorage; rơi về RAM nếu bị chặn) ──
let mem = null;
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return mem; } }
function save(v) { mem = v; try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* bỏ qua */ } }
export const session = {
  get() { return load() || mem; },
  set(t) { save({ accessToken: t.accessToken, refreshToken: t.refreshToken, user: t.user, exp: Date.now() + (t.expiresIn || 3600) * 1000 }); emit('auth'); },
  clear() { save(null); emit('auth'); },
};

// ── sự kiện nhỏ (trạng thái kết nối / đăng nhập) ──
const subs = {};
export const on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
const emit = (ev, d) => (subs[ev] || []).forEach((f) => f(d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let refreshing = null;

/** Làm mới access token — chỉ 1 lần tại 1 thời điểm (single-flight). Lỗi mạng KHÔNG đăng xuất. */
function refresh() {
  if (refreshing) return refreshing;
  const s = session.get();
  if (!s || !s.refreshToken) return Promise.reject(new ApiError(401, 'Chưa đăng nhập', 'UNAUTHORIZED'));
  refreshing = fetchJson('POST', '/api/auth/refresh', { refreshToken: s.refreshToken }, {}, 25000)
    .then((j) => { session.set({ ...j, refreshToken: j.refreshToken || s.refreshToken }); return j.accessToken; })
    .catch((e) => { if (e.status === 401) session.clear(); throw e; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function fetchOnce(method, path, body, headers, timeout, raw) {
  const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await fetch(API + path, {
      method, mode: 'cors', credentials: 'omit', signal: ac.signal, cache: 'no-store',
      headers: { ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    return res;
  } finally { clearTimeout(timer); }
}

/** fetch + retry lỗi mạng/502/503/504/429 (chỉ khi `retry`). */
async function fetchJson(method, path, body, headers = {}, timeout = 30000, { retry = method !== 'POST', raw = false, binary = false } = {}) {
  let last;
  for (let i = 0; i < (retry ? 4 : 1); i++) {
    try {
      const res = await fetchOnce(method, path, body, headers, timeout, raw);
      if (binary && res.ok) { emit('online'); return res; }
      const text = await res.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* không phải JSON */ }
      if (res.ok) { emit('online'); return j || {}; }
      const err = new ApiError(res.status, (j && j.error) || `Lỗi máy chủ (${res.status})`, j && j.code, { retryAfter: Number(res.headers.get('retry-after') || 0) });
      if ([429, 502, 503, 504].includes(res.status) && i < 3 && retry) { last = err; await sleep(err.retryAfter ? Math.min(err.retryAfter, 6) * 1000 : 600 * 2 ** i); continue; }
      throw err;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      last = new ApiError(0, `Không kết nối được máy chủ${API ? '' : ' (chưa đặt API_BASE trong config.js)'}. Kiểm tra mạng, địa chỉ backend và FRONTEND_ORIGINS (CORS).`, 'NETWORK');
      emit('offline', last);
      if (i < 3 && retry) { await sleep(600 * 2 ** i); continue; }
      throw last;
    }
  }
  throw last;
}

/** Gọi API có xác thực. opts: { body, retry (mặc định: mọi method trừ POST), timeout, raw, headers, auth:false } */
export async function api(method, path, opts = {}) {
  const { body, auth = true, timeout, raw, headers = {}, binary } = opts;
  const retry = opts.retry !== undefined ? opts.retry : method !== 'POST';
  const go = async (token) => fetchJson(method, path, body, token ? { ...headers, Authorization: `Bearer ${token}` } : headers, timeout || 30000, { retry, raw, binary });
  if (!auth) return go(null);
  let s = session.get();
  if (!s) throw new ApiError(401, 'Cần đăng nhập', 'UNAUTHORIZED');
  let token = s.accessToken;
  if (s.exp && s.exp - Date.now() < 60000) { try { token = await refresh(); } catch (e) { if (e.status === 401) throw e; } }
  try { return await go(token); }
  catch (e) {
    if (e.status !== 401 || e.code === 'BAD_CREDENTIALS') throw e;
    token = await refresh();
    return go(token);
  }
}

export const get = (p, o) => api('GET', p, o);
export const put = (p, body, o) => api('PUT', p, { ...o, body });
export const post = (p, body, o) => api('POST', p, { ...o, body });
export const patch = (p, body, o) => api('PATCH', p, { ...o, body });
export const del = (p, o) => api('DELETE', p, o);

/** Đăng nhập/đăng ký (không cần token). POST không retry để tránh tạo trùng. */
export async function authCall(kind, body) {
  const j = await fetchJson('POST', `/api/auth/${kind}`, body, {}, 40000, { retry: false });
  session.set(j); return j;
}
/** Gọi API auth không trả token (gửi OTP, đặt lại mật khẩu). POST không retry để không gửi mail trùng. */
export async function authPost(kind, body) {
  return fetchJson('POST', `/api/auth/${kind}`, body, {}, 40000, { retry: false });
}
export async function logout() {
  const s = session.get();
  if (s && s.refreshToken) { try { await fetchJson('POST', '/api/auth/logout', { refreshToken: s.refreshToken }, {}, 8000, { retry: false }); } catch { /* vẫn đăng xuất cục bộ */ } }
  session.clear();
}

/** Đánh thức hàm serverless (cold start) và cho biết có online không. */
export async function ping(onSlow) {
  const t = setTimeout(() => onSlow && onSlow(), 3500);
  try { return await fetchJson('GET', '/api/health', undefined, {}, 40000); } finally { clearTimeout(t); }
}

// ── ảnh / audio: server chỉ đưa BẢN MÃ + khoá; TRÌNH DUYỆT tự giải mã bằng Web Crypto (AES-256-GCM, AAD = uid) ──
// <img> không gửi được header Authorization → tải bản mã bằng fetch, giải mã, tạo blob URL.
// Đang xem bài được chia sẻ (đề / bài nộp của đề đó) → imageCtx.share = shareId: bản mã + khoá lấy qua /api/shares/:id/… (khoá của chủ bài).
export const imageCtx = { share: null };
const blobCache = new Map();
const keyCache = new Map();   // 'me' | shareId → Promise<{ uid, key: CryptoKey }>
let cacheUid = null;
on('auth', () => {   // đổi / đăng xuất tài khoản → bỏ khoá + ảnh đã giải mã của người trước (refresh token cùng tài khoản thì giữ)
  const u = (session.get() || {}).user, id = u ? u.id : null;
  if (id !== cacheUid) { cacheUid = id; blobCache.clear(); keyCache.clear(); }
});

function getKey(share) {
  const ck = share || 'me';
  if (!keyCache.has(ck)) {
    keyCache.set(ck, (async () => {
      if (!(window.crypto && crypto.subtle)) throw new Error('Trình duyệt không hỗ trợ giải mã (cần HTTPS).');
      const j = await api('GET', share ? `/api/shares/${share}/key` : '/api/image-key', { timeout: 30000 });
      return { uid: j.uid, key: await crypto.subtle.importKey('raw', b64ToBytes(j.key), 'AES-GCM', false, ['decrypt']) };
    })().catch((e) => { keyCache.delete(ck); throw e; }));
  }
  return keyCache.get(ck);
}

/** Tải 1 file mã hoá (kind: 'images' | 'ielts-audio') rồi giải mã ngay trong trình duyệt → { mime, data: Uint8Array }. Audio: mime rỗng. */
export async function fetchDecrypted(id, share = null, kind = 'images') {
  const res = await api('GET', share ? `/api/shares/${share}/${kind}/${id}/enc` : `/api/${kind}/${id}/enc`, { binary: true, timeout: 60000 });
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length < 33 || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'UTC3') throw new Error('File không đúng định dạng mã hoá.');
  const { uid, key } = await getKey(share);
  const ct = buf.subarray(32), data = new Uint8Array(ct.length + 16); data.set(ct, 0); data.set(buf.subarray(16, 32), ct.length);   // Web Crypto: ciphertext ‖ tag
  let plain;
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(4, 16), additionalData: te.encode(uid), tagLength: 128 }, key, data)); }
  catch { throw new Error('Không giải mã được (sai khoá hoặc dữ liệu bị sửa).'); }
  const n = plain[0];
  return { mime: new TextDecoder().decode(plain.subarray(1, 1 + n)), data: plain.subarray(1 + n) };
}

export function imageUrl(id) {
  const share = imageCtx.share, ck = (share || '') + ':' + id;
  if (!blobCache.has(ck)) {
    blobCache.set(ck, fetchDecrypted(id, share, 'images')
      .then((r) => URL.createObjectURL(new Blob([r.data], { type: r.mime })))
      .catch((e) => { blobCache.delete(ck); throw e; }));
  }
  return blobCache.get(ck);
}

// ── nhớ trang đích khi chưa đăng nhập (mở link chia sẻ → đăng nhập → quay lại đúng bài) ──
export const nextPage = {
  save(path) { try { sessionStorage.setItem('utc.next', path); } catch { /* bỏ qua */ } },
  take() { try { const v = sessionStorage.getItem('utc.next'); sessionStorage.removeItem('utc.next'); return v && /^\/(s\/[a-f0-9_]+(\/(play|history))?|lessons\/[a-f0-9_]+\/(share|history|play)\?id=[a-f0-9_]+|ai-key\/[a-z][a-z0-9_-]{1,31}\?id=[a-f0-9_]+)$/.test(v) ? v : null; } catch { return null; } },
};

// ── Up ảnh THẲNG lên GitHub (không đưa bytes ảnh qua Vercel) ──
// 1) direct-init: backend cấp KHOÁ RIÊNG của tài khoản + TOKEN TẠM (1 giờ, đúng 1 repo ảnh, chỉ quyền Contents) — JSON nhỏ.
// 2) trình duyệt tự mã hoá AES-256-GCM (Web Crypto; AAD = uid) theo bố cục [UTC3][iv 12][tag 16][ciphertext] rồi PUT thẳng lên api.github.com.
// 3) direct-done: backend đọc lại file, giải thử + đối chiếu định dạng/kích thước (sai → xoá) rồi trả id ảnh.
// Lỗi hạ tầng (chưa cấu hình GitHub App, token, mạng, CORS, trình duyệt cũ…) → tự quay về luồng cũ POST /api/images (qua backend).
// Lỗi người dùng (ảnh sai loại / quá lớn / quá nhiều lần / ảnh không khớp) → dừng, không quay về.
let directOff = false;   // backend báo chưa bật up thẳng → khỏi thử lại trong phiên này
const softFail = (m) => Object.assign(new Error(m), { soft: true });
const te = new TextEncoder();
const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const blobToBase64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(softFail('Không đọc được ảnh')); r.readAsDataURL(blob); });

/** Mã hoá AES-256-GCM. plain = [độ dài mime][mime][bytes]; khung audio dùng mime rỗng. */
async function encryptBlob(blob, mimeType, keyB64, uid) {
  if (!(window.crypto && crypto.subtle)) throw softFail('Trình duyệt không hỗ trợ Web Crypto');
  const key = await crypto.subtle.importKey('raw', b64ToBytes(keyB64), 'AES-GCM', false, ['encrypt']);
  const mime = te.encode(mimeType), img = new Uint8Array(await blob.arrayBuffer());
  const plain = new Uint8Array(1 + mime.length + img.length); plain[0] = mime.length; plain.set(mime, 1); plain.set(img, 1 + mime.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(uid), tagLength: 128 }, key, plain));   // ciphertext ‖ tag(16)
  const n = ct.length - 16, out = new Uint8Array(32 + n);
  out.set(te.encode('UTC3'), 0); out.set(iv, 4); out.set(ct.subarray(n), 16); out.set(ct.subarray(0, n), 32);
  return out;
}

async function putToGithub(gh, path, bytes) {
  const url = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const content = await blobToBase64(new Blob([bytes]));
  let res;
  try {
    res = await fetch(url, {
      method: 'PUT', headers: { Authorization: `Bearer ${gh.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'img', content, branch: gh.branch }),
    });
  } catch (e) { throw softFail('Không gửi thẳng được lên GitHub (' + e.message + ')'); }
  if (!res.ok) { const j = await res.json().catch(() => null); throw softFail(`GitHub từ chối (HTTP ${res.status}${j && j.message ? ': ' + j.message : ''})`); }
}

/** Luồng up thẳng dùng chung: xin khoá + token → mã hoá → PUT GitHub → xác nhận. */
async function uploadDirect(blob, mimeType, initBody) {
  const init = await api('POST', '/api/images/direct-init', { body: { size: blob.size, ...initBody }, timeout: 30000 });
  const bytes = await encryptBlob(blob, mimeType, init.key, init.uid);
  await putToGithub(init.gh, init.path, bytes);
  const done = await api('POST', '/api/images/direct-done', { body: { ticket: init.ticket }, timeout: 40000 });
  return done.image;
}

// Dừng hẳn (không quay về luồng cũ): lỗi do ảnh / hạn mức. Còn lại coi là lỗi hạ tầng.
const isFinal = (e) => e instanceof ApiError && !e.soft && (e.status === 401 || e.status === 413 || e.status === 415 || e.status === 422 || e.status === 429
  || (e.status === 400 && e.code !== 'BAD_TICKET' && e.code !== 'NOT_ON_GITHUB'));

/** Nén ảnh phía trình duyệt (≤ ~1600px, JPEG), rồi up thẳng lên GitHub (đã mã hoá); không được thì up qua backend như cũ. */
export async function uploadImage(file) {
  let blob = file;
  const okType = /^image\/(jpeg|png|gif|webp)$/.test(file.type);
  if (!okType) throw new ApiError(415, 'Chỉ nhận ảnh JPEG, PNG, GIF, WebP', 'BAD_TYPE');
  if (file.type !== 'image/gif' && (file.size > 1.5 * 1024 * 1024)) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  }
  if (blob.size > 4 * 1024 * 1024) throw new ApiError(413, 'Ảnh vẫn quá lớn sau khi nén (tối đa 4MB)', 'TOO_LARGE');
  if (!directOff) {
    try { return await uploadDirect(blob, blob.type, { mime: blob.type }); }
    catch (e) {
      if (isFinal(e)) throw e;
      if (e && e.code === 'DIRECT_OFF') directOff = true;
      else if (window.console) console.warn('[ảnh] không up thẳng được → up qua máy chủ:', e && e.message);
    }
  }
  const buf = await blob.arrayBuffer();
  const j = await api('POST', '/api/images', { body: buf, raw: true, headers: { 'Content-Type': blob.type, 'X-Image-Name': encodeURIComponent(file.name || 'image').slice(0, 80) }, retry: true, timeout: 60000 });
  return j.image;
}

/** 1 khung audio (≤ 2MB): up thẳng như ảnh; không được thì gửi qua backend. Trả { id }. */
export async function uploadAudioFrame(blob) {
  if (!directOff) {
    try { return await uploadDirect(blob, '', { kind: 'audio' }); }
    catch (e) {
      if (isFinal(e) && e.status !== 415) throw e;   // 415 = backend bản cũ chưa nhận khung audio
      if (e && e.code === 'DIRECT_OFF') directOff = true;
      else if (window.console) console.warn('[audio] không up thẳng được → up qua máy chủ:', e && e.message);
    }
  }
  const j = await api('POST', '/api/ielts-audio', { body: await blob.arrayBuffer(), raw: true, headers: { 'Content-Type': 'application/octet-stream' }, retry: true, timeout: 90000 });
  return j.frame;
}

export const newId = () => { const a = new Uint8Array(6); crypto.getRandomValues(a); return `${Date.now()}_${[...a].map((b) => b.toString(16).padStart(2, '0')).join('')}`; };   // <timestamp>_<hex ngẫu nhiên>
