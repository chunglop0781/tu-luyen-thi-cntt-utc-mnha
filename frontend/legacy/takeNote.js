/* takeNote.js — TAKE NOTE dùng chung cho làm bài TRẮC NGHIỆM và IELTS.
 *   • Bôi đen chữ trong bài đọc / dữ kiện / đề câu hỏi → hiện thanh nhỏ: chọn màu highlight (vàng, xanh lá, hồng, xanh dương) hoặc "📝 Ghi chú".
 *   • Nút nổi "📝 Take note" mở ngăn ghi chú: xem tất cả, sửa, xoá, thêm ghi chú tự do (gắn với phần đang làm), bấm trích dẫn để nhảy tới chỗ đã highlight.
 *   • Lưu nháp theo máy (localStorage) → tải lại trang không mất; khi NỘP BÀI gửi kèm `notes` lên máy chủ, hiện lại ở kết quả + trang xem bài đã nộp.
 *
 * Vùng được phép highlight = phần tử có thuộc tính  data-tn-zone="<khoá ổn định>"  (+ data-tn-label="nhãn hiển thị").
 * Vị trí highlight = độ lệch ký tự trong textContent của vùng (start/end) + nguyên văn đoạn trích (quote) để đối chiếu / tự tìm lại nếu nội dung đổi nhẹ.
 * Mục ghi chú: { id, ctx (khoá vùng), label, quote, start, end, color: y|g|p|b, text, at }.
 *
 * Dùng:
 *   const tn = createTakeNote({ storageKey, context: () => 'Reading · Passage 1' });   // làm bài
 *   tn.scan(rootEl);            // sau MỖI lần dựng lại nội dung: gắn vùng + vẽ lại highlight
 *   tn.get();                   // mảng notes để gửi khi nộp
 *   tn.lock();                  // sau khi nộp: chỉ xem
 *   tn.destroy(); tn.clearDraft();
 *   renderNotesCard(notes)      // thẻ danh sách Take note (kết quả / xem lại)
 *   highlightZones(rootEl, notes)  // trang xem lại: vẽ highlight lên các vùng data-tn-zone có sẵn
 */

export const COLORS = { y: 'Vàng', g: 'Xanh lá', p: 'Hồng', b: 'Xanh dương' };
const COLOR_KEYS = Object.keys(COLORS);
const SKIP = 'mjx-container,script,style,textarea,input,select,button,.tn-ui';
const MAX_NOTES = 80;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// ───────────────────────── highlight trên DOM ─────────────────────────
function textNodes(zone) {
  const out = [], w = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n);
  return out;
}
function unwrap(zone) {
  zone.querySelectorAll('mark.tn-hl').forEach((m) => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
  zone.normalize();
}
/** Bọc [start,end) của textContent vùng bằng <mark>. Mỗi nút văn bản nằm trong khoảng được bọc riêng (khoảng có thể trải qua nhiều thẻ). */
function wrapRange(zone, start, end, note) {
  let pos = 0, made = 0;
  for (const n of textNodes(zone)) {
    const len = n.data.length, s = Math.max(start, pos), e = Math.min(end, pos + len);
    if (s < e && !(n.parentElement && n.parentElement.closest(SKIP))) {
      const r = document.createRange(); r.setStart(n, s - pos); r.setEnd(n, e - pos);
      const m = el('mark', `tn-hl tn-${COLOR_KEYS.includes(note.color) ? note.color : 'y'}${note.text ? ' has-note' : ''}`);
      m.dataset.nid = note.id; if (note.text) m.title = note.text;
      try { r.surroundContents(m); made++; } catch (err) { /* khoảng cắt ngang thẻ — bỏ qua phần này */ }
    }
    pos += len; if (pos >= end) break;
  }
  return made;
}
/** Vẽ lại mọi highlight thuộc khoá `key` lên vùng `zone`. Trả số highlight tìm lại được. */
function paintZone(zone, key, notes) {
  unwrap(zone);
  const full = zone.textContent; let ok = 0;
  for (const n of notes) {
    if (n.ctx !== key || !n.quote) continue;
    let s = n.start, e = n.end;
    if (full.slice(s, e) !== n.quote) { const i = full.indexOf(n.quote); if (i < 0) continue; s = i; e = i + n.quote.length; }   // nội dung đổi nhẹ → tìm lại theo nguyên văn
    if (wrapRange(zone, s, e, n)) ok++;
  }
  return ok;
}
function zoneKey(z) { return z.getAttribute('data-tn-zone'); }

/** Trang xem lại / kết quả: vẽ highlight lên các vùng data-tn-zone trong `root`. */
export function highlightZones(root, notes) {
  const list = Array.isArray(notes) ? notes : [];
  if (!list.length) return;
  root.querySelectorAll('[data-tn-zone]').forEach((z) => paintZone(z, zoneKey(z), list));
}

// ───────────────────────── thẻ danh sách (kết quả / xem lại) ─────────────────────────
export function renderNotesCard(notes, { title = '📝 Take note của bạn', hint = 'Những chỗ bạn đã highlight và ghi chú lúc làm bài — xem lại để biết cần ôn gì.' } = {}) {
  const list = (Array.isArray(notes) ? notes : []).filter((n) => n && (n.quote || n.text));
  const card = el('div', 'tn-card qr-card');
  card.appendChild(el('div', 'qr-title', `${title} (${list.length})`));
  if (!list.length) { card.appendChild(el('div', 'tn-empty', 'Bạn không take note trong lần làm bài này.')); return card; }
  card.appendChild(el('div', 'qr-sub', hint));
  const groups = new Map();
  list.forEach((n) => { const k = n.label || 'Ghi chú chung'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
  groups.forEach((items, label) => {
    const g = el('div', 'tn-group'); g.appendChild(el('div', 'tn-group-title', label));
    items.forEach((n) => {
      const it = el('div', 'tn-item');
      if (n.quote) {
        const q = el('blockquote', `tn-quote tn-${COLOR_KEYS.includes(n.color) ? n.color : 'y'}`, n.quote);
        if (n.ctx) {                       // tìm vùng LÚC BẤM (thẻ được dựng trước khi gắn vào trang)
          q.classList.add('jump'); q.title = 'Bấm để xem chỗ đã highlight trong bài';
          q.onclick = () => {
            const zone = document.querySelector(`[data-tn-zone="${CSS.escape(n.ctx)}"]`); if (!zone) return;
            const m = zone.querySelector(`mark[data-nid="${CSS.escape(n.id)}"]`) || zone; m.scrollIntoView({ behavior: 'smooth', block: 'center' }); m.classList.add('tn-flash'); setTimeout(() => m.classList.remove('tn-flash'), 1600);
          };
        }
        it.appendChild(q);
      }
      if (n.text) it.appendChild(el('div', 'tn-text', n.text));
      g.appendChild(it);
    });
    card.appendChild(g);
  });
  return card;
}

// ───────────────────────── bộ ghi chú khi làm bài ─────────────────────────
export function createTakeNote(opts = {}) {
  const KEY = opts.storageKey ? 'tn:' + opts.storageKey : null;
  const state = { notes: [], locked: false, open: false, color: 'y', destroyed: false };
  const zones = new Map();                 // khoá → phần tử vùng (mới nhất)
  const off = [];
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };

  // nháp
  function save() {
    if (!KEY) return;
    try { localStorage.setItem(KEY, JSON.stringify({ n: state.notes, at: Date.now() })); } catch (e) { /* bỏ qua */ }
    if (opts.onChange) opts.onChange(state.notes);
  }
  function load() {
    if (!KEY) return;
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.n) && Date.now() - d.at < 7 * 864e5) state.notes = d.n.filter((x) => x && x.id && (x.quote || x.text)).slice(0, MAX_NOTES); } catch (e) { /* bỏ qua */ }
  }
  function clearDraft() { if (KEY) { try { localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } } }
  load();

  // ── giao diện ──
  const fab = el('button', 'tn-ui tn-fab'); fab.type = 'button'; fab.title = 'Take note — bôi đen chữ trong bài để highlight / ghi chú'; fab.hidden = true;
  const fabCount = el('span', 'tn-fab-count'); fab.append('📝 Take note ', fabCount);
  const panel = el('aside', 'tn-ui tn-panel'); panel.hidden = true; panel.setAttribute('aria-label', 'Take note');
  const bar = el('div', 'tn-ui tn-bar'); bar.hidden = true;
  document.body.append(fab, panel, bar);

  const head = el('div', 'tn-head'), htitle = el('b', '', '📝 Take note'), closeB = el('button', 'tn-x', '✕'); closeB.type = 'button'; closeB.setAttribute('aria-label', 'Đóng');
  head.append(htitle, closeB);
  const tip = el('div', 'tn-tip', '💡 Bôi đen chữ trong bài đọc / đề → chọn màu để highlight, hoặc bấm “Ghi chú” để viết thêm. Ghi chú được lưu cùng bài khi bạn nộp.');
  const addBox = el('div', 'tn-add'), addTa = el('textarea'), addRow = el('div', 'tn-add-row'), addCtx = el('span', 'tn-add-ctx'), addBtn = el('button', 'tn-btn primary', '＋ Thêm ghi chú');
  addTa.rows = 3; addTa.maxLength = 2000; addTa.placeholder = 'Ghi chú tự do (từ khoá, mẹo, chỗ cần xem lại…)'; addBtn.type = 'button';
  addRow.append(addCtx, addBtn); addBox.append(addTa, addRow);
  const listEl = el('div', 'tn-list');
  panel.append(head, tip, addBox, listEl);

  const curLabel = () => { try { return (opts.context && opts.context()) || ''; } catch (e) { return ''; } };
  function colorDots(onPick, active) {
    const w = el('span', 'tn-dots');
    COLOR_KEYS.forEach((c) => { const b = el('button', `tn-dot tn-${c}${c === active ? ' on' : ''}`); b.type = 'button'; b.title = 'Highlight ' + COLORS[c].toLowerCase(); b.setAttribute('aria-label', 'Highlight ' + COLORS[c]); b.onmousedown = (e) => e.preventDefault(); b.onclick = () => onPick(c); w.appendChild(b); });
    return w;
  }

  function refreshFab() {
    fabCount.textContent = state.notes.length ? '(' + state.notes.length + ')' : '';
    fab.classList.toggle('has', state.notes.length > 0);
  }
  function drawList() {
    refreshFab(); listEl.textContent = '';
    addBox.style.display = state.locked ? 'none' : ''; tip.style.display = state.locked ? 'none' : '';
    addCtx.textContent = curLabel() ? '📍 ' + curLabel() : '';
    if (!state.notes.length) { listEl.appendChild(el('div', 'tn-empty', state.locked ? 'Bạn không take note trong lần làm bài này.' : 'Chưa có ghi chú nào. Hãy bôi đen một đoạn trong bài đọc để bắt đầu.')); return; }
    const order = state.notes.slice().reverse();
    order.forEach((n) => {
      const it = el('div', 'tn-item'); it.dataset.nid = n.id;
      const top = el('div', 'tn-item-top'); top.appendChild(el('span', 'tn-item-label', n.label || 'Ghi chú chung'));
      if (!state.locked) {
        top.appendChild(colorDots((c) => { n.color = c; save(); paintAll(); drawList(); }, n.color));
        const del = el('button', 'tn-del', '🗑'); del.type = 'button'; del.title = 'Xoá ghi chú này'; del.onclick = () => remove(n.id); top.appendChild(del);
      }
      it.appendChild(top);
      if (n.quote) {
        const q = el('blockquote', `tn-quote jump tn-${COLOR_KEYS.includes(n.color) ? n.color : 'y'}`, n.quote); q.title = 'Bấm để nhảy tới chỗ này trong bài';
        q.onclick = () => jump(n); it.appendChild(q);
      }
      if (state.locked) { if (n.text) it.appendChild(el('div', 'tn-text', n.text)); }
      else {
        const ta = el('textarea'); ta.rows = n.quote ? 2 : 3; ta.maxLength = 2000; ta.value = n.text || ''; ta.placeholder = n.quote ? 'Thêm ghi chú cho đoạn này…' : 'Ghi chú…';
        ta.oninput = () => { n.text = ta.value; save(); paintMarkTitle(n); }; it.appendChild(ta);
      }
      listEl.appendChild(it);
    });
  }
  function paintMarkTitle(n) { document.querySelectorAll(`mark.tn-hl[data-nid="${CSS.escape(n.id)}"]`).forEach((m) => { m.title = n.text || ''; m.classList.toggle('has-note', !!n.text); }); }
  function setOpen(v) {
    state.open = v; panel.hidden = !v; fab.classList.toggle('open', v);
    if (v) { drawList(); }
  }
  fab.onclick = () => setOpen(!state.open);
  closeB.onclick = () => setOpen(false);
  addBtn.onclick = () => {
    const t = addTa.value.trim(); if (!t || state.locked) return;
    add({ ctx: '', label: curLabel(), quote: '', text: t.slice(0, 2000) }); addTa.value = ''; drawList();
  };

  // ── dữ liệu ──
  function add(n) {
    if (state.notes.length >= MAX_NOTES) { alert('Tối đa ' + MAX_NOTES + ' ghi chú cho một bài. Hãy xoá bớt ghi chú cũ.'); return null; }
    const note = Object.assign({ id: uid(), ctx: '', label: '', quote: '', start: 0, end: 0, color: state.color, text: '', at: new Date().toISOString() }, n);
    state.notes.push(note); save(); paintAll(); refreshFab(); return note;
  }
  function remove(id) { state.notes = state.notes.filter((n) => n.id !== id); save(); paintAll(); drawList(); }
  function jump(n) {
    const z = zones.get(n.ctx);
    if (!z || !z.isConnected) { toastMsg('Chỗ này nằm ở phần / câu khác — chuyển tới đó để xem highlight.'); return; }
    const m = z.querySelector(`mark[data-nid="${CSS.escape(n.id)}"]`) || z; m.scrollIntoView({ behavior: 'smooth', block: 'center' });
    m.classList.add('tn-flash'); setTimeout(() => m.classList.remove('tn-flash'), 1600);
  }
  let toastT = null;
  function toastMsg(msg) {
    let t = panel.querySelector('.tn-toast'); if (!t) { t = el('div', 'tn-toast'); panel.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ── vùng + highlight ──
  function paintAll() { zones.forEach((z, k) => { if (z.isConnected) paintZone(z, k, state.notes); }); }
  function scan(root) {
    (root || document).querySelectorAll('[data-tn-zone]').forEach((z) => { zones.set(zoneKey(z), z); paintZone(z, zoneKey(z), state.notes); });
    for (const [k, z] of zones) if (!z.isConnected) zones.delete(k);
    if (state.open) drawList();
  }

  // ── bôi đen → thanh chọn màu ──
  let pending = null;           // { zone, start, end, quote }
  function hideBar() { bar.hidden = true; pending = null; }
  function readSelection() {
    if (state.locked || state.destroyed) return null;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const node = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    const zone = node && node.closest ? node.closest('[data-tn-zone]') : null;
    if (!zone || zone.closest('.tn-ui')) return null;
    if (!zone.contains(r.startContainer) || !zone.contains(r.endContainer)) return null;
    const pre = document.createRange(); pre.selectNodeContents(zone); pre.setEnd(r.startContainer, r.startOffset);
    let start = pre.toString().length, raw = r.toString(), lead = raw.length - raw.replace(/^\s+/, '').length;
    const quote = raw.trim().replace(/\s+\n/g, '\n').slice(0, 600); if (!quote) return null;
    start += lead;
    return { zone, start, end: start + Math.min(raw.trim().length, 600), quote, rect: r.getBoundingClientRect() };
  }
  function showBar() {
    const s = readSelection(); if (!s) { hideBar(); return; }
    pending = s; bar.textContent = '';
    bar.appendChild(colorDots((c) => commit(c, false), state.color));
    const nb = el('button', 'tn-btn', '📝 Ghi chú'); nb.type = 'button'; nb.onmousedown = (e) => e.preventDefault(); nb.onclick = () => commit(state.color, true); bar.appendChild(nb);
    bar.hidden = false;
    const w = bar.offsetWidth || 220, x = Math.min(Math.max(8, s.rect.left + s.rect.width / 2 - w / 2), window.innerWidth - w - 8);
    const y = s.rect.top - bar.offsetHeight - 8; bar.style.left = x + 'px'; bar.style.top = (y < 8 ? s.rect.bottom + 8 : y) + 'px';
  }
  function commit(color, withNote) {
    const p = pending; if (!p) return;
    state.color = color;
    const lbl = p.zone.getAttribute('data-tn-label') || curLabel();
    const note = add({ ctx: zoneKey(p.zone), label: lbl, quote: p.quote, start: p.start, end: p.end, color });
    hideBar(); const sel = window.getSelection(); if (sel) sel.removeAllRanges();
    if (note && withNote) { setOpen(true); const ta = listEl.querySelector(`[data-nid="${CSS.escape(note.id)}"] textarea`); if (ta) ta.focus(); }
    else if (state.open) drawList();
  }
  let selT = null;
  const schedule = () => { clearTimeout(selT); selT = setTimeout(showBar, 30); };
  on(document, 'mouseup', (e) => { if (e.target && e.target.closest && e.target.closest('.tn-ui')) return; schedule(); });
  on(document, 'touchend', schedule);
  on(document, 'keyup', (e) => { if (e.key === 'Shift' || e.key.startsWith('Arrow')) schedule(); });
  on(document, 'mousedown', (e) => { if (!(e.target.closest && e.target.closest('.tn-bar'))) hideBar(); });
  on(window, 'scroll', hideBar, { passive: true });
  on(document, 'click', (e) => {          // bấm vào vùng đã highlight → mở ngăn ghi chú tại mục đó
    const m = e.target.closest && e.target.closest('mark.tn-hl'); if (!m || !m.dataset.nid) return;
    const sel = window.getSelection(); if (sel && !sel.isCollapsed) return;
    setOpen(true); const it = listEl.querySelector(`[data-nid="${CSS.escape(m.dataset.nid)}"]`);
    if (it) { it.scrollIntoView({ block: 'nearest' }); it.classList.add('tn-flash'); setTimeout(() => it.classList.remove('tn-flash'), 1600); }
  });

  refreshFab();
  return {
    scan, get: () => state.notes.map((n) => Object.assign({}, n)), add, remove, clearDraft, refresh: paintAll,
    reset() { state.notes = []; clearDraft(); paintAll(); drawList(); },
    show() { if (!state.destroyed) { fab.hidden = false; } }, hide() { fab.hidden = true; setOpen(false); hideBar(); },
    lock() { state.locked = true; hideBar(); drawList(); },
    destroy() {
      if (state.destroyed) return; state.destroyed = true; off.forEach((f) => f()); clearTimeout(selT);
      fab.remove(); panel.remove(); bar.remove(); zones.forEach((z) => { if (z.isConnected) unwrap(z); }); zones.clear();
    },
  };
}
