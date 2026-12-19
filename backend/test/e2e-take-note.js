'use strict';
// E2E Take note (trình duyệt thật): trắc nghiệm có dữ kiện chùm + IELTS Reading → bôi đen highlight, ghi chú, lưu nháp, nộp, hiện lại ở kết quả + trang bài nộp.
// Chạy: node test/e2e-take-note.js   (playwright có sẵn)
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { FakeGitHub } = require('./fakeGithub');
const { createApp } = require('../src/app');
const FRONT = path.join(__dirname, '..', '..', 'frontend');
const env = { GITHUB_TOKEN: 't', GITHUB_OWNER: 'me', JWT_SECRET: 'j'.repeat(40), ENCRYPTION_KEY: 'k'.repeat(40), GITHUB_WEBHOOK_SECRET: 's', CRON_SECRET: 'c', FRONTEND_ORIGINS: 'http://127.0.0.1:4212', MAIL_USER: 'bot@example.com', MAIL_PASS: 'x', BCRYPT_ROUNDS: '8' };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓', m); };
const SHOT = process.env.SHOT_DIR || '/tmp';

(async () => {
  const gh = new FakeGitHub('me'); gh.ensure('tu-luyen-thi-cntt-utc-mnha-account'); gh.ensure('tu-luyen-thi-cntt-utc-mnha-data');
  const outbox = []; const mailer = { configured: true, send: async (m) => { outbox.push(m); } };
  const app = createApp({ env, fetchImpl: gh.fetch, aiFetch: async () => new Response('{}', { status: 200 }), mailer, dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }] });
  const api = http.createServer(app.handler).listen(4211);
  const web = http.createServer((req, res) => {
    let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
    if (p === '/config.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end("window.APP_CONFIG={API_BASE:'http://127.0.0.1:4211'};"); }
    const f = path.join(FRONT, p); if (!f.startsWith(FRONT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('nf'); }
    res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
  }).listen(4212);
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|MathJax|cdn\.jsdelivr/.test(m.text())) errors.push(m.text()); });
  const B = 'http://127.0.0.1:4212/';
  /** Bôi đen đoạn `needle` trong phần tử `sel` bằng Selection API rồi phát mouseup như người dùng thả chuột. */
  const select = async (sel, needle) => {
    await page.evaluate(({ sel, needle }) => {
      const z = document.querySelector(sel); const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const i = n.data.indexOf(needle); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); z.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); return; } }
      throw new Error('không thấy chữ: ' + needle);
    }, { sel, needle });
    await page.waitForSelector('.tn-bar:not([hidden])');
  };
  try {
    await page.goto(B); await page.waitForSelector('.auth'); await page.click('text=Đăng ký ngay'); await page.waitForSelector('input[type=email]');
    await page.fill('input[autocomplete=username]', 'note01'); await page.fill('input[type=email]', 'note01@example.com'); await page.fill('input[autocomplete=new-password]', 'matkhau-cu1');
    await page.click('button[type=submit]'); await page.waitForSelector('input.otp'); await page.fill('input.otp', /(\d{6})/.exec(outbox[outbox.length - 1].text)[1]); await page.click('button[type=submit]'); await page.waitForSelector('text=Bài của tôi', { timeout: 15000 });
    const sess = await page.evaluate(() => JSON.parse(localStorage.getItem('utc.auth.v2'))); const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.accessToken };

    console.log('Tạo đề trắc nghiệm có dữ kiện chùm + đề IELTS Reading');
    await page.goto(B + '#/quiz/new'); await page.waitForSelector('.qf');
    await page.fill('#fTitle', 'Mạng có chùm'); await page.fill('#fSubject', 'Mạng');
    await page.fill('#paste-mcq', '*)/1-2/ Cho mạng có <b>băng thông</b> 100 Mbps và độ trễ lan truyền 20 ms.\n- UDP là giao thức gì?\n+)Hướng kết nối\n+)Không kết nối\n=> B\n- Độ trễ lan truyền là bao nhiêu?\n+)20 ms\n+)100 ms\n=> A');
    await page.click('#btnParse'); await page.waitForSelector('#cards-mcq .qc'); await page.click('#btnSave'); await page.waitForSelector('text=Mạng có chùm', { timeout: 15000 });
    const ov = await (await fetch('http://127.0.0.1:4211/api/overview', { headers: H })).json(); const qid = ov.items.find((i) => i.title === 'Mạng có chùm').id;
    const iel = { kind: 'ielts', title: 'IELTS note', subject: 'IELTS', maxScore: '10', duration: null, timerMode: 'untimed', sections: [
      { skill: 'reading', title: 'B. READING', maxScore: '10', parts: [{ title: 'Passage 1', passageTitle: 'Bees', passage: '<p>Honey bees communicate by dancing. The waggle dance shows the direction of food.</p><p>Colonies can contain fifty thousand workers.</p>',
        groups: [{ type: 'tfng', variant: 'tfng', ppq: '1', title: 'Do the statements agree?', questions: [{ text: 'Bees dance to communicate.', correct: 'TRUE', explanation: 'Câu 1 của đoạn 1' }] }] }] }] };
    const iid = require('crypto').randomBytes(8).toString('hex'); const rp = await fetch('http://127.0.0.1:4211/api/quizzes/' + iid, { method: 'PUT', headers: H, body: JSON.stringify(iel) }); ok(rp.status === 200, 'lưu đề IELTS: ' + rp.status + ' ' + (rp.status === 200 ? '' : await rp.text()));
    const real = (await (await fetch('http://127.0.0.1:4211/api/overview', { headers: H })).json()).items.find((i) => i.title === 'IELTS note'); const ieltsId = real.id;

    console.log('TRẮC NGHIỆM: take note');
    await page.goto(B + '#/quiz/' + qid); await page.waitForSelector('#qxStartBtn'); await page.click('#qxStartBtn'); await page.waitForSelector('.cluster-text');
    ok(await page.isVisible('.tn-fab'), 'nút nổi "Take note" hiện khi bắt đầu làm bài');
    await select('.cluster-text', 'băng thông'); ok(await page.isVisible('.tn-bar'), 'bôi đen dữ kiện → hiện thanh chọn màu');
    await page.click('.tn-bar .tn-dot.tn-g'); ok((await page.$$('.cluster-text mark.tn-hl.tn-g')).length === 1, 'highlight xanh lá lên chữ "băng thông"');
    await select('.cluster-text', 'độ trễ lan truyền'); await page.click('.tn-bar >> text=Ghi chú'); await page.waitForSelector('.tn-panel:not([hidden]) textarea');
    await page.fill('.tn-item textarea >> nth=0', 'Nhớ: trễ lan truyền = d/v'); ok((await page.$$('.cluster-text mark.tn-hl')).length === 2, 'có 2 highlight trong dữ kiện');
    await select('#questionContainer h2', 'giao thức gì'); await page.click('.tn-bar .tn-dot.tn-p'); ok(await page.isVisible('#questionContainer h2 mark.tn-hl.tn-p'), 'highlight cả trong đề câu hỏi');
    await page.fill('.tn-add textarea', 'ghi chú tự do về TCP/UDP'); await page.click('.tn-add >> text=Thêm ghi chú');
    ok((await page.textContent('.tn-fab')).includes('(4)'), 'đếm đủ 4 mục take note: ' + (await page.textContent('.tn-fab')));
    // chọn đáp án làm dựng lại câu hỏi → highlight vẫn còn; sang câu 2 rồi quay lại cũng còn
    await page.click('#questionContainer .option >> nth=1'); await page.waitForSelector('#questionContainer mark.tn-hl.tn-g'); ok(true, 'highlight còn nguyên sau khi chọn đáp án (câu hỏi dựng lại)');
    await page.click('#nextBtn'); await page.waitForSelector('.cluster-text mark.tn-hl'); ok(true, 'sang câu 2 (cùng chùm) vẫn thấy highlight dữ kiện');
    await page.screenshot({ path: SHOT + '/tn-quiz-take.png' });
    // tải lại trang → nháp khôi phục
    await page.reload(); await page.waitForSelector('#qxStartBtn'); await page.click('#qxStartBtn'); await page.waitForSelector('.cluster-text mark.tn-hl');
    ok((await page.textContent('.tn-fab')).includes('(4)'), 'tải lại trang: Take note được khôi phục từ bản nháp');
  } catch (e) { console.error('\nLỖI:', e.message, '\nconsole:', errors); await page.screenshot({ path: SHOT + '/tn-fail.png' }); process.exitCode = 1; await browser.close(); api.close(); web.close(); return; }
  // submit cần xử lý dialog trước khi bấm → làm riêng
  try {
    const sess = await page.evaluate(() => JSON.parse(localStorage.getItem('utc.auth.v2'))); const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.accessToken };
    await page.click('#submitMain');
    await page.waitForSelector('#resultSection:not(.hidden) .tn-card', { timeout: 20000 });
    ok((await page.textContent('#resultSection .tn-card .qr-title')).includes('(4)'), 'sau khi nộp: thẻ "Take note của bạn (4)" hiện ở kết quả');
    ok((await page.$$('#reviewList mark.tn-hl')).length >= 2, 'phần đáp án & giải thích vẫn highlight lại dữ kiện / đề');
    ok(!(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('tn:quiz:')))), 'nộp xong xoá bản nháp take note');
    await page.screenshot({ path: SHOT + '/tn-quiz-result.png', fullPage: true });
    const sid = (await page.getAttribute('#resultSection a[href^="#/submission/"]', 'href')).replace('#/submission/', '');
    const sub = (await (await fetch('http://127.0.0.1:4211/api/submissions/' + sid, { headers: H })).json()).submission; ok(sub.notes.length === 4 && sub.notes.some((n) => n.text.includes('d/v')), 'máy chủ đã lưu 4 take note cùng bài nộp');
    await page.goto(B + '#/submission/' + sid); await page.waitForSelector('.tn-card');
    ok((await page.textContent('.tn-card')).includes('Nhớ: trễ lan truyền = d/v') && (await page.$$('.qr-cluster mark.tn-hl')).length === 2, 'trang chi tiết bài nộp: có danh sách take note + highlight trên dữ kiện chùm');
    await page.click('.tn-card .tn-quote.jump >> nth=0'); ok(true, 'bấm trích dẫn nhảy tới chỗ highlight');
    await page.screenshot({ path: SHOT + '/tn-quiz-detail.png' });

    console.log('IELTS: take note ở bài đọc');
    await page.goto(B + '#/quiz/' + (await (await fetch('http://127.0.0.1:4211/api/overview', { headers: H })).json()).items.find((i) => i.title === 'IELTS note').id); await page.waitForSelector('#ieStartBtn'); await page.click('#ieStartBtn'); await page.waitForSelector('.ie-passage [data-tn-zone]');
    await select('.ie-passage [data-tn-zone]', 'waggle dance'); await page.click('.tn-bar .tn-dot.tn-y'); ok(await page.isVisible('.ie-passage mark.tn-hl.tn-y'), 'bôi đen bài đọc → highlight vàng');
    await select('.ie-passage [data-tn-zone]', 'fifty thousand workers'); await page.click('.tn-bar >> text=Ghi chú'); await page.fill('.tn-item textarea >> nth=0', 'số liệu: 50.000'); await page.click('.tn-x');
    await select('.ie-group [data-tn-zone], .ie-group', 'Bees dance'); await page.click('.tn-bar .tn-dot.tn-b'); ok(await page.isVisible('.ie-group mark.tn-hl.tn-b'), 'highlight cả trong câu hỏi');
    ok((await page.textContent('.tn-fab')).includes('(3)'), 'đếm 3 mục take note');
    await page.click('.ie-pill >> nth=0'); ok(await page.isVisible('.ie-passage mark.tn-hl.tn-y'), 'chọn đáp án không làm mất highlight');
    await page.screenshot({ path: SHOT + '/tn-ielts-take.png' });
    await page.click('#ieSubmit'); await page.waitForSelector('#ieResult.show .tn-card', { timeout: 20000 }); ok((await page.textContent('#ieResultBody .tn-card .qr-title')).includes('(3)'), 'IELTS sau nộp: hiện thẻ Take note (3)');
    ok(await page.isVisible('.ie-passage mark.tn-hl'), 'sau nộp: passage vẫn giữ highlight để xem lại'); await page.screenshot({ path: SHOT + '/tn-ielts-result.png' });
    const link = await page.getAttribute('#ieResultBody a[href^="#/submission/"]', 'href'); await page.goto(B + link); await page.waitForSelector('.ier .tn-card');
    ok((await page.textContent('.ier .tn-card')).includes('số liệu: 50.000') && (await page.$$('.ier details mark.tn-hl')).length === 2, 'trang xem lại IELTS: thẻ take note + highlight trên bài đọc');
    await page.screenshot({ path: SHOT + '/tn-ielts-review.png', fullPage: true });
    // chế độ tối
    await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); }); await page.screenshot({ path: SHOT + '/tn-ielts-review-dark.png' });
    ok(errors.length === 0, 'không có lỗi console / pageerror: ' + errors.join(' | '));
    console.log('\nE2E TAKE NOTE: ĐẠT');
  } catch (e) { console.error('\nLỖI:', e.message, '\nconsole:', errors); await page.screenshot({ path: SHOT + '/tn-fail.png' }); process.exitCode = 1; }
  await browser.close(); api.close(); web.close();
})();
