import { API, session, on, ping, logout, imageCtx, nextPage } from './api.js';
import { h, toast, spinner, errorBox, logo } from './ui.js';
import { themeToggle } from './theme.js';
import { loginPage } from './pages/auth.js';
import { homePage, historyPage } from './pages/home.js';
import { essayEditor } from './pages/editors.js';
import { essayPractice } from './pages/practice.js';
import { ieltsEditorPage, ieltsPracticePage } from './pages/ielts.js';
import { quizEditorPage, quizPracticePage, quizShufflePage, quizShuffleSubjectPage } from './pages/quiz.js';
import { submissionPage, sharedSubmissionPage } from './pages/submission.js';
import { settingsPage, aiSettingsPage } from './pages/settings.js';
import { promptsPage, promptEditorPage } from './pages/prompts.js';
import { itemHistoryPage } from './pages/itemHistory.js';
import { aiKeyLinkPage } from './pages/settings.js';
import { sharePage, sharePlayPage, shareHistoryPage, lessonLinkPage } from './pages/share.js';
import { appsPage, flashcardsHubPage, flashcardEditorPage, flashcardStudyPage } from './pages/flashcards.js';

// Định tuyến bằng #hash → đổi trang / tải lại luôn chạy được trên GitHub Pages (không cần server rewrite).
const routes = [
  [/^\/login$/, loginPage, { guest: true }],
  [/^\/$/, homePage],
  [/^\/history$/, historyPage],
  [/^\/apps$/, appsPage],
  [/^\/flashcards$/, flashcardsHubPage],
  [/^\/flashcard\/new$/, (c) => flashcardEditorPage(c, null)],
  [/^\/flashcard\/([a-f0-9_]+)\/edit$/, (c, m) => flashcardEditorPage(c, m[1])],
  [/^\/flashcard\/([a-f0-9_]+)$/, (c, m) => flashcardStudyPage(c, m[1])],
  [/^\/prompts$/, promptsPage],
  [/^\/prompts\/new$/, (c) => promptEditorPage(c, null)],
  [/^\/prompts\/([a-f0-9_]+)\/edit$/, (c, m) => promptEditorPage(c, m[1])],
  [/^\/settings$/, settingsPage],
  [/^\/settings\/ai$/, aiSettingsPage],
  [/^\/essay\/new$/, (c) => essayEditor(c, null)],
  [/^\/essay\/([a-f0-9_]+)\/edit$/, (c, m) => essayEditor(c, m[1])],
  [/^\/essay\/([a-f0-9_]+)$/, (c, m) => essayPractice(c, m[1])],
  [/^\/quiz-shuffle$/, quizShufflePage],
  [/^\/quiz-shuffle\/(.+)$/, (c, m) => quizShuffleSubjectPage(c, m[1])],
  [/^\/ielts\/new$/, (c) => ieltsEditorPage(c, null)],
  [/^\/ielts\/([a-f0-9_]+)\/edit$/, (c, m) => ieltsEditorPage(c, m[1])],
  [/^\/ielts\/([a-f0-9_]+)$/, (c, m) => ieltsPracticePage(c, m[1])],
  [/^\/quiz\/new$/, (c) => quizEditorPage(c, null)],
  [/^\/quiz\/([a-f0-9_]+)\/edit$/, (c, m) => quizEditorPage(c, m[1])],
  [/^\/quiz\/([a-f0-9_]+)$/, (c, m) => quizPracticePage(c, m[1])],
  [/^\/submission\/([a-f0-9_]+)$/, (c, m) => submissionPage(c, m[1])],
  [/^\/(quiz|essay|flashcard)\/([a-f0-9_]+)\/history$/, (c, m) => itemHistoryPage(c, m[1], m[2])],
  [/^\/s\/([a-f0-9_]+)$/, (c, m) => sharePage(c, m[1])],
  [/^\/s\/([a-f0-9_]+)\/play$/, (c, m) => sharePlayPage(c, m[1])],
  [/^\/s\/([a-f0-9_]+)\/history$/, (c, m) => shareHistoryPage(c, m[1])],
  [/^\/s\/([a-f0-9_]+)\/submission\/([a-f0-9_]+)$/, (c, m) => sharedSubmissionPage(c, m[1], m[2])],   // chủ bài xem chi tiết bài nộp của người làm
  [/^\/lessons\/([a-f0-9_]+)\/(share|history|play)$/, lessonLinkPage],
  [/^\/ai-key\/([a-z][a-z0-9_-]{1,31})$/, aiKeyLinkPage],     // link chia sẻ AI key: #/ai-key/<id-ai-key>?id=<id-user>
];

const app = document.getElementById('app'), top = document.getElementById('top'), conn = document.getElementById('conn');
let cleanup = null, navToken = 0;

export const go = (path) => { location.hash = '#' + path; };

function renderTop() {
  const s = session.get();
  const cur = '#' + (location.hash.replace(/^#/, '').split('?')[0] || '/');
  const link = (href, text) => h('a', { href, class: cur === href || (href === '#/settings' && cur.startsWith('#/settings')) || (href === '#/prompts' && cur.startsWith('#/prompts')) || (href === '#/quiz-shuffle' && cur.startsWith('#/quiz-shuffle')) || (href === '#/apps' && /^#\/(apps|flashcards?)(\/|$)/.test(cur)) ? 'on' : '' }, text);
  top.hidden = !s;                                  // chưa đăng nhập: trang đăng nhập tự có logo riêng
  top.replaceChildren(
    h('a', { class: 'brand', href: '#/' }, logo(), h('div', null, h('b', null, 'Tự luyện thi của mnha'))),
    s ? h('nav', null,
      link('#/', 'Bài của tôi'), link('#/apps', 'Ứng dụng'), link('#/history', 'Lịch sử'), link('#/prompts', 'Prompt AI'), link('#/quiz-shuffle', '🔀 Xáo trộn'), link('#/settings', 'Cài đặt'),
      h('span', { class: 'me' }, themeToggle(), h('span', { class: 'avatar' }, (s.user.email || s.user.displayName || s.user.username || '?').trim().charAt(0).toUpperCase()),
        h('span', { class: 'who', title: s.user.email || s.user.username }, s.user.email || s.user.username),   // email đăng nhập; tài khoản cũ chưa có email thì hiện tên đăng nhập
        h('button', { class: 'btn small ghost', onclick: async () => { await logout(); go('/login'); } }, 'Đăng xuất'))) : null,
  );
}

async function render() {
  const token = ++navToken;
  if (cleanup) { try { cleanup(); } catch { /* bỏ qua */ } cleanup = null; }
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const route = routes.find(([re]) => re.test(path));
  const s = session.get();
  renderTop();
  if (!route) { app.replaceChildren(h('div', { class: 'card' }, h('h2', null, 'Không tìm thấy trang'), h('a', { class: 'btn', href: '#/' }, 'Về trang chủ'))); return; }
  imageCtx.share = null;                           // mỗi trang tự đặt lại nếu đang xem bài chia sẻ
  if (!route[2] || !route[2].guest) { if (!s) { if (/^\/(s|lessons|ai-key)\//.test(path)) nextPage.save(raw); return go('/login'); } }   // link chia sẻ: bắt đăng nhập rồi quay lại đúng bài
  else if (s) return go(nextPage.take() || '/');
  app.classList.remove('wide'); app.replaceChildren(spinner());
  const ctx = { query: new URLSearchParams(qs || ''), setCleanup: (f) => { cleanup = f; }, go, isCurrent: () => token === navToken };
  try {
    const node = await route[1](ctx, route[0].exec(path));
    if (token !== navToken) return;
    app.replaceChildren(node); window.scrollTo(0, 0);
    app.classList.toggle('wide', !!(node && node.querySelector && node.querySelector('.exam-page, .lesson-page')));   // trang làm bài rộng như luyen-thi
  } catch (e) {
    if (token !== navToken) return;
    if (e.status === 401) { session.clear(); if (/^\/(s|lessons|ai-key)\//.test(path)) nextPage.save(raw); return go('/login'); }
    app.classList.remove('wide'); app.replaceChildren(errorBox(e, render));
  }
}

// ── Thanh trạng thái kết nối ──
let wasOffline = false;
on('offline', () => { wasOffline = true; conn.hidden = false; conn.className = 'conn bad'; conn.textContent = '⚠️ Mất kết nối tới máy chủ — đang tự thử lại…'; });
on('online', () => { if (wasOffline) { wasOffline = false; conn.className = 'conn ok'; conn.textContent = '✅ Đã kết nối lại'; setTimeout(() => { conn.hidden = true; }, 2500); } });
on('auth', renderTop);

window.addEventListener('hashchange', render);
window.addEventListener('online', () => ping().catch(() => {}));

(async function boot() {
  if (!API || /TEN-PROJECT/.test(API)) {
    app.replaceChildren(h('div', { class: 'card err' }, h('h2', null, 'Chưa cấu hình backend'), h('p', null, 'Mở ', h('code', null, 'frontend/config.js'), ' và đặt ', h('code', null, 'API_BASE'), ' = địa chỉ Vercel của bạn (ví dụ https://ten-project.vercel.app).')));
    return;
  }
  // Đánh thức serverless (cold start) song song với việc dựng trang
  conn.hidden = false; conn.className = 'conn'; conn.textContent = '⏳ Đang kết nối máy chủ…';
  ping(() => { conn.textContent = '⏳ Máy chủ đang khởi động (lần đầu có thể mất ~10 giây)…'; })
    .then((j) => { conn.hidden = true; if (j.problems && j.problems.length) toast('Backend chưa cấu hình xong: ' + j.problems.join('; '), 'err', 10000); })
    .catch((e) => { conn.className = 'conn bad'; conn.textContent = '⚠️ ' + e.message; });
  render();
})();
