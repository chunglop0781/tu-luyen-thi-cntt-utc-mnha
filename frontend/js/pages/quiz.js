import { get, put, post, uploadImage, newId, imageUrl, imageCtx } from '../api.js';
import { h, toast, spinner } from '../ui.js';
import { promptPicker } from './prompts.js';
import { historyBtnHtml, historyTarget } from '../historyBtn.js';
import { mountQuizEditor } from '../../legacy/quizEditor.js';
import { mountQuizTake } from '../../legacy/quizTake.js';
import { ieltsEditorPage, ieltsPracticePage } from './ielts.js';

/* Trang tạo / làm trắc nghiệm 3 phần — chuyển nguyên từ bản cũ luyen-thi-cntt-utc-mnha:
   views/admin/quiz-form.pug + public/js/quizEditor.js + css/quiz-form.css (tạo)
   views/student/quiz-lesson.pug + public/js/quizTake.js + css/quiz-exam.css (làm).
   Markup/CSS/JS giữ nguyên; chỉ thay chỗ gọi máy chủ bằng "cầu nối" (bridge) tới API của bản này. */

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const PART_TITLES = { mcq: 'Trắc nghiệm nhiều đáp án', tf: 'Đúng / Sai', fill: 'Điền số liệu / đáp án' };

/** Ảnh mã hoá: <img src="[img:ID]"> do mã cũ dựng → tự tải qua API (cần token) rồi thay bằng blob URL. */
export function watchEncryptedImages(root) {
  const fix = (img) => {
    const m = /^\[img:([0-9]+\.[a-f0-9]{16,32})\]$/.exec(img.getAttribute('src') || '');
    if (!m) return;
    img.setAttribute('src', ''); img.removeAttribute('src');
    imageUrl(m[1]).then((u) => { img.src = u; }).catch(() => { img.alt = '[không tải được ảnh]'; });
  };
  const scan = (n) => { if (n.nodeType !== 1) return; if (n.tagName === 'IMG') fix(n); n.querySelectorAll && n.querySelectorAll('img').forEach(fix); };
  const mo = new MutationObserver((list) => { for (const r of list) { if (r.type === 'attributes') fix(r.target); else r.addedNodes.forEach(scan); } });
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
  scan(root);
  return () => mo.disconnect();
}

/** Mã cũ dùng document.getElementById → chỉ chạy sau khi trang đã gắn vào DOM. */
function whenConnected(root, fn) { let n = 0; (function tick() { if (root.isConnected) fn(); else if (n++ < 200) requestAnimationFrame(tick); })(); }

const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + '?v=' + Date.now(); s.onload = () => res(s); s.onerror = rej; document.body.appendChild(s); });

// ───────────────────────── TẠO / SỬA ─────────────────────────
function editorHtml(c) {
  const isEdit = c.mode === 'edit', q0 = c.item || {};
  const untimed = isEdit && q0.duration === null;
  const part = (k, t, hint) => `
    <div class="qf-part" id="part-${k}">
      <div class="qf-parthead"><h3>${t}</h3><span class="qf-msg" id="sum-${k}"></span><span class="qf-count" id="count-${k}">0 câu</span></div>
      <p class="qf-hint">${hint} Điểm / câu nhập được số thập phân (VD 0.1, 0.2, 0.25). Phần Đúng/Sai: điểm / câu là điểm tối đa của cả câu (mọi ý).</p>
      <div class="qf-partcfg">
        <label>Điểm / câu <input type="text" inputmode="decimal" autocomplete="off" id="ppq-${k}" value="${esc((q0.parts && q0.parts[k] && q0.parts[k].pointsPerQuestion) || c.cfg.defaults.ppq)}" placeholder="VD: 0.1 · 0.2 · 0.25 · 1"></label>
        ${k === 'tf' ? (() => { const sc = (q0.parts && q0.parts.tf && q0.parts.tf.scoring) || 'equal'; return `
        <div class="qf-wide qf-scoring"><span class="qf-scoring-title">Cách chia điểm phần Đúng/Sai</span>
          <div class="qf-opts">
            <label class="qf-opt"><input type="radio" name="scoring_tf" value="equal" ${sc === 'equal' ? 'checked' : ''}><span class="qf-opt-body"><strong class="qf-opt-name">Chia đều các ý</strong><span class="qf-opt-desc">Đúng k trên n ý thì được k/n × điểm/câu.</span></span></label>
            <label class="qf-opt"><input type="radio" name="scoring_tf" value="thptqg" ${sc === 'thptqg' ? 'checked' : ''}><span class="qf-opt-body"><strong class="qf-opt-name">THPTQG</strong><span class="qf-opt-rows"><span class="qf-opt-row">Đúng 1 ý<b>0.1 × điểm/câu</b></span><span class="qf-opt-row">Đúng 2 ý<b>0.25 × điểm/câu</b></span><span class="qf-opt-row">Đúng 3 ý<b>0.5 × điểm/câu</b></span><span class="qf-opt-row">Đúng 4 ý<b>điểm/câu</b></span></span></span></label>
          </div></div>`; })() : ''}
        ${k === 'fill' ? `
        <label>Sai số cho phép <input type="text" inputmode="decimal" autocomplete="off" id="tolerance" value="${esc((q0.parts && q0.parts.fill && q0.parts.fill.tolerance) || 0)}" placeholder="VD: 0 · 0.01 · 0.5"></label>
        <label class="qf-wide">Ghi chú hướng dẫn điền (không viết = không hiện) <input type="text" id="fillNote" maxlength="300" value="${esc((q0.parts && q0.parts.fill && q0.parts.fill.note) || '')}" placeholder="Làm tròn 2 chữ số thập phân, chỉ nhập số, không ghi đơn vị."></label>` : ''}
      </div>
      <textarea class="qf-paste" id="paste-${k}" rows="6" spellcheck="false" placeholder="Dán khối text AI tạo cho phần này… (để trống nếu không có phần này)"></textarea>
      <div class="qf-cards" id="cards-${k}"></div>
      <button type="button" class="qf-btn" data-add="${k}">＋ Thêm câu vào phần này</button>
    </div>`;
  return `
  <div class="qf">
    <div class="qf-top"><a href="#/" class="qf-back">← Bài của tôi</a><h1>${isEdit ? 'Sửa bài trắc nghiệm' : 'Tạo bài trắc nghiệm'}</h1>
      <p>Dán đề do AI tạo theo đúng định dạng → bấm “Chuyển” → sửa từng câu (đổi/xoá ảnh, đổi đáp án, giải thích) → Lưu.</p></div>
    ${isEdit && c.submissionCount ? `<div class="qf-alert warn">⚠️ Đã có ${c.submissionCount} bài nộp. Các bài đó giữ nguyên đề cũ (đã lưu snapshot), sửa đề không làm đổi điểm của chúng.</div>` : ''}
    <div id="qfErrors" class="qf-alert err" hidden></div><div id="qfOk" class="qf-alert ok" hidden></div><div id="qfImgNeed" class="qf-alert warn" hidden></div>
    <section class="qf-card"><h2>1. Thông tin chung</h2>
      <div class="qf-grid">
        <div class="qf-field"><label for="fSubject">Môn / chủ đề</label><input id="fSubject" type="text" list="qfSubjects" maxlength="60" value="${esc(q0.subject || '')}" placeholder="VD: Mạng máy tính"><datalist id="qfSubjects">${c.subjects.map((s) => `<option value="${esc(s)}"></option>`).join('')}</datalist></div>
        <div class="qf-field"><label for="fTitle">Tiêu đề bài</label><input id="fTitle" type="text" maxlength="200" value="${esc(q0.title || '')}" placeholder="Kiểm tra chương 1"></div>
        <div class="qf-field"><label for="fMax">Thang điểm tối đa</label><input id="fMax" type="text" inputmode="decimal" autocomplete="off" value="${esc(q0.maxScore || c.cfg.defaults.maxScore)}" placeholder="VD: 10 hoặc 2.5"><small>Có thể nhập số thập phân (VD 10, 2.5, 0.5).</small></div>
        <div class="qf-field"><label>⏱ Thời gian làm bài</label>
          <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:6px">
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="fTimerMode" value="timed" ${untimed ? '' : 'checked'}><span>Đếm giờ</span></label>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="fTimerMode" value="untimed" ${untimed ? 'checked' : ''}><span>Không đếm giờ</span></label></div>
          <input id="fDuration" type="number" min="1" max="600" step="1" value="${esc(q0.duration || c.cfg.defaults.duration)}" placeholder="20" ${untimed ? 'disabled' : ''}>
          <small>Đếm giờ: số phút dùng để đếm ngược ở trang làm bài (mặc định 20). Không đếm giờ: làm bài không giới hạn thời gian.</small></div>
      </div>
      <div class="qf-field"><label for="fDesc">Mô tả / hướng dẫn chung (tuỳ chọn, HTML ngắn)</label><textarea id="fDesc" rows="3" placeholder="Ví dụ: Thời gian 45 phút, không dùng tài liệu.">${esc(q0.contentHtml || '')}</textarea></div>
      <div class="qf-field qf-audio"><label for="fAudio">🎧 Audio cho bài (tuỳ chọn — bài nghe)</label>
        <input id="fAudio" type="text" autocomplete="off" spellcheck="false" value="${esc(q0.audioUrl || '')}" placeholder="https://raw.githubusercontent.com/<user>/<repo>/main/audio/bai-nghe-1.mp3">
        <small>Để trống = bài không có audio. Chấp nhận .mp3 .wav .ogg .m4a .aac .opus.</small>
        <div id="audioWarn" class="qf-audio-warn" hidden></div><audio id="audioPrev" class="qf-audio-prev" controls preload="metadata" hidden></audio>
        <details class="qf-audio-help"><summary>Cách đưa file audio lên GitHub &amp; lấy link</summary><ol>
          <li>Vào repo GitHub (nên là repo <b>public</b>) → <b>Add file → Upload files</b> → chọn file audio (up qua web tối đa 25 MB/file) → <b>Commit</b>.</li>
          <li>Mở file vừa up → bấm <b>View raw</b> / <b>Download raw file</b> → copy link trên thanh địa chỉ (dạng <code>https://raw.githubusercontent.com/…</code>).</li>
          <li>Dán vào ô trên. Dán link dạng <code>github.com/…/blob/…</code> cũng được — tự đổi sang link raw. Nghe thử bằng player bên dưới trước khi lưu.</li></ol></details></div>
    </section>
    <section class="qf-card"><h2>2. Prompt mẫu nhờ AI tạo đề</h2>
      <ol class="qf-steps"><li>Bấm <b>Sao chép prompt</b> bên dưới.</li><li>Dán vào ChatGPT / Gemini / Claude, thay các chỗ <code>[...]</code> (chủ đề, mức độ, số câu mỗi phần).</li><li>AI trả về <b>3 khối code</b>. Copy <b>từng khối</b> dán vào đúng ô Phần 1 / 2 / 3 ở bước 3.</li></ol>
      <div class="qf-promptbar"><button type="button" id="btnCopyPrompt" class="qf-btn primary">📋 Sao chép prompt</button><button type="button" id="btnTogglePrompt" class="qf-btn">Xem / ẩn prompt</button><span id="copyMsg" class="qf-msg"></span></div>
      <pre id="promptBox" class="qf-prompt" hidden></pre></section>
    <section class="qf-card"><h2>3. Nhập đề &amp; chỉnh từng câu</h2>
      <div class="qf-bar"><button type="button" id="btnParse" class="qf-btn primary">⬇ Chuyển text → câu hỏi</button><button type="button" id="btnExport" class="qf-btn">⬆ Xuất câu hỏi → text</button><span id="syncHint" class="qf-msg"></span></div>
      <p class="qf-hint">🛡 Ảnh câu hỏi: mỗi câu có nút <b>⬆ Tải ảnh lên</b> — ảnh được nén ở trình duyệt rồi lưu <b>mã hoá</b> (AES-256-GCM) vào kho ảnh riêng của tài khoản bạn, mã ảnh <code>[img:…]</code> tự điền. Dòng <code>//image: 5,8,10</code> trong text AI = các câu cần ảnh.</p>
      ${part('mcq', 'Phần 1 · Trắc nghiệm nhiều đáp án', 'Mỗi câu: “- câu hỏi”, các dòng “+)đáp án”, rồi “=> A” (nhiều đáp án đúng: “=> A, C”). Câu hỏi chùm: thêm dòng “*)/1-3/ nội dung chùm” (có thể in đậm/nghiêng bằng &lt;b&gt;, &lt;i&gt;) ngay trước câu 1; không có dòng *) = không phải câu chùm.')}
      ${part('tf', 'Phần 2 · Đúng / Sai', 'Mỗi câu: “- câu dẫn”, rồi nhiều ý: “+)ý a”, “=> Đúng/Sai”, (tuỳ chọn) “++) giải thích ý”; lặp lại cho ý b, c, d.')}
      ${part('fill', 'Phần 3 · Điền số liệu / đáp án', 'Mỗi câu: “- câu hỏi”, rồi “=> đáp án” (nhiều cách viết ngăn bằng |). Câu hỏi chùm: thêm dòng “*)/1-3/ nội dung chùm” ngay trước câu 1 (ghi chú hướng dẫn điền, nếu có, đặt trước dòng *) đầu tiên).')}
    </section>
    <div class="qf-save"><span id="saveSummary" class="qf-msg">Chưa có câu hỏi</span><button type="button" id="btnSave" class="qf-btn primary big">${isEdit ? '💾 Lưu thay đổi' : '💾 Tạo bài trắc nghiệm'}</button></div>
  </div>
  <style>
    .qf-partcfg { align-items: flex-start; gap: 16px 24px; } .qf-partcfg > label:first-child { flex: 0 0 200px; }
    .qf-partcfg > label:first-child input { font-size: 18px; font-weight: 700; padding: 10px 12px; }
    .qf-partcfg .qf-scoring { display: flex; flex-direction: column; gap: 8px; flex: 1 1 440px; min-width: 0; }
    .qf-scoring-title { font-size: 12px; font-weight: 700; color: #555; }
    .qf-opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
    .qf-partcfg .qf-scoring .qf-opt { position: relative; display: block; min-width: 0; cursor: pointer; font-weight: 400; }
    .qf-opt input { position: absolute; opacity: 0; pointer-events: none; }
    .qf-opt-body { position: relative; display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 12px 14px 12px 42px; border: 1.5px solid #d3d7de; border-radius: 10px; background: #fff; transition: border-color .15s, background .15s, box-shadow .15s; }
    .qf-opt-body::before { content: ""; position: absolute; left: 14px; top: 14px; width: 16px; height: 16px; border: 2px solid #b6bdc9; border-radius: 50%; background: #fff; transition: all .15s; }
    .qf-opt:hover .qf-opt-body { border-color: #a8b3c4; }
    .qf-opt input:checked + .qf-opt-body { border-color: #a61c2f; background: #fff7f8; box-shadow: 0 0 0 3px rgba(166, 28, 47, .08); }
    .qf-opt input:checked + .qf-opt-body::before { border-color: #a61c2f; background: radial-gradient(circle, #a61c2f 0 40%, #fff 45%); }
    .qf-opt-name { font-size: 14px; font-weight: 700; color: #222; line-height: 1.3; } .qf-opt-desc { font-size: 12.5px; color: #6b7280; line-height: 1.5; }
    .qf-opt-rows { display: flex; flex-direction: column; gap: 4px; }
    .qf-opt-row { display: flex; justify-content: space-between; gap: 10px; padding: 4px 8px; border-radius: 6px; background: #f3f5f9; font-size: 12.5px; color: #4b5563; }
    .qf-opt-row b { color: #1c4385; font-weight: 700; white-space: nowrap; } .qf-opt input:checked + .qf-opt-body .qf-opt-row { background: #fdecee; }
    .qf-audio-warn { color: #b91c1c; font-size: 13px; margin-top: 6px; } .qf-audio-prev { display: block; width: 100%; max-width: 520px; margin-top: 10px; }
    .qf-audio-prev[hidden], .qf-audio-warn[hidden] { display: none; } .qf-audio-help { margin-top: 8px; font-size: 13px; color: #475569; }
    .qf-audio-help summary { cursor: pointer; color: #2563eb; } .qf-audio-help ol { margin: 8px 0 0; padding-left: 20px; line-height: 1.7; }
  </style>`;
}

export async function quizEditorPage(ctx, id) {
  const isNew = !id; id = id || newId();
  const [{ config: cfg }, ov, itemR, subsR] = await Promise.all([get('/api/quizzes/config'), get('/api/overview').catch(() => ({ subjects: [] })), isNew ? null : get(`/api/quizzes/${id}`), isNew ? null : get(`/api/submissions?itemId=${id}`).catch(() => ({ submissions: [] }))]);
  const item = itemR ? itemR.item : null;
  if (item && item.kind === 'ielts') return ieltsEditorPage(ctx, id);
  const picker = await promptPicker('quiz', item && item.promptId);
  const root = h('div'); root.innerHTML = editorHtml({ mode: isNew ? 'create' : 'edit', item, cfg, subjects: ov.subjects || [], submissionCount: subsR ? subsR.submissions.length : 0 });
  root.prepend(h('div', { class: 'card' }, picker.el));      // chọn prompt phân tích AI (nằm ngoài form của trình soạn; id gắn lúc lưu)
  const stopImg = watchEncryptedImages(root);
  const CFG = { mode: isNew ? 'create' : 'edit', lessonId: id, parts: (item && item.parts) || {}, raw: (item && item.raw) || { mcq: '', tf: '', fill: '' }, authoringPrompt: cfg.authoringPrompt, allowedImageHosts: cfg.allowedImageHosts, audioUrl: (item && item.audioUrl) || '', allowedAudioHosts: cfg.allowedAudioHosts, maxOptions: cfg.maxOptions, tfScoring: (item && item.parts && item.parts.tf && item.parts.tf.scoring) || 'equal', tfMinStatements: cfg.tfMinStatements, tfMaxStatements: cfg.tfMaxStatements, tfThptqgStatements: cfg.tfThptqgStatements, defaults: cfg.defaults, durationLimits: cfg.durationLimits };
  const bridge = {
    save: async (body) => { try { await put(`/api/quizzes/${id}`, { ...body, promptId: picker.value() }, { retry: true }); } catch (e) { const err = new Error(e.message); err.errors = e.errors; throw err; } },
    done: () => { if (ctx.isCurrent()) ctx.go('/'); },     // chỉ quay về nếu người dùng chưa rời trang
    uploadImage: (blob, name) => uploadImage(new File([blob], name || 'anh', { type: blob.type })),
  };
  let dispose; whenConnected(root, () => { dispose = mountQuizEditor(CFG, bridge); });
  ctx.setCleanup(() => { stopImg(); if (dispose) dispose(); });
  return root;
}

// ───────────────────────── LÀM BÀI ─────────────────────────
function quizShuffleStorageKey() {
  try {
    const u = (JSON.parse(localStorage.getItem('utc.auth.v2') || '{}').user || {});
    return 'utc.quiz.shuffle.settings.v1:' + String(u.id || u._id || u.username || u.email || 'default');
  } catch { return 'utc.quiz.shuffle.settings.v1:default'; }
}

// ── Cài đặt xáo trộn: chia theo môn (giống /admin/quiz-shuffle của luyen-thi) ──
//   #/quiz-shuffle           → danh sách môn (mỗi môn một thẻ, có nút xoá xáo trộn của môn)
//   #/quiz-shuffle/<tên môn> → trang riêng của môn: bật cả môn / chọn bài, xoá xáo trộn của môn và của từng bài
async function loadShuffleState() {
  const ov = await get('/api/overview');
  const quizzes = (ov.items || []).filter((x) => x.type === 'quiz');
  const subjects = [...new Set(quizzes.map((x) => x.subject || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  const key = quizShuffleStorageKey();
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { settings = {}; }
  settings.allSubjects = Array.isArray(settings.allSubjects) ? settings.allSubjects : [];
  settings.lessonIds = Array.isArray(settings.lessonIds) ? settings.lessonIds.map(String) : [];
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(settings)); return true; } catch { toast('Không thể lưu cài đặt trong bộ nhớ trình duyệt.', 'err'); return false; } };
  const lessonsOf = (name) => quizzes.filter((x) => (x.subject || '') === name);
  // Trạng thái một môn: all = cả môn · some = một số bài · none = chưa bật
  const stateOf = (name) => {
    const list = lessonsOf(name);
    const whole = settings.allSubjects.includes(name);
    const own = list.filter((x) => settings.lessonIds.includes(String(x.id)));
    return { list, whole, own, status: whole ? 'all' : (own.length ? 'some' : 'none'), count: whole ? list.length : own.length };
  };
  // Xoá TOÀN BỘ xáo trộn của môn (cài cả môn + cài riêng từng bài của môn)
  const clearSubject = (name) => {
    const ids = lessonsOf(name).map((x) => String(x.id));
    settings.allSubjects = settings.allSubjects.filter((x) => x !== name);
    settings.lessonIds = settings.lessonIds.filter((id) => !ids.includes(id));
    return persist();
  };
  const clearLesson = (id) => { settings.lessonIds = settings.lessonIds.filter((x) => String(x) !== String(id)); return persist(); };
  return { quizzes, subjects, settings, persist, lessonsOf, stateOf, clearSubject, clearLesson };
}

const qsBadge = (status) => h('span', { class: 'qs-badge ' + status }, status === 'all' ? 'Xáo trộn cả môn' : status === 'some' ? 'Một số bài' : 'Chưa bật');
const qsTrash = (label, fn) => h('button', { class: 'btn small danger', type: 'button', onclick: fn }, label);

export async function quizShufflePage(ctx) {
  // Link cũ dạng #/quiz-shuffle?subject=<tên> → chuyển sang trang riêng của môn.
  const legacy = ctx.query.get('subject');
  if (legacy) { ctx.go('/quiz-shuffle/' + encodeURIComponent(legacy)); return h('div'); }

  const st = await loadShuffleState();
  const root = h('div', { class: 'qs' });
  const heading = h('div', { class: 'qs-head' },
    h('div', null,
      h('a', { class: 'qs-back', href: '#/' }, '← Bài của tôi'),
      h('h2', null, '🔀 Cài đặt xáo trộn'),
      h('p', null, 'Chọn một môn để bật / tắt xáo trộn cho cả môn hoặc từng bài trắc nghiệm.')));
  if (!st.subjects.length && !st.settings.allSubjects.length && !st.settings.lessonIds.length) {
    root.append(heading, h('div', { class: 'qs-empty' }, 'Chưa có bài trắc nghiệm nào để cài đặt xáo trộn.'));
    return root;
  }

  const holder = h('div');
  // Bỏ dấu tiếng Việt để gõ "toan" vẫn ra "Toán"
  const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  let q = (ctx.query.get('q') || '').trim();

  // Thanh tìm kiếm lấy từ trang /subjects của luyen-thi: ô có biểu tượng kính lúp + nút "Tìm" + "Xoá lọc"
  const searchInput = h('input', { type: 'search', name: 'q', class: 'qs-search-input', value: q, placeholder: 'Tìm môn học theo tên…', autocomplete: 'off', 'aria-label': 'Tìm môn học' });
  const searchIco = h('span', { class: 'qs-search-ico', 'aria-hidden': 'true' });
  searchIco.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
  const clearBtn = h('button', { class: 'btn', type: 'button' }, 'Xoá lọc');
  const searchForm = h('form', { class: 'qs-searchbar', role: 'search' },
    h('div', { class: 'qs-searchbox' }, searchIco, searchInput),
    h('button', { class: 'qs-search-go', type: 'submit' }, 'Tìm'),
    clearBtn);
  const applySearch = () => {
    q = searchInput.value.trim();
    clearBtn.hidden = !q;
    try { history.replaceState(null, '', '#/quiz-shuffle' + (q ? '?q=' + encodeURIComponent(q) : '')); } catch { /* bỏ qua */ }
    draw();
  };
  searchInput.addEventListener('input', applySearch);          // lọc ngay khi gõ
  searchForm.addEventListener('submit', (e) => { e.preventDefault(); applySearch(); });
  clearBtn.addEventListener('click', () => { searchInput.value = ''; applySearch(); searchInput.focus(); });
  clearBtn.hidden = !q;

  function draw() {
    const byId = new Map(st.quizzes.map((x) => [String(x.id), x]));
    const applied = st.subjects.filter((n) => st.stateOf(n).status !== 'none').length;
    const needle = fold(q);
    const cards = st.subjects.filter((n) => !needle || fold(n).includes(needle)).map((name) => {
      const s = st.stateOf(name);
      return h('div', { class: 'qs-card' + (s.status === 'none' ? '' : ' on') },
        h('a', { class: 'qs-card-main', href: '#/quiz-shuffle/' + encodeURIComponent(name) },
          h('div', { class: 'qs-card-top' }, h('span', { class: 'qs-ico' }, '🔀'), qsBadge(s.status)),
          h('h3', null, name),
          h('p', null, `${s.list.length} bài trắc nghiệm` + (s.status !== 'none' ? ` · ${s.count} bài đang xáo trộn` : ''))),
        h('div', { class: 'qs-card-foot' },
          h('a', { href: '#/quiz-shuffle/' + encodeURIComponent(name) }, 'Cài đặt →'),
          s.status !== 'none' ? qsTrash('🗑 Xoá xáo trộn môn', () => {
            if (!window.confirm(`Xoá toàn bộ xáo trộn của môn "${name}"?\nCả cài theo môn lẫn cài riêng từng bài đều được gỡ (không xoá môn hay bài).`)) return;
            if (st.clearSubject(name)) { toast('Đã xoá toàn bộ xáo trộn của môn.', 'ok'); draw(); }
          }) : null));
    });
    // Cài đặt còn sót: môn / bài đã bị xoá nhưng cài đặt vẫn còn
    const orphanSubjects = st.settings.allSubjects.filter((n) => !st.subjects.includes(n));
    const orphanLessons = st.settings.lessonIds.filter((id) => !byId.has(String(id)));
    const orphan = (orphanSubjects.length || orphanLessons.length) ? h('section', { class: 'qs-sec' },
      h('h3', null, '❓ Cài đặt còn sót'),
      h('p', { class: 'qs-sub' }, 'Môn / bài đã bị xoá nhưng cài xáo trộn vẫn còn.'),
      h('div', { class: 'qs-ap-group' }, h('div', { class: 'qs-ap-kids', style: 'border-top:0' },
        ...orphanSubjects.map((n) => h('div', { class: 'qs-ap-child', style: 'padding-left:14px' }, h('span', null, h('b', null, 'Môn ' + n), h('small', null, 'không còn bài trắc nghiệm')), qsTrash('🗑 Xoá cài của môn', () => { st.settings.allSubjects = st.settings.allSubjects.filter((x) => x !== n); if (st.persist()) { toast('Đã xoá cài xáo trộn của môn.', 'ok'); draw(); } }))),
        ...orphanLessons.map((id) => h('div', { class: 'qs-ap-child', style: 'padding-left:14px' }, h('span', null, h('b', null, 'Bài ' + String(id)), h('small', null, 'không tìm thấy')), qsTrash('🗑 Xoá cài của bài', () => { if (st.clearLesson(id)) { toast('Đã xoá cài xáo trộn của bài.', 'ok'); draw(); } })))))) : null;
    holder.replaceChildren(
      h('p', { class: 'qs-sub', style: 'margin:0' }, `${st.subjects.length} môn · ${applied} môn đang xáo trộn`),
      cards.length ? h('div', { class: 'qs-grid' }, ...cards) : h('div', { class: 'qs-empty' }, q ? `Không tìm thấy môn "${q}".` : 'Chưa có môn nào.'),
      orphan);
  }
  draw();
  root.append(heading, searchForm, holder);
  return root;
}

export async function quizShuffleSubjectPage(ctx, rawName) {
  let subject = rawName || '';
  try { subject = decodeURIComponent(subject); } catch { /* giữ nguyên */ }
  const st = await loadShuffleState();
  const { settings } = st;
  const root = h('div', { class: 'qs' });
  if (!st.subjects.includes(subject)) {
    root.append(h('div', { class: 'qs-head' }, h('div', null, h('a', { class: 'qs-back', href: '#/quiz-shuffle' }, '← Tất cả môn'), h('h2', null, '🔀 Cài đặt xáo trộn'))),
      h('div', { class: 'qs-empty' }, `Không tìm thấy môn "${subject}" (hoặc môn chưa có bài trắc nghiệm).`));
    return root;
  }
  const chosenIds = new Set(settings.lessonIds.map(String));
  let mode = settings.allSubjects.includes(subject) ? 'all' : 'selected';

  const heading = h('div', { class: 'qs-head' },
    h('div', null,
      h('a', { class: 'qs-back', href: '#/quiz-shuffle' }, '← Tất cả môn'),
      h('h2', null, '🔀 Xáo trộn · ' + subject),
      h('p', null, 'Bật xáo trộn cho cả môn hoặc chỉ những bài bạn chọn.')));

  // Đang áp dụng: môn là mục cha, bài là mục con — nút xoá cho môn và cho từng bài
  const appliedSec = h('section', { class: 'qs-sec' });
  function drawApplied() {
    const s = st.stateOf(subject);
    const ownIds = s.own.map((x) => String(x.id));
    const body = [h('h3', null, h('span', { class: 'qs-step' }, '✓'), 'Đang áp dụng')];
    if (s.status === 'none') {
      body.push(h('p', { class: 'qs-sub', style: 'margin:0' }, 'Môn này chưa được cài xáo trộn.'));
    } else {
      body.push(h('p', { class: 'qs-sub' }, 'Bấm xoá để bỏ xáo trộn (không xoá môn hay bài).'));
      const kids = [];
      s.list.forEach((x) => {
        const own = ownIds.includes(String(x.id));
        if (!s.whole && !own) return;
        kids.push(h('div', { class: 'qs-ap-child' + (own ? '' : ' qs-ap-inherit') },
          h('span', null, h('b', null, x.title), h('small', null, own ? 'cài riêng cho bài' : 'xáo trộn theo cài đặt của môn')),
          own ? qsTrash('🗑 Xoá xáo trộn của bài', () => {
            if (!window.confirm(`Xoá xáo trộn của bài "${x.title}"?`)) return;
            if (st.clearLesson(x.id)) { chosenIds.delete(String(x.id)); toast('Đã xoá xáo trộn của bài.', 'ok'); refresh(); }
          }) : null));
      });
      body.push(h('div', { class: 'qs-ap-group' },
        h('div', { class: 'qs-ap-parent' },
          h('span', null, h('b', null, '📚 ' + subject), h('small', null, s.whole ? `Xáo trộn toàn bộ môn · ${s.list.length} bài` : `Xáo trộn một số bài · ${s.count} bài`)),
          qsTrash('🗑 Xoá xáo trộn của môn', () => {
            if (!window.confirm(`Xoá toàn bộ xáo trộn của môn "${subject}"?\nCác bài sẽ về thứ tự ban đầu (cả cài theo môn lẫn cài riêng từng bài).`)) return;
            if (st.clearSubject(subject)) { st.lessonsOf(subject).forEach((x) => chosenIds.delete(String(x.id))); toast('Đã xoá toàn bộ xáo trộn của môn.', 'ok'); refresh(); }
          })),
        kids.length ? h('div', { class: 'qs-ap-kids' }, ...kids) : null));
    }
    appliedSec.replaceChildren(...body);
  }

  // 1 + 2. Phạm vi & danh sách bài
  const body = h('section', { class: 'qs-sec' });
  const save = h('button', { class: 'btn primary', type: 'button' }, '💾 Lưu cài đặt');
  const status = h('span', { class: 'qs-status' });
  const list = st.lessonsOf(subject);

  const draw = () => {
    const counter = h('span', { class: 'qs-count' });
    const refreshCount = () => { counter.textContent = mode === 'all' ? `Tất cả ${list.length} bài` : `Đã chọn ${list.filter((x) => chosenIds.has(String(x.id))).length}/${list.length} bài`; };
    const opt = (value, title, desc) => {
      const input = h('input', { type: 'radio', name: 'shuffleMode', value, checked: mode === value });
      const el = h('label', { class: 'qs-opt' + (mode === value ? ' on' : '') }, input, h('span', null, h('b', null, title), h('small', null, desc)));
      input.addEventListener('change', () => { mode = value; draw(); });
      return el;
    };
    const opts = h('div', { class: 'qs-opts' },
      opt('all', 'Xáo trộn toàn bộ môn', 'Tự động áp dụng cho tất cả bài trắc nghiệm hiện có và bài trắc nghiệm mới của môn này.'),
      opt('selected', 'Chỉ xáo trộn bài được chọn', 'Chọn một hoặc nhiều bài bên dưới; các bài không chọn giữ thứ tự ban đầu.'));
    const rows = h('div', { class: 'qs-list' + (mode === 'all' ? ' off' : '') });
    list.forEach((item) => {
      const cb = h('input', { type: 'checkbox', 'data-quiz-id': item.id, checked: chosenIds.has(String(item.id)), disabled: mode === 'all' });
      cb.addEventListener('change', () => { if (cb.checked) chosenIds.add(String(item.id)); else chosenIds.delete(String(item.id)); refreshCount(); });
      rows.append(h('label', { class: 'qs-row' }, cb, h('span', null, h('b', null, item.title), h('small', null, `${item.size || 0} câu hỏi`))));
    });
    const setAll = (on) => { rows.querySelectorAll('input[data-quiz-id]').forEach((x) => { x.checked = on; if (on) chosenIds.add(String(x.dataset.quizId)); else chosenIds.delete(String(x.dataset.quizId)); }); refreshCount(); };
    const tools = h('div', { class: 'qs-tools' },
      h('button', { class: 'btn small', type: 'button', disabled: mode === 'all' || !list.length, onclick: () => setAll(true) }, 'Chọn tất cả'),
      h('button', { class: 'btn small', type: 'button', disabled: mode === 'all' || !list.length, onclick: () => setAll(false) }, 'Bỏ chọn'));
    refreshCount();
    status.textContent = '';
    body.replaceChildren(
      h('h3', null, h('span', { class: 'qs-step' }, '1'), 'Phạm vi xáo trộn'),
      h('p', { class: 'qs-sub' }, `${list.length} bài trắc nghiệm trong môn này`),
      opts,
      h('h3', { style: 'margin-top:22px' }, h('span', { class: 'qs-step' }, '2'), 'Chọn bài trắc nghiệm'),
      h('div', { class: 'qs-listhead' }, counter, tools),
      list.length ? rows : h('div', { class: 'qs-empty' }, 'Môn này chưa có bài trắc nghiệm.'),
      h('p', { class: 'qs-hint' }, 'Khi bật xáo trộn: Phần 1 đảo câu và thứ tự đáp án; Phần 2 đảo câu và thứ tự các ý a, b, c, d…; Phần 3 đảo câu. Đáp án đúng, điểm và giải thích vẫn được giữ nguyên; câu hỏi chùm vẫn đi liền nhau.'),
      h('div', { class: 'qs-actions' }, save, h('a', { class: 'btn', href: '#/quiz-shuffle' }, 'Quay lại danh sách môn'), status));
  };
  const refresh = () => { mode = settings.allSubjects.includes(subject) ? 'all' : 'selected'; draw(); drawApplied(); };

  save.addEventListener('click', () => {
    const ids = list.map((x) => String(x.id));
    settings.allSubjects = settings.allSubjects.filter((x) => x !== subject);
    settings.lessonIds = settings.lessonIds.filter((x) => !ids.includes(String(x)));
    if (mode === 'all') {
      settings.allSubjects.push(subject);
      ids.forEach((id) => chosenIds.delete(id));
    } else {
      ids.forEach((id) => { if (chosenIds.has(id)) settings.lessonIds.push(id); });
    }
    settings.allSubjects = [...new Set(settings.allSubjects)];
    settings.lessonIds = [...new Set(settings.lessonIds.map(String))];
    if (st.persist()) { draw(); drawApplied(); status.textContent = '✓ Đã lưu'; toast('Đã lưu cài đặt xáo trộn.', 'ok'); }
  });
  drawApplied();
  draw();
  root.append(heading, appliedSec, body);
  return root;
}

/** Bỏ đáp án + giải thích khỏi đề trước khi giao cho màn hình làm bài (chuyển từ toStudentView của bản cũ). */
function toStudentView(item) {
  const out = { maxScore: item.maxScore, parts: {} };
  if (item.audioUrl) out.audioUrl = item.audioUrl;
  for (const k of ['mcq', 'tf', 'fill']) {
    const p = item.parts && item.parts[k]; if (!p || !p.questions || !p.questions.length) continue;
    out.parts[k] = { pointsPerQuestion: p.pointsPerQuestion, questions: p.questions.map((q) => {
      const v = { id: q.id, text: q.text, image: q.image || null };
      if (k === 'mcq') { v.options = (q.options || []).map((o) => ({ key: o.key, text: o.text })); v.multi = !!q.multi; }
      if (k === 'tf') v.statements = (q.statements || []).map((st) => ({ id: st.id, text: st.text }));
      v.clusterId = k === 'tf' ? undefined : (q.clusterId || null);
      return v;
    }) };
    if (k === 'tf') out.parts[k].scoring = p.scoring || 'equal';
    if (k === 'fill') out.parts[k].note = p.note || '';
    if (k !== 'tf' && p.clusters && p.clusters.length) out.parts[k].clusters = p.clusters.map((c) => ({ id: c.id, from: c.from, to: c.to, text: c.text || '', image: c.image || null, questionIds: c.questionIds || [] }));
  }
  return out;
}

const shuffled = (list) => {
  const original = [...list], a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.length > 1 && a.every((v, i) => v === original[i])) [a[0], a[1]] = [a[1], a[0]];
  return a;
};
const validOrder = (list, ids, getId) => Array.isArray(ids) && ids.length === list.length &&
  new Set(ids.map(String)).size === list.length && ids.every((id) => list.some((x) => String(getId(x)) === String(id)));
const byOrder = (list, ids, getId) => {
  if (!validOrder(list, ids, getId)) return shuffled(list);
  const map = new Map(list.map((x) => [String(getId(x)), x]));
  return ids.map((id) => map.get(String(id)));
};
/** Xáo riêng trong từng phần; câu hỏi chùm giữ thành khối. ID gốc vẫn giữ để chấm đúng. */
function shuffleParts(view, orderMap) {
  const order = orderMap || {};
  order.options = order.options || {};
  order.statements = order.statements || {};
  for (const k of Object.keys(view.parts)) {
    const p = view.parts[k], original = p.questions.slice();
    if (validOrder(original, order[k], (q) => q.id)) p.questions = byOrder(original, order[k], (q) => q.id);
    else {
      const units = []; let last = null;
      for (const q of original) {
        if (q.clusterId && last && last[0].clusterId === q.clusterId) last.push(q);
        else { last = [q]; units.push(last); }
      }
      p.questions = shuffled(units).flatMap((unit) => unit.length > 1 ? shuffled(unit) : unit);
    }
    order[k] = p.questions.map((q) => q.id);
    for (const q of p.questions) {
      if (k === 'mcq') {
        q.options = byOrder(q.options || [], order.options[q.id], (o) => o.key);
        order.options[q.id] = q.options.map((o) => o.key);
      } else if (k === 'tf') {
        q.statements = byOrder(q.statements || [], order.statements[q.id], (st) => st.id);
        order.statements[q.id] = q.statements.map((st) => st.id);
      }
    }
  }
  return order;
}

function takeHtml(item, view, cfg) {
  const PART_KEYS = ['mcq', 'tf', 'fill'].filter((k) => view.parts[k]);
  const total = PART_KEYS.reduce((n, k) => n + view.parts[k].questions.length, 0);
  const untimed = item.duration === null, duration = untimed ? null : (item.duration || 20), maxScore = item.maxScore || 10;
  const subjectName = item.subject || '';
  const audioUrl = /^https:\/\//.test(view.audioUrl || '') ? view.audioUrl : '';
  const who = esc(cfg.studentName);
  if (!PART_KEYS.length) return '<div class="exam-page"><div class="lock-msg show">Bài trắc nghiệm này chưa có câu hỏi nào.</div></div>';
  return `
  <div class="quiz-pre"><a href="${cfg.backHref || '#/'}" class="quiz-back">${cfg.backText || '← Quay lại bài của tôi'}</a></div>
  <div class="exam-page qx-pending">
    <div class="qx-start" id="qxStart"><div class="qx-start-card"><span class="qx-kicker">BÀI TRẮC NGHIỆM</span><h2>${esc(item.title)}</h2>${subjectName ? `<p class="qx-sub">${esc(subjectName)}</p>` : ''}
      <div class="qx-facts"><div><strong>${total}</strong><span>câu hỏi</span></div><div>${untimed ? '<strong>∞</strong><span>không giới hạn</span>' : `<strong>${duration}</strong><span>phút</span>`}</div><div><strong>${esc(maxScore)}</strong><span>thang điểm</span></div></div>
      <ul class="qx-rules"><li>Câu hỏi chỉ hiện sau khi bạn bấm nút bên dưới.</li><li>Đồng hồ đếm ngược bắt đầu chạy ngay khi bấm.</li><li>Hết giờ chuông sẽ reo, hãy nộp bài trước khi hết giờ.</li><li>Không tải lại trang khi đang làm bài.</li>${audioUrl ? '<li>🎧 Bài có phần nghe — audio sẽ tự phát ngay khi bạn bấm bắt đầu, hãy chuẩn bị tai nghe / loa trước.</li>' : ''}</ul>
      <button type="button" id="qxStartBtn" class="qx-start-btn">${cfg.resume ? '▶ TIẾP TỤC LÀM BÀI' : '▶ BẮT ĐẦU LÀM BÀI'}</button></div></div>
    <div id="audioBar" class="audio-bar locked"><div class="audio-bar-icon">🔊</div><div class="audio-bar-info"><div class="title">Chuông báo hết giờ<span id="audioBadge" class="audio-badge">🔒 Đang khoá</span></div><div class="desc">Chỉ tự động reo lặp khi đồng hồ về 00:00 — tự tắt khi bạn nộp bài.</div></div>
      <audio id="timeUpAudio" controls preload="auto" src="musics/iphone-17-pro-max.mp3">Trình duyệt của bạn không hỗ trợ thẻ audio.</audio></div>
    ${historyBtnHtml(cfg.historyHref, cfg.historyOwner)}
    <div id="lockMessage" class="lock-msg"></div>
    <section class="exam-bar"><div class="student-info"><strong>${who}</strong><span>Môn: ${esc(subjectName || '—')}</span><span>Bài: ${esc(item.title)}</span></div>
      <div class="exam-status"><div id="timerWrap" class="timer-wrap"><span class="timer-icon">◷</span><span id="timer">${untimed ? 'Không đếm giờ' : String(duration).padStart(2, '0') + ':00'}</span></div><span id="connectionDot" class="connection-dot"></span><span id="statusText" class="connection-text">Đang làm bài</span>
      <button type="button" class="submit-top" id="submitTop">NỘP BÀI</button><button type="button" class="fullscreen-btn" id="fullscreenBtn" title="Toàn màn hình">⛶</button></div></section>
    ${audioUrl ? `<section class="listen-bar" id="listenBar"><div class="listen-head"><span class="listen-icon">🎧</span><div><strong>Bài nghe</strong><small>Audio tự phát khi bắt đầu — có thể tạm dừng, không tua được cho tới khi nộp bài.</small></div></div><audio id="quizAudio" controls preload="metadata" controlsList="nodownload noplaybackrate" src="${esc(audioUrl)}">Trình duyệt của bạn không hỗ trợ thẻ audio.</audio><div id="listenMsg" class="listen-msg" hidden></div></section>` : ''}
    <div class="toolbar" id="toolbar"><button type="button" class="tool-btn" id="prevBtn">← Câu trước</button><button type="button" class="tool-btn primary" id="nextBtn">Câu tiếp theo →</button>
      <div class="progress-info"><span>Số câu đã trả lời:</span><strong id="answeredCount">0</strong><span>/ ${total}</span></div><span id="saveHint" class="save-hint"></span><button type="button" class="tool-btn restart" id="restartBtn" title="Khôi phục lại thời gian và làm lại từ đầu">↻ Làm lại bài</button><button type="button" class="tool-btn save" id="saveBtn" style="margin-left:0">Lưu nháp</button></div>
    <main class="exam-content" id="examContent">
      <aside class="chapter-panel"><div class="panel-heading"><span>${esc(item.title)}</span><small>${esc((subjectName ? subjectName.toUpperCase() + ' • ' : '') + total + ' CÂU • ' + (untimed ? 'KHÔNG ĐẾM GIỜ' : duration + ' PHÚT') + ' • THANG ' + maxScore)}</small></div>
        <div class="chapter-summary"><h3>Cấu trúc đề</h3>${PART_KEYS.map((k, i) => `<div class="summary-item"><span>0${i + 1}</span><p>${PART_TITLES[k]}<small>${view.parts[k].questions.length} câu${view.parts[k].pointsPerQuestion ? ' • ' + view.parts[k].pointsPerQuestion + ' điểm/câu' : ''}</small></p></div>`).join('')}</div>
        ${item.contentHtml ? `<div class="lesson-desc">${item.contentHtml}</div>` : ''}
        <div class="exam-note"><h3>Hướng dẫn</h3><ul>${untimed ? '<li>Bài này <b>không đếm giờ</b>: bạn làm bài không giới hạn thời gian, nộp khi nào xong thì bấm "NỘP BÀI".</li>' : `<li>Thời gian làm bài: ${duration} phút (đồng hồ đếm ngược ở góc trên).</li>`}<li>Câu có ô vuông: chọn <b>tất cả</b> đáp án đúng. Câu có ô tròn: chọn <b>một</b> đáp án.</li><li>Chuyển câu bằng nút, phím ← → hoặc bấm số câu phía dưới.</li><li>Hết giờ chuông sẽ reo lặp cho tới khi bạn nộp bài.</li><li>Sau khi nộp, hệ thống hiện đáp án, giải thích; phân tích AI ở trang bài nộp.</li><li>Điểm quy đổi theo thang ${esc(maxScore)}.</li></ul></div>
        <div class="left-progress"><div class="progress-title"><span>TIẾN ĐỘ</span><b id="progressPercent">0%</b></div><div class="progress-track"><div class="progress-fill" id="progressFill"></div></div></div></aside>
      <section class="question-panel"><div class="question-top"><div><span class="question-label">CÂU HỎI</span><strong id="questionNumber">1 / ${total}</strong></div><button type="button" class="flag-btn" id="flagBtn">⚑ Đánh dấu</button></div><div id="questionContainer"></div></section></main>
    <section class="question-nav" id="questionNav"><div class="nav-title"><strong>DANH SÁCH CÂU HỎI</strong><span>● Đã trả lời &nbsp;&nbsp; ○ Chưa trả lời &nbsp;&nbsp; ⚑ Đánh dấu</span></div><div class="question-numbers" id="questionNumbers"></div></section>
    <section class="submit-area" id="submitArea"><div><h3>Đã hoàn thành bài?</h3><p>Kiểm tra lại các câu chưa trả lời trước khi nộp.</p></div><button type="button" class="submit-main" id="submitMain">NỘP BÀI & XEM KẾT QUẢ</button></section>
    <section class="result-section hidden" id="resultSection"><div class="result-header"><div><span class="result-kicker">KẾT QUẢ BÀI LÀM</span><h2>${esc(item.title)}</h2></div><div class="score-box"><span>ĐIỂM</span><strong id="scoreValue">0</strong><small id="scoreMax">/ ${esc(maxScore)}</small></div></div>
      <div class="result-stats"><div class="stat correct"><span>Đúng</span><strong id="correctCount">0</strong></div><div class="stat wrong"><span>Sai</span><strong id="wrongCount">0</strong></div><div class="stat unanswered"><span>Chưa trả lời</span><strong id="unansweredCount">0</strong></div><div class="stat percent"><span>Tỷ lệ đúng</span><strong id="resultPercent">0%</strong></div></div>
      <div class="parts-breakdown" id="partsBreakdown"></div><div class="result-message" id="resultMessage"></div>
      <div class="review-heading"><h3>ĐÁP ÁN & GIẢI THÍCH</h3><p>Đáp án đúng được tô xanh; đáp án bạn chọn sai được tô đỏ.</p></div><div class="review-list" id="reviewList"></div>
      <button type="button" class="retry-btn" id="retryBtn">LÀM LẠI BÀI</button></section>
  </div>
  <style>
    .exam-page.qx-pending > *:not(.qx-start) { display: none !important; } .qx-start { display: flex; justify-content: center; padding: 32px 16px; }
    .qx-start-card { width: 100%; max-width: 560px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px 28px; text-align: center; box-shadow: 0 8px 30px rgba(15, 23, 42, .08); }
    .qx-kicker { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: #2563eb; margin-bottom: 8px; } .qx-start-card h2 { margin: 0 0 4px; font-size: 24px; color: #0f172a; } .qx-sub { margin: 0 0 20px; color: #64748b; }
    .qx-facts { display: flex; gap: 12px; justify-content: center; margin: 20px 0; } .qx-facts > div { flex: 1; background: #f1f5f9; border-radius: 12px; padding: 14px 8px; }
    .qx-facts strong { display: block; font-size: 28px; color: #0f172a; line-height: 1.1; } .qx-facts span { font-size: 13px; color: #64748b; }
    .qx-rules { text-align: left; margin: 0 0 24px; padding-left: 20px; color: #334155; line-height: 1.7; font-size: 14px; }
    .qx-start-btn { width: 100%; padding: 14px 20px; border: 0; border-radius: 12px; background: #2563eb; color: #fff; font-size: 17px; font-weight: 700; cursor: pointer; } .qx-start-btn:hover { background: #1d4ed8; }
    .quiz-pre { width: min(1500px, calc(100% - 28px)); margin: 12px auto -4px; } .quiz-back { color: #64748b; font-size: 14px; }
    .listen-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 16px; margin: 12px 0; }
    .listen-head { display: flex; align-items: center; gap: 10px; min-width: 180px; } .listen-head small { display: block; color: #64748b; font-size: 12px; } .listen-icon { font-size: 24px; }
    .listen-bar audio { flex: 1 1 280px; min-width: 0; max-width: 100%; } .listen-msg { flex-basis: 100%; color: #b91c1c; font-size: 13px; } .listen-msg[hidden] { display: none; }
    .cluster-box { margin: 14px 0; padding: 14px 16px; background: #fffbeb; border: 1px solid #fcd34d; border-left: 4px solid #f59e0b; border-radius: 10px; }
    .cluster-label { font-size: 12px; font-weight: 700; letter-spacing: .04em; color: #b45309; margin-bottom: 8px; text-transform: uppercase; } .cluster-text { color: #1e293b; line-height: 1.7; white-space: pre-line; }
    .cluster-text b, .cluster-text strong { font-weight: 700; } .cluster-text ul, .cluster-text ol { margin: 6px 0 6px 20px; white-space: normal; } .cluster-image { display: block; max-width: 100%; max-height: 360px; margin-top: 10px; border-radius: 8px; }
  </style>`;
}

/** opts.shareId + opts.item: làm bài được chia sẻ (id = shareId) — nộp qua /api/shares/:id/submissions, đề đã bị bỏ đáp án. */
export async function quizPracticePage(ctx, id, opts = {}) {
  const shared = opts.shareId || null;
  if (shared) imageCtx.share = shared;
  if (opts.item && opts.item.kind === 'ielts') return ieltsPracticePage(ctx, id, { ...opts, shareId: shared });
  if (!opts.item && !shared) { const first = await get(`/api/quizzes/${id}`); if (first.item.kind === 'ielts') return ieltsPracticePage(ctx, id, { item: first.item }); opts = { ...opts, item: first.item }; }
  const [{ item }, sess] = await Promise.all([opts.item ? { item: opts.item } : get(`/api/quizzes/${id}`), Promise.resolve(JSON.parse(localStorage.getItem('utc.auth.v2') || '{}'))]);
  const key = `utc.quizorder.${id}.${item.updatedAt}`;
  const view = toStudentView(item);
  let order = null; try { order = JSON.parse(localStorage.getItem(key)); } catch { order = null; }
  const draftRaw = (() => { try { return JSON.parse(localStorage.getItem('quiz-draft:' + id) || 'null'); } catch { return null; } })();
  if (!draftRaw) order = null;                                   // lượt mới → xáo lại
  let shuffleSettings = {};
  try { shuffleSettings = JSON.parse(localStorage.getItem(quizShuffleStorageKey()) || '{}') || {}; } catch { shuffleSettings = {}; }
  const shuffleEnabled = item.shuffle === true || (Array.isArray(shuffleSettings.allSubjects) && shuffleSettings.allSubjects.includes(item.subject || '')) ||
    (Array.isArray(shuffleSettings.lessonIds) && shuffleSettings.lessonIds.map(String).includes(String(id)));
  if (shuffleEnabled) { order = shuffleParts(view, order); try { localStorage.setItem(key, JSON.stringify(order)); } catch { /* bỏ qua */ } }
  const user = (sess.user || {});
  const root = h('div'); root.innerHTML = takeHtml(item, view, { studentName: (user.displayName || user.username || 'THÍ SINH').toUpperCase(), resume: !!(draftRaw && draftRaw.endAt && Date.now() < draftRaw.endAt + 30 * 60 * 1000), historyHref: historyTarget({ type: 'quiz', id, shareId: shared, ownShareId: item.shareId }), historyOwner: shared ? !!opts.isOwner : !!item.shareId, ...(shared ? { backHref: `#/s/${shared}`, backText: '← Về trang bài chia sẻ (lịch sử & biểu đồ điểm)' } : {}) });
  const stopImg = watchEncryptedImages(root);
  const CFG = { lessonId: id, title: item.title, duration: item.duration === null ? null : (item.duration || 20), maxScore: item.maxScore, readOnly: false, shuffle: shuffleEnabled, parts: view.parts, audioUrl: view.audioUrl || '', alarmSrc: 'musics/iphone-17-pro-max.mp3' };
  let dispose = null, started = false;
  const subId = (() => { const k = 'utc.quizsub.' + id; let v = localStorage.getItem(k); if (!v || !draftRaw) { v = newId(); localStorage.setItem(k, v); } return v; })();
  const startedAt = new Date().toISOString();
  const bridge = {
    submit: async (answers, notes) => {
      const body = { answers, startedAt, durationSec: (Date.now() - new Date(startedAt)) / 1000, ...(notes && notes.length ? { notes } : {}) };
      const r = shared ? await put(`/api/shares/${shared}/submissions/${subId}`, body, { retry: true }) : await put(`/api/submissions/${subId}`, { itemType: 'quiz', itemId: id, ...body }, { retry: true });
      const sub = r.submission; const expl = {};
      for (const k of ['mcq', 'tf', 'fill']) for (const q of ((sub.snapshot.parts[k] || {}).questions || [])) { expl[q.id] = q.explanationHtml || null; (q.statements || []).forEach((st) => { expl[st.id] = st.explanationHtml || null; }); }
      const result = { ...sub.result, items: sub.result.items.map((it) => ({ ...it, explanationHtml: expl[it.id] || null })) };
      try { localStorage.removeItem(key); localStorage.removeItem('utc.quizsub.' + id); } catch { /* bỏ qua */ }
      return { success: true, submissionId: sub.id, status: 'committed', syncStatus: 'committed', result };
    },
    retry: () => { if (!ctx.isCurrent()) return; try { localStorage.removeItem(key); localStorage.removeItem('quiz-draft:' + id); localStorage.removeItem('utc.quizsub.' + id); } catch { /* bỏ qua */ } ctx.go('/'); setTimeout(() => ctx.go(shared ? `/s/${shared}/play` : `/quiz/${id}`), 30); },
  };
  whenConnected(root, () => {
    const btn = root.querySelector('#qxStartBtn'), page = root.querySelector('.exam-page'); if (!btn) return;
    btn.addEventListener('click', async () => {
      if (started) return; started = true; btn.disabled = true; btn.textContent = 'Đang tải đề…';
      const start = root.querySelector('#qxStart'); page.classList.remove('qx-pending'); if (start) start.style.display = 'none';
      const listen = root.querySelector('#quizAudio');
      if (listen) {                                                  // phải gọi play() ngay trong cú click (Safari/iOS)
        try { const pr = listen.play(); if (pr && pr.catch) pr.catch(() => { const m = root.querySelector('#listenMsg'); if (m && listen.error == null) { m.textContent = 'Trình duyệt chặn tự phát — bấm ▶ ở thanh Bài nghe để nghe.'; m.hidden = false; listen.addEventListener('playing', () => { m.hidden = true; }, { once: true }); } }); } catch { /* bỏ qua */ }
        try { await loadScript('legacy/quizAudioLock.js'); } catch { /* bỏ qua */ }
      }
      dispose = mountQuizTake(CFG, bridge); if (start) start.remove(); window.scrollTo(0, 0);
    });
  });
  ctx.setCleanup(() => { stopImg(); if (dispose) dispose(); });
  return root;
}
