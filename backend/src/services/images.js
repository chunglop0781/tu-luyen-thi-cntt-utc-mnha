'use strict';
/**
 * Ảnh mã hoá AES-256-GCM (không kiểm duyệt). Tự sinh repo <prefix>, <prefix>-1, <prefix>-2 … khi gần đầy 200MB.
 * id ảnh = "<chỉ số repo>.<hex>" → biết repo mà không cần tra sổ. Khoá AAD = uid ⇒ chỉ chủ ảnh giải mã được.
 *
 * Hai cách lưu (cùng bố cục [magic][iv][tag][ciphertext], plain = [độ dài mime][mime][bytes ảnh]):
 *   • UTC3 (mới)  khoá RIÊNG của từng tài khoản = HKDF(ENCRYPTION_KEY, "image-user:<uid>").
 *                 Up thẳng: trình duyệt xin khoá + token tạm ở direct-init, tự mã hoá, PUT thẳng lên GitHub, rồi direct-done để backend
 *                 đọc lại, giải thử và đối chiếu (ảnh hỏng / sai định dạng → xoá). Đường dự phòng POST /api/images (qua backend) cũng ghi UTC3.
 *   • UTC2 (cũ)   khoá chung HKDF(ENCRYPTION_KEY, "image"). Ảnh cũ vẫn đọc/xoá bình thường; khoá chung KHÔNG BAO GIỜ gửi xuống trình duyệt.
 */
const { HttpError } = require('../http');
const { deriveKey, encrypt, decrypt, hmacHex, safeEqual, MAGIC, MAGIC_USER } = require('../crypto');
const { randomId } = require('../util');

const POOL_PATH = 'images/pool.json';
const OVERHEAD = 1024;
const DIRECT_MIMES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const TICKET_TTL_MS = 55 * 60 * 1000;
const FIXED = 4 + 12 + 16;       // magic + iv + tag
const MAX_FRAME_BYTES = 3 * 1024 * 1024;   // 1 khung audio

function detectMime(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'image/gif';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

function createImages({ cfg, gh, store, app = null, ensureWebhook = async () => {} }) {
  const legacyKey = () => deriveKey(cfg.encKey, 'image');
  const userKey = (uid) => deriveKey(cfg.encKey, 'image-user:' + uid);
  const ticketKey = () => deriveKey(cfg.encKey, 'image-ticket');
  const usedTickets = new Set();   // phiếu direct-done đã dùng (RAM từng instance: chỉ chặn cộng trùng dung lượng)
  const repoName = (i) => (i === 0 ? cfg.imagePrefix : `${cfg.imagePrefix}-${i}`);
  const ensured = new Set();
  const sizeHints = new Map();   // repoName → bytes (từ webhook push: repository.size, đơn vị KB)

  async function ensureRepo(name) {
    if (ensured.has(name)) return;
    if (!(await gh.getRepo(name))) {
      try { await gh.createRepo(name, 'Ảnh mã hoá của tu-luyen-thi-cntt-utc-mnha'); }
      catch (e) { if (!(await gh.getRepo(name))) throw e; }
    }
    ensured.add(name);
    ensureWebhook(name).catch(() => {});
  }

  function noteSize(name, bytes) { sizeHints.set(name, bytes); }

  /** Chọn repo còn chỗ; tạo repo mới nếu cần. Trả chỉ số repo. */
  async function pickRepo(need) {
    const cap = cfg.imageLimitBytes - cfg.imageReserveBytes;
    if (need + OVERHEAD > cap) throw new HttpError(413, 'Ảnh quá lớn', 'TOO_LARGE');
    let chosen;
    await store.update('data', POOL_PATH, (pool) => {
      const repos = pool.repos;
      let last = repos[repos.length - 1];
      const used = last ? Math.max(last.bytes, sizeHints.get(repoName(last.index)) || 0) : 0;
      if (!last || used + need + OVERHEAD > cap) {
        if (last) last.full = true;
        last = { index: last ? last.index + 1 : 0, bytes: 0, files: 0, createdAt: new Date().toISOString(), full: false };
        repos.push(last);
      }
      chosen = last.index;
      return pool;
    }, { message: 'image pool', defaultValue: { repos: [] } });
    await ensureRepo(repoName(chosen));
    return chosen;
  }

  const pathOf = (rid) => `i/${rid.slice(0, 2)}/${rid}.enc`;

  async function bumpPool(index, bytes) {
    await store.update('data', POOL_PATH, (pool) => {
      const r = pool.repos.find((x) => x.index === index); if (r) { r.bytes += bytes + OVERHEAD; r.files += 1; }
      return pool;
    }, { message: 'image pool', defaultValue: { repos: [] } });
  }

  async function upload(uid, buf, nameHint) {
    if (!buf.length) throw new HttpError(400, 'Ảnh rỗng', 'VALIDATION');
    if (buf.length > cfg.maxImageBytes) throw new HttpError(413, `Ảnh tối đa ${Math.round(cfg.maxImageBytes / 1048576)}MB (giới hạn payload của Vercel)`, 'TOO_LARGE');
    const mime = detectMime(buf);
    if (!mime) throw new HttpError(415, 'Chỉ nhận ảnh JPEG, PNG, GIF, WebP', 'BAD_TYPE');
    const mb = Buffer.from(mime);
    const plain = Buffer.concat([Buffer.from([mb.length]), mb, buf]);
    const blob = encrypt(userKey(uid), plain, uid, MAGIC_USER);
    const index = await pickRepo(blob.length);
    const rid = randomId(12);
    const path = pathOf(rid);
    try { await gh.putFile(repoName(index), path, blob, { message: `img ${rid}` }); }
    catch (e) { ensured.delete(repoName(index)); await ensureRepo(repoName(index)); await gh.putFile(repoName(index), path, blob, { message: `img ${rid}` }); }
    await bumpPool(index, blob.length);
    return { id: `${index}.${rid}`, mime, bytes: buf.length };
  }

  // ── Up thẳng: trình duyệt mã hoá + PUT lên GitHub bằng token tạm ──
  const seal = (o) => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${b}.${hmacHex(ticketKey(), b)}`; };
  function open(ticket) {
    const [b, sig] = String(ticket || '').split('.');
    if (!b || !sig || !safeEqual(sig, hmacHex(ticketKey(), b))) return null;
    try { const o = JSON.parse(Buffer.from(b, 'base64url').toString()); return o && o.exp > Date.now() ? o : null; } catch { return null; }
  }
  const directEnabled = () => !!(app && app.isConfigured());

  /** Cấp: khoá riêng của người dùng, đường dẫn + repo đích, token tạm (1 giờ, 1 repo, Contents). Không nhận bytes ảnh. */
  async function directInit(uid, { size, mime, kind } = {}) {
    if (!directEnabled()) throw new HttpError(503, 'Chưa bật up ảnh thẳng (cần GitHub App) — dùng cách up qua máy chủ.', 'DIRECT_OFF');
    const audio = kind === 'audio';                       // khung audio: plain = [0][bytes], không có mime
    const m = audio ? '' : String(mime || '').toLowerCase();
    if (!audio && !DIRECT_MIMES.has(m)) throw new HttpError(415, 'Chỉ nhận ảnh JPEG, PNG, GIF, WebP', 'BAD_TYPE');
    const label = audio ? 'Khung audio' : 'Ảnh', max = audio ? MAX_FRAME_BYTES : cfg.maxDirectImageBytes;
    const n = Number(size);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} rỗng hoặc kích thước không hợp lệ`, 'VALIDATION');
    if (n > max) throw new HttpError(413, `${label} tối đa ${Math.round(max / 1048576)}MB`, 'TOO_LARGE');
    const len = FIXED + 1 + m.length + n;                 // độ dài bản mã CHÍNH XÁC → direct-done kiểm lại
    const index = await pickRepo(len);
    const repo = repoName(index), rid = randomId(12), path = pathOf(rid);
    const tok = await app.mintForRepo(cfg.owner, repo);
    const ticket = seal({ u: uid, i: index, r: rid, m, l: len, exp: Date.now() + TICKET_TTL_MS });
    return {
      id: `${index}.${rid}`, ticket, uid, mime: m, path,
      key: userKey(uid).toString('base64'),
      gh: { owner: cfg.owner, repo, branch: cfg.branch, token: tok.token, expiresAt: tok.expiresAt },
    };
  }

  async function dropQuietly(repo, path, sha) { try { await gh.deleteFile(repo, path, sha, 'del img (không hợp lệ)'); } catch { /* bỏ qua */ } }

  /** Đọc lại file vừa up, giải thử bằng khoá riêng, đối chiếu mime/magic/kích thước. Sai → xoá file + 422. */
  async function directDone(uid, ticket) {
    const t = open(ticket);
    if (!t || t.u !== uid) throw new HttpError(400, 'Phiên tải ảnh không hợp lệ hoặc đã hết hạn. Hãy chọn ảnh lại.', 'BAD_TICKET');
    if (usedTickets.has(ticket)) throw new HttpError(400, 'Phiên tải ảnh này đã dùng rồi. Hãy chọn ảnh lại.', 'BAD_TICKET');
    const repo = repoName(t.i), path = pathOf(t.r);
    let f = null;
    for (let k = 0; k < 3 && !f; k++) { f = await gh.getFile(repo, path); if (!f) await new Promise((ok) => setTimeout(ok, 400 * (k + 1))); }
    if (!f) throw new HttpError(400, 'Không thấy ảnh trên GitHub — tải lên chưa thành công.', 'NOT_ON_GITHUB');
    usedTickets.add(ticket); if (usedTickets.size > 500) usedTickets.delete(usedTickets.values().next().value);
    const bad = async (why) => { await dropQuietly(repo, path, f.sha); throw new HttpError(422, `Ảnh đã up không hợp lệ (${why}) — đã xoá. Hãy chọn ảnh lại.`, 'IMAGE_MISMATCH'); };
    if (f.buffer.length !== t.l) return bad('sai kích thước');
    let plain;
    try { plain = decrypt(userKey(uid), f.buffer, uid, MAGIC_USER); } catch { return bad('không giải mã được'); }
    const n = plain[0], mime = plain.subarray(1, 1 + n).toString(), img = plain.subarray(1 + n);
    if (t.m === '') {                                    // khung audio (kích thước đã khớp phiếu ở trên)
      if (n !== 0) return bad('không phải khung audio');
    } else {
      if (mime !== t.m || detectMime(img) !== mime) return bad('không phải ảnh ' + t.m);
      if (img.length > cfg.maxDirectImageBytes) return bad('quá lớn');
    }
    await bumpPool(t.i, f.buffer.length);
    return { id: `${t.i}.${t.r}`, mime, bytes: img.length };
  }

  /** Khung audio IELTS (≤ ~2MB): mã hoá bằng khoá riêng của tài khoản, cùng kho/hạn mức/xoá như ảnh. plain = [0][bytes]. */
  async function uploadBlob(uid, buf) {
    if (!buf.length) throw new HttpError(400, 'Khung audio rỗng', 'VALIDATION');
    if (buf.length > MAX_FRAME_BYTES) throw new HttpError(413, 'Khung audio tối đa 3MB', 'TOO_LARGE');
    const blob = encrypt(userKey(uid), Buffer.concat([Buffer.from([0]), buf]), uid, MAGIC_USER);
    const index = await pickRepo(blob.length);
    const rid = randomId(12), path = pathOf(rid);
    try { await gh.putFile(repoName(index), path, blob, { message: `aud ${rid}` }); }
    catch (e) { ensured.delete(repoName(index)); await ensureRepo(repoName(index)); await gh.putFile(repoName(index), path, blob, { message: `aud ${rid}` }); }
    await bumpPool(index, blob.length);
    return { id: `${index}.${rid}`, bytes: buf.length };
  }
  function locate(id) {
    const m = /^(\d{1,3})\.([a-f0-9]{16,32})$/.exec(String(id));
    if (!m) throw new HttpError(404, 'Không có ảnh', 'NOT_FOUND');
    const rid = m[2];
    return { repo: repoName(Number(m[1])), path: `i/${rid.slice(0, 2)}/${rid}.enc` };
  }

  /** Giải mã theo nhãn: UTC3 → khoá riêng của người dùng; UTC2 (ảnh cũ) → khoá chung. */
  function open2(uid, blob) {
    if (Buffer.isBuffer(blob) && blob.length >= 4 && blob.subarray(0, 4).equals(MAGIC_USER)) return decrypt(userKey(uid), blob, uid, MAGIC_USER);
    return decrypt(legacyKey(), blob, uid, MAGIC);
  }

  /**
   * Trả BẢN MÃ nguyên vẹn (ảnh hoặc khung audio) để TRÌNH DUYỆT tự giải mã bằng Web Crypto; server không giải mã nội dung.
   * UTC3: trả nguyên file. UTC2 (ảnh cũ, khoá chung KHÔNG BAO GIỜ gửi xuống trình duyệt): bọc lại thành UTC3 bằng khoá chủ ảnh, chỉ trong RAM (không ghi lại).
   */
  async function fetchEnc(uid, id) {
    const { repo, path } = locate(id);
    const f = await gh.getFile(repo, path);
    if (!f) throw new HttpError(404, 'Không có file', 'NOT_FOUND');
    const b = f.buffer;
    if (b.length >= 4 && b.subarray(0, 4).equals(MAGIC_USER)) return b;
    let plain; try { plain = decrypt(legacyKey(), b, uid, MAGIC); } catch { throw new HttpError(404, 'Không có file', 'NOT_FOUND'); }
    return encrypt(userKey(uid), plain, uid, MAGIC_USER);
  }

  /** Khoá riêng của tài khoản (base64) + uid (AAD) để trình duyệt giải mã. */
  const keyOf = (uid) => ({ uid, key: userKey(uid).toString('base64') });

  async function remove(uid, id) {
    const { repo, path } = locate(id);
    const f = await gh.getFile(repo, path);
    if (!f) return false;
    try { open2(uid, f.buffer); } catch { return false; }   // không phải ảnh của người này
    await gh.deleteFile(repo, path, f.sha, `del img`);
    return true;
  }

  return { upload, uploadBlob, fetchEnc, keyOf, remove, noteSize, repoName, detectMime, directInit, directDone, directEnabled };
}

module.exports = { createImages, detectMime };
