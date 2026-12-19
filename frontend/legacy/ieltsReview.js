/* ieltsReview.js — trang XEM LẠI bài IELTS đã nộp, hiện ĐỦ ĐỀ giống trang trắc nghiệm (quizResult.js):
 *   ① Kết quả (điểm, chip Đúng/Sai/Chưa làm) → ② Bản đồ câu hỏi từng kỹ năng + bộ lọc →
 *   ③ từng kỹ năng › Part/Passage › dạng bài › TỪNG CÂU: nội dung câu hỏi, đáp án bạn chọn, đáp án đúng, giải thích;
 *     Writing: đề bài, bài làm, AI chấm + nhận xét, bài mẫu.
 * Dữ liệu: s.snapshot.ielts (đề đầy đủ có đáp án, lưu lúc nộp) + s.result (kết quả chấm) + s.writingAi.
 * host = { imageUrl(id) → Promise<url> } (ảnh trong đề được mã hoá nên phải tải qua API). */
import { h, safeHtml, fmtDur } from '../js/ui.js';
import { showIeltsScore as show } from './ieltsResult.js';
import { renderNotesCard, highlightZones } from './takeNote.js';

const ENC = /^\d{1,3}\.[a-f0-9]{16,32}$/;
const ST = {
  correct: { icon: '✔', text: 'Đúng' }, wrong: { icon: '✘', text: 'Sai' }, partial: { icon: '◐', text: 'Đúng một phần' },
  blank: { icon: '○', text: 'Chưa làm' }, manual: { icon: '✍', text: 'Tự luận' },
};
const ABBR = { TRUE: 'T', FALSE: 'F', 'NOT GIVEN': 'NG', YES: 'Y', NO: 'N' };
const isBlank = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim());
const ans = (v) => (isBlank(v) ? '(bỏ trống)' : Array.isArray(v) ? v.join(', ') : String(v));
const words = (t) => { const m = String(t || '').trim().match(/\S+/g); return m ? m.length : 0; };

function statusOf(it) {
  if (!it) return 'blank';
  if (it.manual) return 'manual';
  if (it.correct) return 'correct';
  if (it.partial) return 'partial';
  return isBlank(it.studentAnswer) ? 'blank' : 'wrong';
}
const noLabel = (it) => (it && it.no ? (it.noTo && it.noTo !== it.no ? `${it.no}–${it.noTo}` : String(it.no)) : '');
/** Nhãn ngắn của đáp án đã chọn, in nhỏ trong ô bản đồ câu hỏi. */
function chosenLabel(g, it) {
  const v = it && it.studentAnswer;
  if (isBlank(v)) return '—';
  if (g.type === 'tfng') return ABBR[String(v).toUpperCase()] || String(v);
  if (g.type === 'writing') return '✍';
  return Array.isArray(v) ? v.join(',') : String(v);
}

function img(src, host) {
  if (!src) return null;
  const i = h('img', { class: 'qr-img', loading: 'lazy', alt: '' });
  if (ENC.test(String(src))) {
    if (host && host.imageUrl) host.imageUrl(src).then((u) => { i.src = u; }).catch(() => { i.alt = '[không tải được ảnh]'; });
  } else if (/^https:\/\//.test(String(src))) { i.src = src; i.referrerPolicy = 'no-referrer'; } else return null;
  return i;
}
const html = (x, cls = 'ier-prose') => { const d = h('div', { class: cls }); d.append(...safeHtml(x).childNodes); return d; };

export function renderIeltsReview(box, s, host = {}) {
  const quiz = (s.snapshot && s.snapshot.ielts) || { sections: [] };
  const r = s.result || { items: [], sections: [] };
  const ai = s.writingAi || {}, aiErr = s.writingAiErrors || {};
  const itemById = Object.fromEntries((r.items || []).map((x) => [x.id, x]));
  const secRes = Object.fromEntries((r.sections || []).map((x) => [x.id, x]));
  const secs = (quiz.sections || []).filter((x) => secRes[x.id]);
  box.textContent = '';
  const root = h('div', { class: 'ier' });
  const usedNo = new Set();

  // ── gom câu theo kỹ năng (cho bản đồ + đếm) ──
  const mapRows = [], cnt = { correct: 0, wrong: 0, partial: 0, blank: 0, manual: 0 };
  for (const sec of secs) {
    const cells = [];
    for (const p of sec.parts) for (const g of p.groups) for (const q of g.questions) {
      const it = itemById[q.id]; if (!it) continue;
      const stt = statusOf(it); cnt[stt]++;
      cells.push({ id: q.id, no: noLabel(it) || '✍', status: stt, chosen: chosenLabel(g, it) });
    }
    if (cells.length) mapRows.push({ sec, cells });
  }
  const total = Object.values(cnt).reduce((a, b) => a + b, 0), autoTotal = total - cnt.manual;

  // ① Tổng quan
  const timeInfo = quiz.timerMode === 'section'
    ? 'Thời gian riêng từng phần: ' + secs.filter((x) => x.duration).map((x) => `${String(x.title || x.skill).replace(/^[A-H]\s*[.)]\s*/, '')} ${x.duration}p`).join(' • ')
    : null;
  root.append(h('div', { class: 'qr-card' },
    h('div', { class: 'qr-title' }, 'Kết quả'),
    h('div', { class: 'qr-score' }, 'Điểm: ', h('b', null, r.scoreFrac ? show(r.scoreFrac) : String(r.score)), ` / ${show(r.maxScoreFrac || r.maxScore || 10)}`),
    h('div', { class: 'qr-sub' }, `Đúng ${r.correctCount || 0}/${r.totalCount || 0} câu chấm tự động · Đã làm ${autoTotal - cnt.blank}/${autoTotal} câu${s.durationSec ? ' · ' + fmtDur(s.durationSec) : ''}`),
    ...(r.sections || []).map((x) => h('div', { class: 'qr-sub' }, `${x.title || x.skill}: ${show(x.score)}/${show(x.max)} điểm`, x.total ? ` · ${x.correct}/${x.total} câu` : '', x.pending ? ' · chờ chấm' : '')),
    timeInfo ? h('div', { class: 'qr-sub' }, '⏱ ' + timeInfo) : null,
    r.manualPending ? h('div', { class: 'ie-pend', style: 'margin-top:6px' }, `⏳ ${r.manualPending} câu Writing chờ chấm (hiện tính 0 điểm) — bấm “Chấm Writing bằng AI” bên dưới`) : null,
    h('div', { class: 'qr-chips' },
      h('span', { class: 'qr-chip qr-correct' }, `✔ Đúng: ${cnt.correct}`), h('span', { class: 'qr-chip qr-wrong' }, `✘ Sai: ${cnt.wrong}`),
      cnt.partial ? h('span', { class: 'qr-chip qr-partial' }, `◐ Đúng một phần: ${cnt.partial}`) : null,
      h('span', { class: 'qr-chip qr-blank' }, `○ Chưa làm: ${cnt.blank}`),
      cnt.manual ? h('span', { class: 'qr-chip ier-chip-manual' }, `✍ Writing: ${cnt.manual}`) : null)));

  // Take note đã lưu lúc làm bài (hiện ngay dưới điểm; highlight được vẽ lại trên bài đọc ở cuối hàm)
  const notes = Array.isArray(s.notes) ? s.notes : [];
  if (notes.length) root.append(renderNotesCard(notes));

  // ② Bản đồ câu hỏi + bộ lọc
  const fbtns = [];
  const apply = (f) => {
    fbtns.forEach((b) => b.classList.toggle('active', b.dataset.filter === f));
    root.querySelectorAll('.qr-q').forEach((c) => { const st = c.dataset.status; c.style.display = f === 'all' || (f === 'wrong' ? st === 'wrong' || st === 'partial' : st === f) ? '' : 'none'; });
    root.querySelectorAll('.ier-ctx').forEach((c) => { c.style.display = f === 'all' ? '' : 'none'; });
  };
  const jump = (id) => { apply('all'); const el = document.getElementById(`review-${id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  root.showAll = () => apply('all');
  const fb = (f, label) => { const b = h('button', { class: `qr-fbtn${f === 'all' ? ' active' : ''}`, type: 'button', 'data-filter': f, onclick: () => apply(f) }, label); fbtns.push(b); return b; };
  if (mapRows.length) root.append(h('div', { class: 'qr-card' },
    h('div', { class: 'qr-title' }, 'Bản đồ câu hỏi'),
    h('div', { class: 'qr-sub' }, 'Bấm số câu để nhảy tới đề, đáp án đúng và giải thích. Chữ nhỏ dưới số câu là đáp án bạn đã chọn (— = chưa làm).'),
    ...mapRows.map(({ sec, cells }) => h('div', { class: 'ier-map' },
      h('div', { class: 'ier-map-title' }, sec.title || sec.skill),
      h('div', { class: 'qr-grid' }, cells.map((e) => h('a', { class: `qr-cell qr-${e.status}`, href: `#review-${e.id}`, title: `${sec.title} · ${e.no} — ${ST[e.status].text} · Bạn chọn: ${e.chosen}`, onclick: (ev) => { ev.preventDefault(); jump(e.id); } },
        h('span', { class: 'qr-cell-no' }, e.no), h('span', { class: 'qr-cell-ans' }, e.chosen)))))),
    h('div', { class: 'qr-filter' }, fb('all', `Tất cả (${total})`), fb('wrong', `Sai / một phần (${cnt.wrong + cnt.partial})`), fb('blank', `Chưa làm (${cnt.blank})`), fb('correct', `Đúng (${cnt.correct})`), cnt.manual ? fb('manual', `Writing (${cnt.manual})`) : null)));

  // ── khối dùng chung ──
  const expl = (htmlStr) => (htmlStr ? h('div', { class: 'qr-exp' }, h('b', null, '💡 Giải thích:'), h('div', { class: 'qr-exp-body' }, html(htmlStr, ''))) : h('div', { class: 'qr-exp qr-exp-empty' }, 'Câu này chưa có giải thích.'));
  const pts = (it) => (it.manual && !it.graded ? `Chờ chấm (tối đa ${show(it.points)})` : `${show(it.earned)}/${show(it.points)} điểm`);
  function article(q, it, ...body) {
    const stt = statusOf(it), no = noLabel(it);
    const idAttr = no && !usedNo.has(no) ? (usedNo.add(no), `qc-${no.split('–')[0]}`) : null;
    return h('article', { class: `qr-q qr-${stt}`, id: `review-${q.id}`, 'data-status': stt },
      h('div', { class: 'qr-q-head' }, h('span', { class: 'qr-q-no', id: idAttr }, no ? `Câu ${no}` : 'Writing'), h('span', { class: `qr-badge qr-b-${stt}` }, `${ST[stt].icon} ${ST[stt].text}`), h('span', { class: 'qr-q-pts' }, pts(it))),
      ...body);
  }
  const fillRow = (stu, right, ok) => h('div', { class: 'qr-fill' },
    h('div', null, 'Bạn chọn / điền: ', h('b', { class: ok ? 'qr-ok' : 'ier-you' }, ans(stu))),
    h('div', null, 'Đáp án đúng: ', h('b', { class: 'qr-ok' }, ans(right))));

  function mcqBody(q, it) {
    const chosenArr = Array.isArray(it.studentAnswer) ? it.studentAnswer : isBlank(it.studentAnswer) ? [] : [it.studentAnswer];
    const out = [h('div', { class: 'qr-q-text' }, q.text), img(q.image, host)];
    if (q.multi) out.push(h('div', { class: 'qr-sub', style: 'margin-bottom:4px' }, `(Chọn ${q.correct.length} đáp án — phải chọn đủ và không thừa)`));
    for (const o of q.options || []) {
      const chosen = chosenArr.includes(o.key), isC = (q.correct || []).includes(o.key);
      out.push(h('div', { class: `qr-opt ${isC ? 'is-correct' : ''}${chosen && !isC ? ' is-wrong' : ''}` }, h('span', { class: 'qr-opt-key' }, o.key + '.'), h('span', { class: 'qr-opt-text' }, o.text),
        chosen ? h('span', { class: 'qr-tag qr-tag-you' }, 'Bạn chọn') : null, isC ? h('span', { class: 'qr-tag qr-tag-ok' }, '✔ Đáp án đúng') : null));
    }
    if (!chosenArr.length) out.push(h('div', { class: 'qr-note' }, 'Bạn chưa chọn đáp án. Đáp án đúng: ', h('b', null, (q.correct || []).join(', '))));
    return out;
  }
  const optText = (g, key) => { const o = (g.options || []).find((x) => x.key === key); return o ? `${key}. ${o.text}` : ans(key); };

  function questionNode(g, q) {
    const it = itemById[q.id]; if (!it) return null;
    if (g.type === 'mcq') return article(q, it, ...mcqBody(q, it), expl(q.explanationHtml));
    if (g.type === 'tfng') return article(q, it, h('div', { class: 'qr-q-text' }, q.text), fillRow(it.studentAnswer, q.correct, it.correct), expl(q.explanationHtml));
    if (g.type === 'matching') return article(q, it, h('div', { class: 'qr-q-text' }, q.text),
      h('div', { class: 'qr-fill' }, h('div', null, 'Bạn chọn: ', h('b', { class: it.correct ? 'qr-ok' : 'ier-you' }, isBlank(it.studentAnswer) ? '(bỏ trống)' : optText(g, it.studentAnswer))), h('div', null, 'Đáp án đúng: ', h('b', { class: 'qr-ok' }, optText(g, q.correct)))), expl(q.explanationHtml));
    if (g.type === 'short') return article(q, it, h('div', { class: 'qr-q-text' }, q.text), fillRow(it.studentAnswer, (q.answers || []).join(' | '), it.correct), expl(q.explanationHtml));
    if (g.type === 'completion') {
      const line = (g.lines || []).find((l) => String(l.text || '').includes(`[[${q.id}]]`));
      const ctx = line ? ((line.label ? line.label + ' ' : '') + line.text.replace(/\[\[([^\]]+)\]\]/g, (_m, id) => (id === q.id ? '______' : '…'))) : '';
      return article(q, it, ctx ? h('div', { class: 'qr-q-text' }, ctx) : null, fillRow(it.studentAnswer, (q.answers || []).join(' | '), it.correct), expl(q.explanationHtml));
    }
    if (g.type === 'writing') {
      const stu = it.studentAnswer, a = ai[q.id];
      return article(q, it,
        (() => { const pd = html(q.prompt || ''); pd.setAttribute('data-tn-zone', `w:${q.id}`); pd.setAttribute('data-tn-label', 'Writing · Đề Writing'); return pd; })(), img(q.image, host),
        h('div', { class: 'ier-sub' }, `✍ Bài làm của bạn${isBlank(stu) ? '' : ` · ${words(stu)} từ`}${q.minWords ? ` (yêu cầu tối thiểu ${q.minWords} từ${q.maxWords ? `, tối đa ${q.maxWords}` : ''})` : ''}`),
        h('div', { class: 'ier-essay' }, isBlank(stu) ? h('p', { class: 'muted' }, '(Không có nội dung)') : h('pre', null, String(stu))),
        a ? h('div', { class: 'ie-ai-box' }, `🤖 AI chấm ${a.score}/${a.max}${a.aiLabel ? ' • ' + a.aiLabel : ''}\n${a.feedback || ''}`) : (aiErr[q.id] ? h('div', { class: 'ie-pend' }, `⚠️ AI chưa chấm được: ${aiErr[q.id]} — bấm chấm lại bằng AI.`) : null),
        q.sampleHtml ? h('div', { class: 'qr-exp ier-sample' }, h('b', null, '💡 Bài mẫu / gợi ý:'), h('div', { class: 'qr-exp-body' }, html(q.sampleHtml, ''))) : null);
    }
    return null;
  }

  /** Dạng điền chỗ trống: vẽ lại đúng bố cục đề (form / notes / câu) với ô điền của bạn tô màu đúng–sai. */
  function completionInline(g) {
    const qmap = Object.fromEntries((g.questions || []).map((q) => [q.id, q]));
    const chip = (q) => {
      const it = itemById[q.id] || {}, stt = statusOf(it), no = noLabel(it);
      const c = h('a', { class: `ier-blank qr-${stt}`, href: `#review-${q.id}`, title: `Câu ${no}: ${ST[stt].text}`, onclick: (e) => { e.preventDefault(); jump(q.id); } },
        no ? h('b', null, `(${no}) `) : null, isBlank(it.studentAnswer) ? '—' : String(it.studentAnswer));
      if (stt !== 'correct') c.append(h('span', { class: 'ier-fix' }, ' → ' + (q.answers || []).join(' | ')));
      return c;
    };
    const fillLine = (text) => {
      const frag = document.createDocumentFragment(), re = /\[\[([^\]]+)\]\]/g; let last = 0, m;
      while ((m = re.exec(text))) { if (m.index > last) frag.append(text.slice(last, m.index)); const q = qmap[m[1]]; if (q) frag.append(chip(q)); last = m.index + m[0].length; }
      if (last < text.length) frag.append(text.slice(last));
      return frag;
    };
    if (g.layout === 'form') {
      const t = h('table', { class: 'ie-res-table ier-form' });
      (g.lines || []).forEach((l) => t.append(h('tr', null, h('td', { class: 'ier-lbl' }, l.label || ''), h('td', null, fillLine(l.text || '')))));
      return t;
    }
    const wrap = h('div', { class: g.layout === 'notes' ? 'ier-notes' : 'ier-lines' });
    (g.lines || []).forEach((l) => {
      if (l.heading) { wrap.append(h('div', { class: 'ier-h' }, l.text)); return; }
      wrap.append(h('div', { class: 'ier-line' }, l.label ? h('b', null, l.label + ' ') : null, fillLine(l.text || '')));
    });
    return wrap;
  }

  // ③ Đề + bài làm + đáp án + giải thích, theo thứ tự kỹ năng › part › dạng bài › câu
  for (const sec of secs) {
    const sr = secRes[sec.id];
    root.append(h('h3', { class: 'qr-part-title ier-sec ier-ctx', id: `sec-${sec.id}` }, sec.title || sec.skill,
      h('small', { class: 'ier-sec-score' }, ` — ${show(sr.score)}/${show(sr.max)} điểm`, sr.total ? ` · ${sr.correct}/${sr.total} câu` : '', quiz.timerMode === 'section' && sec.duration ? ` · ⏱ ${sec.duration} phút` : '')));
    if (sec.instructionsHtml) { const ib = html(sec.instructionsHtml); ib.setAttribute('data-tn-zone', `i:${sec.id}:0`); ib.setAttribute('data-tn-label', `${sec.title || sec.skill} · Hướng dẫn`); root.append(h('div', { class: 'ier-ctx' }, ib)); }
    sec.parts.forEach((p, pi) => {
      const zoneOf = (node, key, label) => { node.setAttribute('data-tn-zone', key); node.setAttribute('data-tn-label', label); return node; };
      const ph = h('div', { class: 'ier-part ier-ctx' }, h('div', { class: 'ier-part-title' }, p.title));
      if (p.note) ph.append(zoneOf(html(p.note), `n:${sec.id}:${pi}`, `${sec.title || sec.skill} · ${p.title || 'Part ' + (pi + 1)} — ghi chú đề`));
      if (p.audio) ph.append(h('div', { class: 'qr-sub' }, '🎧 Audio của Part này đã nghe khi làm bài' + (p.transcript ? ' — xem lời thoại bên dưới.' : '.')));
      if (p.transcript) ph.append(h('details', { class: 'ier-det' }, h('summary', null, '📜 Lời thoại (transcript)'), html(p.transcript)));
      if (p.passage || p.passageTitle) ph.append(h('details', { class: 'ier-det', open: true }, h('summary', null, '📖 ' + (p.passageTitle || 'Bài đọc')), zoneOf(html(p.passage || ''), `p:${sec.id}:${pi}`, `${sec.title || sec.skill} · ${p.passageTitle || p.title || 'Bài đọc'}`)));
      ph.append(img(p.image, host));
      root.append(ph);
      p.groups.forEach((g) => {
        const nos = g.questions.map((q) => itemById[q.id]).filter((x) => x && x.no);
        const range = nos.length ? (nos[0].no === (nos[nos.length - 1].noTo || nos[nos.length - 1].no) ? `Câu ${nos[0].no}` : `Câu ${nos[0].no}–${nos[nos.length - 1].noTo || nos[nos.length - 1].no}`) : '';
        const gh = h('div', { class: 'qr-cluster ier-group ier-ctx' }, range ? h('div', { class: 'qr-cluster-title' }, '📖 ' + range) : null);
        if (g.title) gh.append(html(g.title));
        if (g.note) gh.append(h('div', { class: 'qr-sub' }, g.note));
        gh.append(img(g.image, host));
        if (g.type === 'matching') gh.append(h('div', { class: 'ie-opts-box' }, (g.options || []).map((o) => h('div', null, h('b', null, o.key), ' ' + o.text))));
        if (g.type === 'completion') gh.append(completionInline(g));
        if (gh.childNodes.length > (range ? 1 : 0)) root.append(gh);
        g.questions.forEach((q) => { const n = questionNode(g, q); if (n) root.append(n); });
      });
    });
  }

  // Nút "Lên đầu trang"
  const topBtn = h('button', { class: 'qr-totop', type: 'button', title: 'Lên đầu trang', 'aria-label': 'Lên đầu trang', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, '↑');
  const onScroll = () => {
    if (!root.isConnected && root.dataset.mounted) { window.removeEventListener('scroll', onScroll); return; }
    if (root.isConnected) root.dataset.mounted = '1';
    topBtn.classList.toggle('show', (window.scrollY || document.documentElement.scrollTop || 0) > 300);
  };
  root.append(topBtn); window.addEventListener('scroll', onScroll, { passive: true }); setTimeout(onScroll, 0);
  box.append(root);
  if (notes.length) highlightZones(root, notes);
  return root;
}
