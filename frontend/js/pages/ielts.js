import { get, put, post, uploadImage, newId, imageUrl, imageCtx } from '../api.js';
import { h, toast } from '../ui.js';
import { aiTitle, pickerAttrs, enhancePickers, modelSelect } from '../aiName.js';
import { promptPicker } from './prompts.js';
import { mountIeltsEditor } from '../../legacy/ieltsEditor.js';
import { mountIeltsTake } from '../../legacy/ieltsTake.js';
import { uploadAudio, loadAudio, lockAudio } from '../../legacy/ieltsAudio.js';
import { historyBtnHtml, historyTarget } from '../historyBtn.js';
import { renderIeltsResult, showIeltsScore } from '../../legacy/ieltsResult.js';
import { renderIeltsReview } from '../../legacy/ieltsReview.js';

/* Bài thi IELTS (Listening / Reading / Writing; Speaking đang bảo trì) — chuyển từ bản luyen-thi-cntt-utc-mnha:
   views/admin/ielts-form.pug + public/js/ieltsEditor.js (tạo), views/student/ielts-lesson.pug + ieltsTake.js (làm), ieltsResult.js (kết quả).
   Markup / CSS / logic giữ nguyên; chỉ thay chỗ gọi máy chủ bằng "host" tới API của bản này (xem legacy/ielts*.js). */

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const LOGO = 'img/ielts-logo.png';
const whenConnected = (root, fn) => { let n = 0; (function tick() { if (root.isConnected) fn(); else if (n++ < 200) requestAnimationFrame(tick); })(); };

// ───────────────────────── TẠO / SỬA ─────────────────────────
function editorHtml({ isEdit, subjects, submissionCount }) {
  return `
  <div class="qf">
    <div class="qf-top">
      <a href="#/" class="qf-back">← Bài của tôi</a>
      <div style="display:flex;align-items:center;gap:14px"><img src="${LOGO}" alt="IELTS" style="height:44px"><h1 style="margin:0">${isEdit ? 'Sửa bài IELTS' : 'Tạo bài IELTS'}</h1></div>
      <p>Thêm lần lượt các kỹ năng (Listening / Reading / Writing / Speaking) → trong mỗi kỹ năng thêm Part / Passage → thêm từng DẠNG BÀI (số câu không giới hạn). Điểm nhập được dạng thập phân (6.788) hoặc phân số (7/8) để không bị lệch số.</p>
    </div>
    ${isEdit && submissionCount ? `<div class="qf-alert warn">⚠️ Đã có ${submissionCount} bài nộp — các bài đó giữ nguyên đề cũ (đã lưu snapshot).</div>` : ''}
    <div id="ieErrors" class="qf-alert err" hidden></div>
    <div id="ieOk" class="qf-alert ok" hidden></div>

    <section class="qf-card">
      <h2>1. Thông tin chung</h2>
      <div class="qf-grid">
        <div class="qf-field"><label for="fSubject">Môn học</label>
          <input id="fSubject" type="text" maxlength="80" list="ieSubjects" placeholder="VD: Tiếng Anh" autocomplete="off"><datalist id="ieSubjects">${subjects.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></div>
        <div class="qf-field"><label for="fTitle">Tiêu đề bài</label><input id="fTitle" type="text" maxlength="200" placeholder="PRE-IELTS — Đề cương 1"></div>
        <div class="qf-field"><label for="fMax">Thang điểm cả bài</label>
          <input id="fMax" type="text" inputmode="decimal" autocomplete="off" placeholder="10 hoặc 7/8"><small id="fMaxHint">Điểm cả bài = tổng điểm các kỹ năng quy về thang này (tính bằng phân số chính xác).</small></div>
        <div class="qf-field"><label>⏱ Thời gian làm bài</label>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:6px">
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="fTimerMode" value="shared" checked><span>Đếm giờ chung cả bài <small>(mặc định)</small></span></label>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="fTimerMode" value="section"><span>Đếm giờ riêng từng phần (A, B, C…) — nhập số phút ở từng kỹ năng bên dưới</span></label>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="fTimerMode" value="untimed"><span>Không đếm giờ</span></label></div>
          <input id="fDuration" type="number" min="1" max="600" step="1"><small id="fTimerHint">Thời gian chung cho cả bài. Ở phần Writing đồng hồ tạm dừng cho tới khi kết nối được AI.</small></div>
      </div>
      <div class="qf-field"><label for="fDesc">Mô tả / hướng dẫn chung (tuỳ chọn, HTML ngắn)</label><textarea id="fDesc" rows="2"></textarea></div>
      <div class="qf-field"><label>Nạp nhanh</label><div><button type="button" id="btnSample" class="qf-btn">📄 Nạp đề mẫu: Đề cương 1 (PRE-IELTS)</button></div></div>
    </section>

    <section class="qf-card">
      <h2>2. Các kỹ năng (làm theo đúng thứ tự bên dưới)</h2>
      <div id="ieSections"></div>
      <div class="ie-addbar"><span>Thêm kỹ năng:</span>
        <button type="button" class="qf-btn" data-addskill="listening">＋ Listening</button>
        <button type="button" class="qf-btn" data-addskill="reading">＋ Reading</button>
        <button type="button" class="qf-btn" data-addskill="writing">＋ Writing</button>
        <button type="button" class="qf-btn" data-addskill="speaking">＋ Speaking</button></div>
      <small>Writing do AI chấm theo prompt chấm tự luận của bạn (chọn ở trên cùng). Speaking hiện đang bảo trì với người làm (câu hỏi vẫn lưu được).</small>
    </section>

    <section class="qf-card">
      <h2>Dán lệnh từ AI (Listening / Reading / Writing)</h2>
      <p class="ie-hint">Chọn kỹ năng → bấm "Sao chép prompt" → dán vào ChatGPT / Gemini kèm nội dung đề (text hoặc ảnh) → dán kết quả JSON bên dưới → "Thêm vào đề". Có thể dán lần lượt từng kỹ năng. Speaking đang bảo trì nên chưa có prompt.</p>
      <div class="ie-row"><label>Kỹ năng <select id="ieAiSkill"><option value="listening">A. Listening</option><option value="reading">B. Reading</option><option value="writing">C. Writing</option></select></label>
        <button type="button" id="ieCopyPrompt" class="qf-btn">📋 Sao chép prompt</button></div>
      <textarea id="iePrompt" rows="8" readonly class="ie-bulk"></textarea>
      <label for="iePaste" style="font-weight:700;display:block;margin-top:10px">Kết quả JSON từ AI</label>
      <textarea id="iePaste" rows="8" class="ie-bulk" placeholder='{"skill":"listening","title":"A. LISTENING","parts":[…]}'></textarea>
      <div class="ie-row"><button type="button" id="ieImport" class="qf-btn primary">➕ Thêm vào đề</button>
        <label style="flex-direction:row;align-items:center;gap:6px;font-weight:600"><input type="checkbox" id="ieReplace"><span>Thay kỹ năng cùng loại đã có (thay vì thêm mới)</span></label></div>
    </section>

    <div class="qf-save"><span id="ieSummary" class="qf-msg">Chưa có kỹ năng nào</span><button type="button" id="btnSave" class="qf-btn primary big">${isEdit ? '💾 Lưu thay đổi' : '💾 Tạo bài IELTS'}</button></div>
  </div>`;
}

export async function ieltsEditorPage(ctx, id) {
  const isNew = !id; id = id || newId();
  const [ov, itemR, subsR] = await Promise.all([
    get('/api/overview').catch(() => ({ subjects: [] })),
    isNew ? null : get(`/api/quizzes/${id}`),
    isNew ? null : get(`/api/submissions?itemId=${id}`).catch(() => ({ submissions: [] })),
  ]);
  const item = itemR ? itemR.item : null;
  if (item && item.kind !== 'ielts') { ctx.go(`/quiz/${id}/edit`); return h('div'); }
  const picker = await promptPicker('essay', item && item.promptId);
  const root = h('div'); root.innerHTML = editorHtml({ isEdit: !isNew, subjects: ov.subjects || [], submissionCount: subsR ? subsR.submissions.length : 0 });
  root.prepend(h('div', { class: 'card' }, picker.el));
  const D = { title: item ? item.title : '', subject: item ? item.subject || '' : '', duration: item ? (item.duration === null ? null : item.duration || 60) : 60, quiz: item ? { ...item.editable, contentHtml: item.contentHtml || '' } : null };
  const host = {
    sampleUrl: 'data/ielts-de-cuong-1.json',
    uploadImage: async (file) => { const r = await uploadImage(file); return typeof r === 'string' ? r : r.id; },
    uploadAudio, loadAudio,
    save: async (body) => { try { await put(`/api/quizzes/${id}`, { ...body, promptId: picker.value() }, { retry: true }); } catch (e) { const err = new Error(e.message); err.errors = e.errors; throw err; } },
    done: () => { if (ctx.isCurrent()) ctx.go('/'); },
  };
  let dispose; whenConnected(root, () => { dispose = mountIeltsEditor(root, D, host); });
  ctx.setCleanup(() => { if (dispose) dispose(); });
  return root;
}

// ───────────────────────── LÀM BÀI ─────────────────────────
function takeHtml(item, view, hist) {
  const secs = view.sections || []; let totalQ = 0;
  secs.forEach((s) => (s.parts || []).forEach((p) => p.groups.forEach((g) => { totalQ += g.questions.length; })));
  const untimed = item.duration === null, duration = untimed ? null : (item.duration || 20);
  const perSec = !untimed && view.timerMode === 'section';
  const timedSecs = secs.filter((s) => s.duration);
  const timeFact = untimed ? '<strong>∞</strong><span>không giới hạn</span>' : perSec ? `<strong>${duration}</strong><span>phút (riêng từng phần)</span>` : `<strong>${duration}</strong><span>phút</span>`;
  const timeRule = perSec ? `<li>Mỗi phần có đồng hồ RIÊNG (${timedSecs.map((s) => `${esc(String(s.title || s.skill).replace(/^[A-H]\s*[.)]\s*/, ''))}: ${s.duration} phút`).join(' • ')}). Đồng hồ của phần nào chỉ chạy khi bạn đang ở phần đó; hết giờ phần nào thì phần đó bị khoá và tự chuyển sang phần kế tiếp.</li>` : '';
  return `
  <div class="lesson-page">
    <a href="#/" class="ie-back">← Quay lại luyện tập</a>
    ${historyBtnHtml(hist.href, hist.owner)}
    <div class="lesson-header"><div class="ie-logo-head"><img src="${LOGO}" alt="IELTS"><div class="ie-titles"><h1>${esc(item.title)}</h1><p>Bài thi IELTS • ${secs.length} kỹ năng • ${totalQ} mục</p></div></div></div>
    <div class="ie-start" id="ieStart">
      <img src="${LOGO}" alt="IELTS"><h2>${esc(item.title)}</h2>
      <div class="ie-facts"><div><strong>${secs.length}</strong><span>kỹ năng</span></div><div><strong>${totalQ}</strong><span>mục / câu</span></div>
        <div>${timeFact}</div></div>
      <ul class="ie-rules">
        <li>Làm lần lượt theo thứ tự các phần: A, B, C… (bấm tab để chuyển phần).</li>
        ${timeRule}
        <li>Phần nghe: mỗi Part có audio riêng — chỉ nghe tuần tự, không tua.</li>
        <li>Phần Writing: AI chấm như bài tự luận. Đồng hồ TẠM DỪNG khi bạn ở phần Writing cho tới khi kết nối được AI; sang phần Nghe / Đọc thì đồng hồ chạy lại.</li>
        <li>Phần Speaking đang bảo trì, chưa tính vào bài.</li>
        <li>Không tải lại trang khi đang làm bài (bài nháp được lưu tạm trên máy).</li></ul>
      <button type="button" id="ieStartBtn" class="btn-submit" style="max-width:320px">▶ BẮT ĐẦU LÀM BÀI</button>
    </div>
    <div class="ie-main" id="ieMain">
      <div class="ie-bar"><div class="ie-tabs" id="ieTabs"></div><div class="ie-statusbar"><span class="timer" id="ieTimer">--:--</span></div></div>
      <div class="ai-bar ie-aibar" id="ieAi" style="display:none">
        <div class="ai-bar-info"><div class="ai-icon">🤖</div><div><div class="ai-title">Trạng thái AI chấm bài</div><div class="ai-desc" id="ieAiMsg">Chưa kiểm tra kết nối.</div></div></div>
        <div class="ai-selectors" id="ieAiSel"></div>
        <div class="ai-status-wrap"><span class="ai-status-pill" id="ieAiPill">🤖 Chưa kiểm tra AI</span><button type="button" id="ieAiCheck" class="btn-check">🔄 Kiểm tra AI</button></div>
      </div>
      <div class="ie-note paused" id="ieTimerNote" style="display:none"></div>
      <div class="lock-msg" id="ieLock"></div>
      <div class="ie-ptabs" id="iePtabs"></div><div class="ie-palette" id="iePalette"></div>
      <div class="lesson-layout" id="ieLayout">
        <div class="panel"><div class="panel-head"><h3 id="ieLeftTitle">Đề / Audio</h3></div><div class="panel-body" id="ieLeft"></div></div>
        <div class="panel"><div class="panel-head"><h3 id="ieRightTitle">Câu hỏi</h3><span id="ieProgress"></span></div><div class="panel-body" id="ieRight"></div></div>
      </div>
      <div class="actions"><button type="button" id="ieSubmit" class="btn-submit">🚀 Nộp bài</button></div>
      <div class="result-box" id="ieResult"><div class="result-head"><h3>Kết quả IELTS</h3></div><div class="result-body" id="ieResultBody"></div></div>
    </div>
  </div>`;
}

export async function ieltsPracticePage(ctx, id, opts = {}) {
  const { item } = opts.item ? { item: opts.item } : await get(`/api/quizzes/${id}`);
  const shared = opts.shareId || null;
  if (shared) imageCtx.share = shared;
  if (item.kind !== 'ielts') { ctx.go(`/quiz/${id}`); return h('div'); }
  const sess = (() => { try { return JSON.parse(localStorage.getItem('utc.auth.v2') || '{}'); } catch { return {}; } })();
  const root = h('div'); root.innerHTML = takeHtml(item, item.view, { href: historyTarget({ type: 'quiz', id, shareId: shared, ownShareId: item.shareId }), owner: shared ? !!opts.isOwner : !!item.shareId });
  const startedAt = new Date().toISOString();
  const subKey = 'utc.ieltssub.' + id;           // id = id bài (hoặc id link chia sẻ)
  const subId = (() => { let v = null; try { v = localStorage.getItem(subKey); } catch { /* bỏ qua */ } if (!v) { v = newId(); try { localStorage.setItem(subKey, v); } catch { /* bỏ qua */ } } return v; })();
  const host = {
    imageUrl, lockAudio, loadAudio: (m, cb) => loadAudio(m, cb, shared),
    mountAiPicker: (box, onChange) => {
      let ai = null, cur = null, modelEl = null;
      const rnd = h('button', { class: 'btn-outline', type: 'button', title: 'Chọn ngẫu nhiên model' }, '🎲');
      const ready = () => (ai ? ai.providers.filter((p) => p.enabled !== false && (ai.vault.items[p.id] || {}).keySet) : []);
      const prov = () => (ai ? ai.providers.find((p) => p.id === cur) : null);
      const draw = () => {
        const rd = ready();
        if (!rd.length) { box.replaceChildren(h('a', { class: 'btn-outline', href: '#/settings/ai', style: 'text-decoration:none' }, 'Thêm API key AI →')); return; }
        if (!cur || !rd.some((p) => p.id === cur)) cur = rd.some((p) => p.id === ai.vault.provider) ? ai.vault.provider : rd[0].id;
        const p = prov(), saved = (ai.vault.items[cur] || {}).model || '';
        const provSel = h('select', { id: 'ieProv', 'aria-label': 'AI', ...pickerAttrs('ai') }, ...rd.map((x) => h('option', { value: x.id, selected: x.id === cur }, aiTitle(x, ai.vault.items[x.id]))));
        provSel.addEventListener('change', () => { cur = provSel.value; draw(); onChange(); });
        modelEl = modelSelect(p, saved); modelEl.id = 'ieModel';
        modelEl.addEventListener('change', onChange);
        rnd.hidden = !(p.models && p.models.length);
        box.replaceChildren(h('div', { class: 'field' }, h('label', { for: 'ieProv' }, '🔑 AI Key:'), provSel), h('div', { class: 'field' }, h('label', { for: 'ieModel' }, '🤖 Model:'), modelEl), rnd);
        enhancePickers(box);
      };
      rnd.addEventListener('click', () => { const p = prov(); if (!p || !p.models || !p.models.length) return; modelEl.value = p.models[Math.floor(Math.random() * p.models.length)]; modelEl.dispatchEvent(new Event('change')); });
      const loaded = Promise.all([get('/api/ai/providers'), get('/api/me/vault')]).then(([a, b]) => { ai = { providers: a.providers, vault: b.vault }; }).catch(() => { ai = null; }).then(draw);
      return { loaded, hasKeys: () => ready().length > 0, provider: () => cur || '', model: () => ((modelEl && modelEl.value) || '').trim() };
    },
    checkAi: async (provider, model) => { const r = await post('/api/ai/test', { provider: provider || undefined, model: model || undefined }, { timeout: 60000 }); return r.result || {}; },
    submit: async (answers, provider, model, onStatus, notes) => {
      const body = { answers, startedAt, durationSec: (Date.now() - new Date(startedAt)) / 1000, ...(notes && notes.length ? { notes } : {}) };
      const r = shared ? await put(`/api/shares/${shared}/submissions/${subId}`, body, { retry: true }) : await put(`/api/submissions/${subId}`, { itemType: 'quiz', itemId: id, ...body }, { retry: true });
      let sub = r.submission, aiError = null;
      if (sub.result && sub.result.manualPending > 0) {
        onStatus('AI đang chấm Writing…');
        try { sub = (await post(`/api/submissions/${subId}/ai-grade`, { provider: provider || undefined, model: model || undefined }, { timeout: 150000 })).submission; }
        catch (e) { aiError = e.message; toast('AI chưa chấm được Writing: ' + e.message + ' — bạn có thể chấm lại ở trang kết quả.', 'err', 7000); }
      }
      try { localStorage.removeItem(subKey); } catch { /* bỏ qua */ }
      const writingAiErrors = aiError ? Object.fromEntries(((sub.result && sub.result.items) || []).filter((it) => it.manual && !it.graded).map((it) => [it.id, aiError])) : (sub.writingAiErrors || {});
      return { submissionId: sub.id, result: sub.result, writingAi: sub.writingAi || {}, writingAiErrors };
    },
    renderResult: (box, d) => renderIeltsResult(box, d),
  };
  const CFG = { itemId: id, userId: (sess.user && (sess.user.id || sess.user._id)) || '', title: item.title, duration: item.duration === null ? null : (item.duration || 20), quiz: item.view, readOnly: false };
  let dispose; whenConnected(root, () => { dispose = mountIeltsTake(root, CFG, host); });
  ctx.setCleanup(() => { if (dispose) dispose(); });
  return root;
}

// ───────────────────────── XEM BÀI ĐÃ NỘP ─────────────────────────
/** Dùng trong submission.js: kết quả IELTS + nút chấm (lại) Writing bằng AI. */
export function ieltsView(s, set, aiInfo, { readOnly = false, analysis = [] } = {}) {
  const r = s.result || {};
  const full = !!(s.snapshot && s.snapshot.ielts && Array.isArray(s.snapshot.ielts.sections));   // bài nộp có lưu đủ đề → xem lại đủ câu hỏi / đáp án / giải thích
  const head = h('div', { class: 'ie-logo-head' }, h('img', { src: LOGO, alt: 'IELTS', style: 'height:40px' }), h('div', { class: 'ie-titles' }, h('h2', { style: 'margin:0' }, s.title || 'Bài IELTS'), h('p', { class: 'muted', style: 'margin:2px 0 0' }, 'Điểm ' + (s.score == null ? '—' : showIeltsScore(r.scoreFrac || s.score)) + ' / ' + (s.max == null ? '—' : showIeltsScore(r.maxScoreFrac || s.max)))));
  const body = h('div', { class: full ? 'ier-wrap' : 'result-body' });
  if (full) renderIeltsReview(body, s, { imageUrl });
  else renderIeltsResult(body, { result: r, writingAi: s.writingAi || {}, writingAiErrors: s.writingAiErrors || {} });
  let gradeBar = null;
  if (!readOnly && (r.manualPending > 0 || Object.keys(s.writingAi || {}).length)) {
    const providers = ((aiInfo && aiInfo.providers) || []).filter((p) => p.keySet !== false);
    const sel = h('select', null, h('option', { value: '' }, '— Mặc định trong Cài đặt —'), providers.map((p) => h('option', { value: p.id }, p.label || p.name || p.id)));
    const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      btn.disabled = true; btn.textContent = '🤖 AI đang chấm Writing…';
      try { const x = await post(`/api/submissions/${s.id}/ai-grade`, { provider: sel.value || undefined }, { timeout: 150000 }); toast('Đã chấm Writing xong', 'ok'); set(x.submission); }
      catch (e) { toast(e.message, 'err', 7000); btn.disabled = false; btn.textContent = '🤖 Chấm lại Writing bằng AI'; }
    } }, r.manualPending > 0 ? '🤖 Chấm Writing bằng AI' : '🤖 Chấm lại Writing bằng AI');
    gradeBar = h('div', { class: 'row', style: 'margin-top:14px;align-items:center;gap:10px' }, h('b', null, 'AI:'), sel, btn);
  }
  if (full) {
    return h('div', { class: 'qr-page ier-page' }, head, body, gradeBar ? h('div', { class: 'qr-card' }, gradeBar) : null, ...analysis.filter(Boolean));
  }
  const box = h('div', { class: 'card ie-result-card' }, head, body, gradeBar);
  return h('div', { class: 'stack' }, box, ...analysis.filter(Boolean));
}
