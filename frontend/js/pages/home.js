import { get, del } from '../api.js';
import { h, fmtDate, pctClass, toast, confirmBox, fmtScore } from '../ui.js';
import { openShareDialog } from './share.js';
import { enhancePickers } from '../aiName.js';

const PAGE_SIZE = 9;                       // như /practice của luyen-thi: 9 bài / trang
const ICONS = {                           // lucide (inline, giống data-lucide của bản luyen-thi)
  essay: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  quiz: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  flashcard: '<rect x="2" y="6" width="14" height="14" rx="2"/><path d="M8 6V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
};
const icon = (name, cls = 'pl-i') => {
  const sp = document.createElement('span'); sp.className = 'pl-svg';
  sp.innerHTML = `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return sp;                                // chỉ chèn SVG hằng số của chính file này (không có dữ liệu người dùng)
};
const noAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const TYPE_NAME = { essay: 'Tự luận', quiz: 'Trắc nghiệm', flashcard: 'Flashcard' };
const typeName = (i) => (i.type === 'quiz' && i.kind === 'ielts' ? 'IELTS' : TYPE_NAME[i.type] || i.type);

export async function homePage() {
  const ov = await get('/api/overview');
  const st = { q: '', subject: '', type: '', page: 1 };
  const list = h('div', { class: 'pl-list' });

  const filtered = () => ov.items.filter((i) => (!st.type || i.type === st.type) && (!st.subject || i.subject === st.subject)
    && (!st.q || noAccent(`${i.title} ${i.subject || ''} ${(i.tags || []).join(' ')}`).includes(noAccent(st.q))));

  const draw = () => {
    const items = filtered(), pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    st.page = Math.min(Math.max(1, st.page), pages);
    const part = items.slice((st.page - 1) * PAGE_SIZE, st.page * PAGE_SIZE);
    clearBtn.hidden = !(st.q || st.subject || st.type);
    list.replaceChildren(...(items.length
      ? [h('div', { class: 'pl-grid' }, part.map(card)), pages > 1 ? pager(pages) : null]
      : [emptyBox()]));
  };

  const pager = (pages) => {
    const go = (n) => { st.page = n; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const nums = [];
    for (let n = 1; n <= pages; n++) if (n === 1 || n === pages || Math.abs(n - st.page) <= 1) nums.push(n); else if (nums[nums.length - 1] !== '…') nums.push('…');
    return h('nav', { class: 'pl-pager', 'aria-label': 'Phân trang' },
      h('button', { class: 'pl-pg', disabled: st.page <= 1, onclick: () => go(st.page - 1), 'aria-label': 'Trang trước' }, icon('left')),
      nums.map((n) => n === '…' ? h('span', { class: 'pl-pg dots' }, '…') : h('button', { class: `pl-pg${n === st.page ? ' on' : ''}`, onclick: () => go(n) }, n)),
      h('button', { class: 'pl-pg', disabled: st.page >= pages, onclick: () => go(st.page + 1), 'aria-label': 'Trang sau' }, icon('right')));
  };

  const emptyBox = () => h('div', { class: 'pl-empty' },
    h('div', { class: 'pl-empty-ico' }, icon('inbox', 'pl-i lg')),
    ov.items.length
      ? [h('h2', null, 'Không tìm thấy bài nào'), h('p', null, st.q ? `Không có kết quả cho "${st.q}". Thử từ khoá khác nhé.` : 'Không có bài khớp bộ lọc.')]
      : [h('h2', null, 'Chưa có bài nào'), h('p', null, 'Hãy tạo bài đầu tiên ở các nút phía trên.')]);

  const card = (i) => {
    const ielts = i.type === 'quiz' && i.kind === 'ielts';
    const edit = ielts ? `#/ielts/${i.id}/edit` : `#/${i.type}/${i.id}/edit`;
    return h('div', { class: 'pl-card' },
      h('div', { class: 'pl-head' },
        h('div', { class: `pl-ico ${i.type}` }, icon(i.type)),
        h('div', { class: 'pl-meta' },
          h('h2', { class: 'pl-title', title: i.title }, i.title),
          h('p', { class: 'pl-sub' }, i.subject || 'Chưa có môn'),
          h('div', { class: 'pl-tags' }, h('span', { class: `badge ${i.type}${ielts ? ' ielts' : ''}` }, typeName(i)),
            h('span', { class: 'pl-size' }, i.type === 'quiz' ? `${i.size} ${ielts ? 'mục' : 'câu'}` : i.type === 'flashcard' ? `${i.size} thẻ` : `Thang ${i.size}`, ` · đã làm ${i.attempts}`)))),
      i.bestPct != null ? h('div', { class: `pl-score ${pctClass(i.bestPct)}` }, h('span', { class: 'pl-score-l' }, 'Điểm tốt nhất'), h('span', { class: 'pl-score-v' }, i.bestPct + '%')) : null,
      i.shareId ? h('p', { class: 'pl-share' }, '🔗 Đang chia sẻ · ', h('a', { href: `#/s/${i.shareId}/history` }, 'lịch sử của mọi người')) : null,
      h('a', { class: 'pl-go', href: `#/${i.type}/${i.id}` }, icon('play', 'pl-i sm'), i.attempts ? (i.type === 'flashcard' ? 'Học lại' : 'Làm lại') : (i.type === 'flashcard' ? 'Học' : 'Làm bài')),
      h('div', { class: 'pl-actions' },
        h('a', { class: 'btn small', href: edit }, 'Sửa'),
        h('a', { class: 'btn small', href: i.shareId ? `#/s/${i.shareId}/history` : `#/${i.type}/${i.id}/history`, title: 'Lịch sử nộp & biểu đồ điểm của bài này' }, '📊 Lịch sử'),
        h('button', { class: 'btn small', title: 'Tạo link chia sẻ bài này', onclick: async (ev) => { const b = ev.currentTarget; b.disabled = true; try { await openShareDialog(i, (sid) => { if (sid) { i.shareId = sid; draw(); } }); } catch (e) { toast(e.message, 'err', 6000); } finally { b.disabled = false; } } }, '🔗 Chia sẻ'),
        h('button', { class: 'btn small ghost danger', onclick: async () => { if (!(await confirmBox(`Xoá "${i.title}"? Không khôi phục được.`))) return; try { await del(`/api/${i.type === 'quiz' ? 'quizzes' : i.type === 'flashcard' ? 'flashcards' : 'essays'}/${i.id}`); ov.items = ov.items.filter((x) => x.id !== i.id); draw(); toast('Đã xoá', 'ok'); } catch (e) { toast(e.message, 'err'); } } }, 'Xoá')));
  };

  // ---- thanh tìm kiếm + lọc (bố cục như form GET /practice của luyen-thi) ----
  const search = h('input', { type: 'search', name: 'q', placeholder: 'Tìm bài theo tên, môn hoặc thẻ...', autocomplete: 'off', class: 'pl-input', oninput: (e) => { st.q = e.target.value.trim(); st.page = 1; draw(); } });
  const mkSel = (name, first, opts, key, extra) => {
    const sel = h('select', { name, 'aria-label': first, class: 'pl-select', ...extra, onchange: (e) => { st[key] = e.target.value; st.page = 1; draw(); } }, h('option', { value: '' }, first), opts.map(([v, t]) => h('option', { value: v }, t)));
    return sel;
  };
  const subSel = mkSel('subject', 'Tất cả môn học', (ov.subjects || []).map((x) => [x, x]), 'subject',
    { 'data-subject-picker': '', 'data-sp-placeholder': 'Tất cả môn học', 'data-sp-search': 'Tìm kiếm môn học...', 'data-sp-empty': 'Không tìm thấy môn học nào', 'data-sp-unit': 'môn học', 'data-sp-unit-short': 'môn' });
  const typeSel = mkSel('type', 'Tất cả loại', [['essay', 'Tự luận'], ['quiz', 'Trắc nghiệm'], ['flashcard', 'Flashcard']], 'type');
  const clearBtn = h('a', { href: '#/', class: 'pl-clear', hidden: true, onclick: (e) => { e.preventDefault(); st.q = ''; st.subject = ''; st.type = ''; st.page = 1; search.value = ''; subSel.value = ''; typeSel.value = ''; subSel.dispatchEvent(new Event('change')); draw(); } }, 'Xoá lọc');
  const bar = h('form', { class: 'pl-bar', onsubmit: (e) => { e.preventDefault(); st.q = search.value.trim(); st.page = 1; draw(); } },
    h('div', { class: 'pl-search' }, icon('search', 'pl-i pl-search-ico'), search),
    h('div', { class: 'pl-pick' }, subSel), typeSel,
    h('button', { type: 'submit', class: 'pl-find' }, 'Tìm'), clearBtn);
  draw();
  enhancePickers(bar);

  const s = ov.stats;
  return h('div', { class: 'pl-page' },
    h('div', { class: 'pl-top' },
      h('div', null, h('h1', null, 'Luyện tập'), h('p', null, 'Chọn 1 bài để làm và nộp. Bài của bạn, tự luận · trắc nghiệm · flashcard.')),
      h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/essay/new' }, '＋ Tự luận'), h('a', { class: 'btn primary', href: '#/quiz/new' }, '＋ Trắc nghiệm'), h('a', { class: 'btn primary', href: '#/ielts/new' }, '＋ IELTS'), h('a', { class: 'btn primary', href: '#/flashcard/new' }, '＋ Flashcard'))),
    h('div', { class: 'stats' },
      stat(s.essays, 'Bài tự luận'), stat(s.quizzes, 'Bài trắc nghiệm'), stat(s.flashcards || 0, 'Bộ flashcard'), stat(s.submissions, 'Lượt nộp'), stat(s.avgQuizPct == null ? '—' : s.avgQuizPct + '%', 'TB trắc nghiệm')),
    bar, list,
    (ov.shared || []).length ? h('div', { class: 'pl-sec' }, h('h3', null, 'Bài được chia sẻ với tôi'), h('div', { class: 'pl-grid' }, ov.shared.map(sharedCard))) : null,
    ov.recent.length ? h('div', { class: 'pl-sec' }, h('h3', null, 'Làm gần đây'), h('div', { class: 'card' }, ov.recent.map(subRow))) : null);
}

const sharedCard = (j) => h('div', { class: 'pl-card' },
  h('div', { class: 'pl-head' },
    h('div', { class: `pl-ico ${j.type}` }, icon(j.type)),
    h('div', { class: 'pl-meta' }, h('h2', { class: 'pl-title', title: j.title }, j.title), h('p', { class: 'pl-sub' }, j.subject || 'Chưa có môn'),
      h('div', { class: 'pl-tags' }, h('span', { class: `badge ${j.type === 'essay' ? 'essay' : j.type === 'flashcard' ? 'flashcard' : 'quiz'}` }, j.type === 'essay' ? 'Tự luận được chia sẻ' : j.type === 'flashcard' ? 'Flashcard được chia sẻ' : 'Được chia sẻ'), h('span', { class: 'pl-size' }, `đã làm ${j.attempts}`)))),
  j.bestPct != null ? h('div', { class: `pl-score ${pctClass(j.bestPct)}` }, h('span', { class: 'pl-score-l' }, 'Điểm tốt nhất'), h('span', { class: 'pl-score-v' }, j.bestPct + '%')) : null,
  h('a', { class: 'pl-go', href: `#/s/${j.shareId}/play` }, icon('play', 'pl-i sm'), 'Làm lại'),
  h('div', { class: 'pl-actions' }, h('a', { class: 'btn small', href: `#/s/${j.shareId}/history` }, '📊 Lịch sử & biểu đồ')));

const stat = (n, label) => h('div', { class: 'stat' }, h('b', null, n), h('span', null, label));
export const subRow = (s) => h('a', { class: 'subrow', href: `#/submission/${s.id}` },
  h('span', { class: `badge ${s.type}` }, s.type === 'quiz' ? 'TN' : s.type === 'flashcard' ? 'FC' : 'TL'), h('span', { class: 'grow' }, s.title), h('span', { class: 'muted' }, fmtDate(s.at)),
  h('b', { class: pctClass(s.pct) }, s.score == null ? 'chờ chấm' : `${fmtScore(s.score)}/${fmtScore(s.max)}`));

export async function historyPage() {
  const { submissions } = await get('/api/submissions?limit=500');
  return h('div', null, h('h2', null, 'Lịch sử nộp bài'),
    h('div', { class: 'card' }, submissions.length ? submissions.map(subRow) : h('p', { class: 'muted' }, 'Chưa nộp bài nào.')));
}
