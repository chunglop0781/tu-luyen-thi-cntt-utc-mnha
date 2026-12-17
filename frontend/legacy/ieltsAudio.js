/* ieltsAudio.js — AUDIO IELTS của web Tự luyện thi.
 *  Tải lên: cắt khung ≤ 2MB → trình duyệt tự mã hoá + PUT thẳng GitHub như ảnh (dự phòng: POST /api/ielts-audio) → manifest { enc:true, frames:[id…], mime, bytes, name }.
 *  Phát: tải từng khung GET /api/ielts-audio/:id (đã giải mã) → ghép thành Blob → gán vào <audio>.
 *  lockAudio(<audio>) chặn tua / đổi tốc độ (mỗi player một bộ). */
import { api, uploadAudioFrame } from '../js/api.js';

export const FRAME_BYTES = 2 * 1024 * 1024;
export const MAX_FRAMES = 40;

export function sniff(u) {
  if (u.length < 12) return '';
  const s4 = String.fromCharCode(u[0], u[1], u[2], u[3]);
  if (s4.slice(0, 3) === 'ID3') return 'audio/mpeg';
  if (u[0] === 0xff && (u[1] & 0xe0) === 0xe0) return (u[1] & 0x06) === 0 ? 'audio/aac' : 'audio/mpeg';
  if (s4 === 'RIFF' && String.fromCharCode(u[8], u[9], u[10], u[11]) === 'WAVE') return 'audio/wav';
  if (s4 === 'OggS') return 'audio/ogg';
  if (String.fromCharCode(u[4], u[5], u[6], u[7]) === 'ftyp') return 'audio/mp4';
  if (s4 === 'fLaC') return 'audio/flac';
  return '';
}

export async function uploadAudio(file, onProgress = () => {}) {
  if (!file || !file.size) throw new Error('Chưa chọn file audio.');
  const total = Math.ceil(file.size / FRAME_BYTES);
  if (total > MAX_FRAMES) throw new Error(`Audio quá dài (tối đa ${Math.round(MAX_FRAMES * FRAME_BYTES / 1048576)}MB).`);
  const mime = sniff(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!mime) throw new Error('File không phải audio hợp lệ (mp3 / wav / ogg / m4a / aac / flac).');
  const frames = [];
  for (let i = 0; i < total; i++) {
    onProgress(Math.round(100 * i / total), `Đang mã hoá & tải khung ${i + 1}/${total}…`);
    const r = await uploadAudioFrame(file.slice(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
    frames.push(r.id);
  }
  onProgress(100, 'Xong');
  return { enc: true, frames, mime, bytes: file.size, name: String(file.name || '').slice(0, 120) };
}

const cache = new Map();
export function loadAudio(manifest, onProgress = () => {}, share = null) {
  if (!manifest) return Promise.reject(new Error('Không có audio.'));
  if (!manifest.enc) return Promise.resolve(manifest.url);
  const key = (share || '') + ':' + manifest.frames.join(',');
  if (!cache.has(key)) {
    const p = (async () => {
      const parts = []; let got = 0;
      for (const id of manifest.frames) {
        const res = await api('GET', share ? `/api/shares/${share}/ielts-audio/${id}` : '/api/ielts-audio/' + id, { binary: true, timeout: 60000 });
        parts.push(new Uint8Array(await res.arrayBuffer())); got++;
        onProgress(Math.round(100 * got / manifest.frames.length), `Đang tải audio… ${got}/${manifest.frames.length}`);
      }
      return URL.createObjectURL(new Blob(parts, { type: manifest.mime || 'audio/mpeg' }));
    })();
    cache.set(key, p); p.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

export function lockAudio(a) {
  if (!a || a.getAttribute('data-audio-lock') === 'on') return a && a.__ieltsLock;
  a.setAttribute('data-audio-lock', 'on');
  let locked = true, good = 0; const SEEK_TOL = 0.5, DRIFT_TOL = 2;
  const setTime = (t) => { try { a.currentTime = t; } catch { /* chưa sẵn sàng */ } };
  a.addEventListener('seeking', () => { if (locked && Math.abs(a.currentTime - good) > SEEK_TOL) setTime(good); });
  a.addEventListener('timeupdate', () => {
    if (!locked) { good = a.currentTime; return; }
    if (a.seeking) return;
    if (Math.abs(a.currentTime - good) > DRIFT_TOL) setTime(good); else good = a.currentTime;
  });
  a.addEventListener('ratechange', () => { if (locked && a.playbackRate !== 1) a.playbackRate = 1; });
  a.addEventListener('ended', () => { good = 0; });
  a.addEventListener('emptied', () => { good = 0; });
  a.__ieltsLock = { unlock() { locked = false; good = a.currentTime; }, lock() { locked = true; good = a.currentTime; }, isLocked: () => locked };
  return a.__ieltsLock;
}
