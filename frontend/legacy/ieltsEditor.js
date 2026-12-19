/** root = markup do pages/ielts.js dựng; D = { title, subject, duration (null = không đếm giờ), quiz (dạng dễ sửa của đề) };
 *  host = { uploadImage(file)→id, uploadAudio(file,onProgress)→manifest, loadAudio(manifest,onProgress)→url, save(body)→Promise, done(), sampleUrl }. Trả về hàm dọn dẹp. */
export function mountIeltsEditor(root, D, host) {
    var F = window.IeltsFraction;
    var $ = function (id) { return root.querySelector('#' + id); };
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    var SKILLS = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };
    var PART_LABEL = { listening: 'Part', reading: 'Passage', writing: 'Task', speaking: 'Part' };
    var TYPES = { listening: ['mcq', 'tfng', 'completion', 'short', 'matching'], reading: ['mcq', 'tfng', 'completion', 'short', 'matching'], writing: ['writing'], speaking: ['speaking'] };
    var TYPE_NAME = { mcq: 'Trắc nghiệm A/B/C/D', tfng: 'True / False / Not Given', completion: 'Điền chỗ trống (form / notes / sentences)', short: 'Trả lời ngắn', matching: 'Nối (headings / map / diagram…)', writing: 'Writing', speaking: 'Speaking' };
    var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var S = { sections: [] };
    var dirty = false;

    // ---------- chuẩn hoá dữ liệu nạp vào ----------
    function norm(sections) {
        (sections || []).forEach(function (s) {
            (s.parts || []).forEach(function (p) {
                (p.groups || []).forEach(function (g) {
                    if (g.type === 'matching') g.options = (g.options || []).map(function (o) { return typeof o === 'object' ? o.text : o; });
                    (g.questions || []).forEach(function (q) {
                        if (g.type === 'mcq') q.options = (q.options || []).map(function (o) { return typeof o === 'object' ? o.text : o; });
                        if (g.type === 'short' && Array.isArray(q.answers)) q.answers = q.answers.join('|');
                        if (g.type === 'speaking' && Array.isArray(q.bullets)) q.bullets = q.bullets.join('\n');
                        if (q.explanationHtml && !q.explanation) q.explanation = q.explanationHtml;
                    });
                });
            });
        });
        return sections || [];
    }
    function newGroup(type) {
        var g = { type: type, title: '', note: '' };
        if (type === 'writing' || type === 'speaking') { g.questions = [newQ(type)]; return g; }
        g.ppq = '1';
        if (type === 'tfng') g.variant = 'tfng';
        if (type === 'completion') { g.layout = 'sentences'; g.lines = [{ label: '', text: '' }]; }
        else if (type === 'matching') { g.options = ['', '']; g.reuse = true; g.questions = [newQ(type)]; }
        else g.questions = [newQ(type)];
        return g;
    }
    function newQ(type) {
        if (type === 'mcq') return { text: '', options: ['', '', '', ''], correct: [] };
        if (type === 'tfng') return { text: '', correct: '' };
        if (type === 'short') return { text: '', answers: '' };
        if (type === 'matching') return { text: '', correct: '' };
        if (type === 'writing') return { prompt: '', minWords: 120, maxWords: 0, points: '10', sampleHtml: '' };
        return { kind: 'question', prompt: '', bullets: '', prepSeconds: 60, points: '1' };
    }
    function newSection(skill) {
        var idx = S.sections.length;
        var s = { skill: skill, title: String.fromCharCode(65 + idx) + '. ' + SKILLS[skill].toUpperCase(), maxScore: '10', instructionsHtml: '', parts: [] };
        s.parts.push(newPart(skill, 1)); return s;
    }
    function newPart(skill, n) { return { title: PART_LABEL[skill] + ' ' + n, note: '', passageTitle: '', passage: '', image: '', groups: [] }; }

    // ---------- tiện ích giao diện ----------
    function field(label, el, cls) { var l = h('label', cls); l.appendChild(document.createTextNode(label)); l.appendChild(el); return l; }
    function txt(obj, key, ph, type) {
        var i = document.createElement('input'); i.type = type || 'text'; i.value = obj[key] == null ? '' : obj[key]; if (ph) i.placeholder = ph;
        i.oninput = function () { obj[key] = i.value; dirty = true; updateLive(); }; return i;
    }
    function area(obj, key, ph, rows) {
        var t = document.createElement('textarea'); t.rows = rows || 2; t.value = obj[key] == null ? '' : obj[key]; if (ph) t.placeholder = ph;
        t.oninput = function () { obj[key] = t.value; dirty = true; }; return t;
    }
    function btn(text, fn, cls) { var b = h('button', 'ie-mini' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.onclick = fn; return b; }
    function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; rerender(); }
    function remove(arr, i, what) { if (confirm('Xoá ' + what + '?')) { arr.splice(i, 1); rerender(); } }
    function tools(arr, i, what) {
        var d = h('span'); d.appendChild(btn('↑', function () { move(arr, i, -1); })); d.appendChild(btn('↓', function () { move(arr, i, 1); }));
        d.appendChild(btn('🗑', function () { remove(arr, i, what); }, 'del')); return d;
    }

    // ---------- điểm: tính trực tiếp bằng phân số ----------
    function units(g, q) { return g.type === 'mcq' ? Math.max(1, (q.correct || []).length) : 1; }
    function secRaw(sec) {
        var tot = F.ZERO, n = 0;
        sec.parts.forEach(function (p) { p.groups.forEach(function (g) {
            var ppq = F.parse(g.ppq) || F.ONE;
            if (g.type === 'writing' || g.type === 'speaking') (g.questions || []).forEach(function (q) { tot = F.add(tot, F.parse(q.points) || F.parse('10')); n++; });
            else if (g.type === 'completion') { var k = 0; (g.lines || []).forEach(function (l) { var m = String(l.text || '').match(/\{\{[^{}]*\}\}/g); k += m ? m.length : 0; }); tot = F.add(tot, F.mul(ppq, F.fromInt(k))); n += k; }
            else (g.questions || []).forEach(function (q) { var u = units(g, q); tot = F.add(tot, F.mul(ppq, F.fromInt(u))); n += u; });
        }); });
        return { total: tot, n: n };
    }
    var liveEls = [];
    function updateLive() {
        liveEls.forEach(function (x) { x(); });
        var n = 0; S.sections.forEach(function (s) { n += secRaw(s).n; });
        $('ieSummary').textContent = S.sections.length ? S.sections.length + ' kỹ năng • ' + n + ' câu / mục' : 'Chưa có kỹ năng nào';
        var m = F.parse($('fMax').value); $('fMaxHint').textContent = m ? 'Thang cả bài = ' + F.show(m) + '. Điểm cả bài = tổng điểm các kỹ năng quy về thang này (phân số chính xác).' : '⚠ Thang điểm không hợp lệ — nhập 10, 6.788 hoặc 7/8.';
    }

    // ---------- tải ảnh (mã hoá phía máy chủ bằng khoá riêng của tài khoản) ----------
    function uploadImage(file) { return host.uploadImage(file); }
    function imageField(obj, key, label) {
        var wrap = h('label', 'ie-wide'); wrap.appendChild(document.createTextNode(label || 'Ảnh (tải lên, tự mã hoá)'));
        var row = h('div'); row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
        var i = txt(obj, key, 'mã ảnh (tự điền khi tải lên)'); i.style.flex = '1 1 240px'; row.appendChild(i);
        var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.style.display = 'none';
        var st = h('span', 'ie-hint'); 
        var b = btn('🔒 Tải ảnh lên', function () { f.click(); }); row.appendChild(b); row.appendChild(f); wrap.appendChild(row); wrap.appendChild(st);
        f.onchange = function () {
            if (!f.files[0]) return; st.textContent = '⏳ Đang mã hoá & tải…';
            uploadImage(f.files[0]).then(function (url) { obj[key] = url; i.value = url; st.textContent = '✓ Đã tải ảnh (mã hoá).'; dirty = true; })
                .catch(function (e) { st.textContent = '❌ ' + e.message; });
            f.value = '';
        };
        return wrap;
    }

    // ---------- audio từng Part ----------
    function audioBox(part) {
        var box = h('div', 'ie-audio'); box.appendChild(h('b', '', '🎧 Audio của ' + (part.title || 'Part') + ' — tải riêng, mã hoá như ảnh'));
        var st = h('div', 'st'), pr = document.createElement('progress'); pr.max = 100; pr.value = 0; pr.style.display = 'none';
        var prev = document.createElement('audio'); prev.controls = true; prev.style.cssText = 'width:100%;margin-top:6px;display:none';
        function show() {
            var a = part.audio;
            if (a && a.enc) st.textContent = '🔒 Đã mã hoá: ' + (a.name || 'audio') + ' • ' + Math.round((a.bytes || 0) / 1048576 * 10) / 10 + 'MB • ' + a.frames.length + ' khung';
            else if (a && a.url) st.textContent = '🔗 Link ngoài: ' + a.url;
            else st.textContent = 'Chưa có audio.';
        }
        show(); box.appendChild(st);
        var f = document.createElement('input'); f.type = 'file'; f.accept = 'audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac'; f.style.display = 'none';
        var row = h('div'); row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px';
        row.appendChild(btn('🔒 Tải audio lên (mã hoá)', function () {
            f.click();
        }));
        row.appendChild(btn('▶ Nghe thử', function () {
            if (!part.audio) return; st.textContent = '⏳ Đang tải & giải mã…';
            host.loadAudio(part.audio, function (p, m) { st.textContent = m || ('…' + p + '%'); })
                .then(function (u) { prev.src = u; prev.style.display = 'block'; show(); }).catch(function (e) { st.textContent = '❌ ' + e.message; });
        }));
        row.appendChild(btn('🗑 Bỏ audio', function () { part.audio = null; prev.style.display = 'none'; show(); dirty = true; }, 'del'));
        box.appendChild(row); box.appendChild(f);
        var lk = document.createElement('input'); lk.type = 'text'; lk.placeholder = '…hoặc dán link audio ngoài (https://raw.githubusercontent.com/…)'; lk.style.cssText = 'width:100%;margin-top:6px;padding:6px 9px;border:1px solid #d7d7d7;border-radius:6px';
        lk.onchange = function () { var v = lk.value.trim(); part.audio = v ? { url: v } : null; show(); dirty = true; };
        box.appendChild(lk); box.appendChild(pr); box.appendChild(prev);
        f.onchange = function () {
            var file = f.files[0]; f.value = ''; if (!file) return;
            pr.style.display = 'block'; pr.value = 0;
            host.uploadAudio(file, function (p, m) { pr.value = p; st.textContent = '⏳ ' + (m || p + '%'); })
                .then(function (man) { part.audio = man; pr.style.display = 'none'; show(); dirty = true; })
                .catch(function (e) { pr.style.display = 'none'; st.textContent = '❌ ' + e.message; });
        };
        return box;
    }

    // ---------- dán hàng loạt ----------
    function parseBulk(type, text) {
        var out = [], cur = null, lines = String(text || '').replace(/\r/g, '').split('\n');
        function push() { if (cur && (cur.text || '').trim()) out.push(cur); cur = null; }
        lines.forEach(function (raw) {
            var line = raw.trim(); if (!line) return;
            var ans = line.match(/^(?:đáp án|dap an|answer|ans|key)\s*[:：\-]\s*(.+)$/i);
            if (ans && cur) {
                var a = ans[1].trim();
                if (type === 'mcq') cur.correct = a.toUpperCase().replace(/[^A-Z]/g, '').split('').filter(function (x, i, arr) { return arr.indexOf(x) === i; });
                else if (type === 'tfng') cur.correct = a.toUpperCase().replace(/^NG$/, 'NOT GIVEN').replace(/^T$/, 'TRUE').replace(/^F$/, 'FALSE').replace(/^Y$/, 'YES').replace(/^N$/, 'NO');
                else if (type === 'matching') cur.correct = a.toUpperCase().slice(0, 1);
                else cur.answers = a;
                return;
            }
            var q = line.match(/^(?:câu\s*)?(\d+)\s*[.):]\s*(.+)$/i);
            if (q) { push(); cur = JSON.parse(JSON.stringify(newQ(type))); cur.text = q[2]; if (type === 'mcq') cur.options = []; return; }
            var o = line.match(/^([A-Za-z])\s*[.)]\s*(.+)$/);
            if (o && cur && type === 'mcq') { cur.options.push(o[2]); return; }
            if (cur) cur.text += ' ' + line;
        });
        push(); return out;
    }

    // ---------- dựng giao diện ----------
    function rerender() { render(); updateLive(); if (root.querySelector('#fDuration')) syncTimer(); }
    function render() {
        var box = $('ieSections'); box.textContent = ''; liveEls = [];
        S.sections.forEach(function (s, si) { box.appendChild(sectionEl(s, si)); });
    }
    function sectionEl(s, si) {
        var el = h('div', 'ie-sec'), hd = h('div', 'ie-sec-h');
        hd.appendChild(h('span', 'badge', String.fromCharCode(65 + si) + ' • ' + SKILLS[s.skill]));
        hd.appendChild(field('Tên hiển thị', txt(s, 'title')));
        var mx = txt(s, 'maxScore', '10 hoặc 7/8'); mx.style.width = '110px'; hd.appendChild(field('Điểm tối đa kỹ năng', mx));
        var live = h('span', 'ie-live'); liveEls.push(function () {
            var m = F.parse(s.maxScore), r = secRaw(s);
            live.className = 'ie-live' + (m ? '' : ' bad');
            live.textContent = !m ? '⚠ điểm không hợp lệ' : (F.isZero(r.total) ? 'Chưa có câu' : 'Tổng ' + F.show(r.total) + ' điểm thô → mỗi 1 điểm thô = ' + F.show(F.div(m, r.total)) + ' điểm');
        }); hd.appendChild(live);
        if (s.skill !== 'speaking') {      // Speaking đang bảo trì → không có đồng hồ riêng
            var du = txt(s, 'duration', 'phút', 'number'); du.min = 1; du.max = 600; du.step = 1; du.style.width = '84px'; du.className = 'ie-secdur'; du.disabled = timerMode() !== 'section';
            du.title = 'Chỉ nhập được khi chọn “Đếm giờ riêng từng phần”';
            var dl = field('⏱ Thời gian riêng (phút)', du); dl.className = 'ie-secdur-f'; hd.appendChild(dl);
        }
        var sp = h('span'); sp.style.flex = '1'; hd.appendChild(sp); hd.appendChild(tools(S.sections, si, 'kỹ năng này'));
        el.appendChild(hd);
        var body = h('div', 'ie-body');
        var ins = area(s, 'instructionsHtml', 'Hướng dẫn chung của kỹ năng (tuỳ chọn, HTML ngắn)', 2); ins.style.width = '100%'; body.appendChild(ins);
        s.parts.forEach(function (p, pi) { body.appendChild(partEl(s, p, pi)); });
        body.appendChild(btn('＋ Thêm ' + PART_LABEL[s.skill], function () { s.parts.push(newPart(s.skill, s.parts.length + 1)); rerender(); }));
        el.appendChild(body); return el;
    }
    function partEl(s, p, pi) {
        var el = h('div', 'ie-part'), hd = h('div', 'ie-part-h');
        hd.appendChild(field(PART_LABEL[s.skill], txt(p, 'title')));
        var sp = h('span'); sp.style.flex = '1'; hd.appendChild(sp); hd.appendChild(tools(s.parts, pi, 'phần này')); el.appendChild(hd);
        var body = h('div', 'ie-body');
        var r1 = h('div', 'ie-row'); r1.appendChild(field('Ghi chú / hướng dẫn của phần (HTML ngắn)', area(p, 'note', '', 2), 'ie-wide')); body.appendChild(r1);
        if (s.skill === 'listening') body.appendChild(audioBox(p));
        if (s.skill === 'reading') {
            var r2 = h('div', 'ie-row'); r2.appendChild(field('Tiêu đề bài đọc', txt(p, 'passageTitle'), 'ie-wide')); body.appendChild(r2);
            var r3 = h('div', 'ie-row'); r3.appendChild(field('Nội dung bài đọc (HTML: <p>, <br>, <b>…)', area(p, 'passage', '', 8), 'ie-wide')); body.appendChild(r3);
        }
        if (s.skill === 'listening') { var r4 = h('div', 'ie-row'); r4.appendChild(field('Transcript (chỉ hiện sau khi nộp — tuỳ chọn)', area(p, 'transcript', '', 3), 'ie-wide')); body.appendChild(r4); }
        var ri = h('div', 'ie-row'); ri.appendChild(imageField(p, 'image', 'Ảnh của phần (map / biểu đồ…)')); body.appendChild(ri);
        p.groups.forEach(function (g, gi) { body.appendChild(groupEl(s, p, g, gi)); });
        var bar = h('div', 'ie-addbar'); bar.appendChild(h('span', '', 'Thêm dạng bài:'));
        TYPES[s.skill].forEach(function (t) { bar.appendChild(btn('＋ ' + TYPE_NAME[t], function () { p.groups.push(newGroup(t)); rerender(); })); });
        body.appendChild(bar); el.appendChild(body); return el;
    }
    function groupEl(s, p, g, gi) {
        var el = h('div', 'ie-grp'), hd = h('div', 'ie-grp-h');
        hd.appendChild(h('b', '', 'Dạng ' + (gi + 1) + ': ' + TYPE_NAME[g.type]));
        var sp = h('span'); sp.style.flex = '1'; hd.appendChild(sp); hd.appendChild(tools(p.groups, gi, 'dạng bài này')); el.appendChild(hd);
        var r = h('div', 'ie-row'); r.appendChild(field('Yêu cầu / đề dẫn (HTML ngắn)', area(g, 'title', 'Choose the correct answer, A, B or C.', 2), 'ie-wide'));
        if (g.type !== 'writing' && g.type !== 'speaking') {
            var pp = txt(g, 'ppq', '1 hoặc 1/2'); pp.style.width = '90px'; r.appendChild(field('Điểm thô / câu', pp));
            var lv = h('span', 'ie-live'); liveEls.push(function () {
                var m = F.parse(g.ppq), sec = F.parse(s.maxScore), t = secRaw(s).total;
                lv.className = 'ie-live' + (m ? '' : ' bad');
                lv.textContent = !m ? '⚠ không hợp lệ' : (sec && !F.isZero(t) ? '1 câu đúng = ' + F.show(F.div(F.mul(m, sec), t)) + ' điểm' : '');
            }); r.appendChild(lv);
        }
        el.appendChild(r);
        var r2 = h('div', 'ie-row'); r2.appendChild(imageField(g, 'image', 'Ảnh của dạng bài (tuỳ chọn)')); el.appendChild(r2);
        if (g.type === 'tfng') {
            var vs = document.createElement('select'); [['tfng', 'True / False / Not Given'], ['ynng', 'Yes / No / Not Given']].forEach(function (o) { var op = h('option', '', o[1]); op.value = o[0]; vs.appendChild(op); });
            vs.value = g.variant || 'tfng'; vs.onchange = function () { g.variant = vs.value; (g.questions || []).forEach(function (q) { q.correct = ''; }); rerender(); };
            var rv = h('div', 'ie-row'); rv.appendChild(field('Kiểu', vs)); el.appendChild(rv);
        }
        if (g.type === 'completion') el.appendChild(completionEl(g));
        else if (g.type === 'matching') { el.appendChild(matchingOpts(g)); el.appendChild(qList(g)); }
        else el.appendChild(qList(g));
        if (['mcq', 'tfng', 'short', 'matching'].indexOf(g.type) !== -1) el.appendChild(bulkEl(g));
        return el;
    }
    function completionEl(g) {
        var box = h('div');
        var sel = document.createElement('select'); [['sentences', 'Câu (sentences)'], ['notes', 'Ghi chú (notes)'], ['form', 'Biểu mẫu (form: nhãn | nội dung)']].forEach(function (o) { var op = h('option', '', o[1]); op.value = o[0]; sel.appendChild(op); });
        sel.value = g.layout || 'sentences'; sel.onchange = function () { g.layout = sel.value; rerender(); };
        var r = h('div', 'ie-row'); r.appendChild(field('Bố cục', sel)); box.appendChild(r);
        box.appendChild(h('div', 'ie-hint', 'Viết chỗ trống là {{đáp án}} — nhiều đáp án chấp nhận ngăn cách bằng | , ví dụ: {{half past nine|9.30}}. Mỗi {{ }} là một câu.'));
        var lines = h('div', 'ie-lines');
        (g.lines || []).forEach(function (l, i) {
            var ln = h('div', 'ln');
            if (g.layout === 'form') { var lb = txt(l, 'label', 'Nhãn (vd Day)'); ln.appendChild(lb); }
            var ta = area(l, 'text', g.layout === 'form' ? 'Nội dung, vd {{Friday}}' : 'Câu có {{đáp án}}', 1); ln.appendChild(ta);
            if (g.layout === 'notes') { var ck = document.createElement('input'); ck.type = 'checkbox'; ck.checked = !!l.heading; ck.title = 'Tiêu đề nhóm'; ck.onchange = function () { l.heading = ck.checked; }; ln.appendChild(ck); ln.appendChild(h('small', '', 'tiêu đề')); }
            ln.appendChild(tools(g.lines, i, 'dòng này')); lines.appendChild(ln);
        });
        box.appendChild(lines); box.appendChild(btn('＋ Thêm dòng', function () { g.lines.push({ label: '', text: '' }); rerender(); }));
        return box;
    }
    function matchingOpts(g) {
        var box = h('div', 'ie-q'); box.appendChild(h('div', 'qh', 'Bảng lựa chọn (A, B, C…)'));
        g.options.forEach(function (o, i) {
            var row = h('div', 'opt'); row.appendChild(h('b', '', LETTERS[i] + '.'));
            var inp = document.createElement('input'); inp.type = 'text'; inp.value = o; inp.oninput = function () { g.options[i] = inp.value; }; row.appendChild(inp);
            row.appendChild(btn('✕', function () { g.options.splice(i, 1); (g.questions || []).forEach(function (q) { q.correct = ''; }); rerender(); }, 'del')); box.appendChild(row);
        });
        box.appendChild(btn('＋ Thêm lựa chọn', function () { if (g.options.length < 26) { g.options.push(''); rerender(); } }));
        var ck = document.createElement('input'); ck.type = 'checkbox'; ck.checked = g.reuse !== false; ck.onchange = function () { g.reuse = ck.checked; };
        var l = h('label'); l.style.cssText = 'margin-left:12px;font-size:13px'; l.appendChild(ck); l.appendChild(document.createTextNode(' Một lựa chọn dùng được nhiều lần')); box.appendChild(l);
        return box;
    }
    function qList(g) {
        var box = h('div'); box.appendChild(h('div', 'ie-hint', 'Số câu không giới hạn — bấm “＋ Thêm câu” bao nhiêu lần tuỳ ý, hoặc dán hàng loạt ở dưới.'));
        (g.questions || []).forEach(function (q, i) { box.appendChild(qEl(g, q, i)); });
        box.appendChild(btn('＋ Thêm ' + (g.type === 'writing' || g.type === 'speaking' ? 'mục' : 'câu'), function () { g.questions.push(newQ(g.type)); rerender(); }));
        return box;
    }
    function qEl(g, q, i) {
        var el = h('div', 'ie-q'), hd = h('div', 'qh');
        hd.appendChild(h('span', '', (g.type === 'writing' || g.type === 'speaking' ? 'Mục ' : 'Câu ') + (i + 1))); hd.appendChild(h('span', 'sp')); hd.appendChild(tools(g.questions, i, 'câu này')); el.appendChild(hd);
        if (g.type === 'writing') {
            var rp = h('div', 'ie-row'); rp.appendChild(field('Đề bài viết (HTML ngắn)', area(q, 'prompt', '', 5), 'ie-wide')); el.appendChild(rp);
            var rw = h('div', 'ie-row'); var mn = txt(q, 'minWords', '', 'number'), mxw = txt(q, 'maxWords', '', 'number'), pt = txt(q, 'points', '10 hoặc 7/8');
            [mn, mxw, pt].forEach(function (x) { x.style.width = '100px'; });
            rw.appendChild(field('Tối thiểu (từ)', mn)); rw.appendChild(field('Tối đa (0 = không giới hạn)', mxw)); rw.appendChild(field('Điểm tối đa của đề', pt)); el.appendChild(rw);
            el.appendChild(imageField(q, 'image', 'Ảnh kèm đề (tuỳ chọn)'));
            var rs = h('div', 'ie-row'); rs.appendChild(field('Bài mẫu (AI dùng làm “lời giải mẫu”; sinh viên xem sau khi nộp)', area(q, 'sampleHtml', '', 3), 'ie-wide')); el.appendChild(rs);
            return el;
        }
        if (g.type === 'speaking') {
            var ks = document.createElement('select'); [['question', 'Câu hỏi thường'], ['cue', 'Cue card (Part 2)']].forEach(function (o) { var op = h('option', '', o[1]); op.value = o[0]; ks.appendChild(op); });
            ks.value = q.kind || 'question'; ks.onchange = function () { q.kind = ks.value; rerender(); };
            var r1 = h('div', 'ie-row'); r1.appendChild(field('Loại', ks)); var pt2 = txt(q, 'points', '1'); pt2.style.width = '90px'; r1.appendChild(field('Điểm tối đa', pt2));
            if (q.kind === 'cue') { var ps = txt(q, 'prepSeconds', '', 'number'); ps.style.width = '90px'; r1.appendChild(field('Chuẩn bị (giây)', ps)); }
            el.appendChild(r1);
            var r2 = h('div', 'ie-row'); r2.appendChild(field('Câu hỏi / chủ đề', area(q, 'prompt', '', 2), 'ie-wide')); el.appendChild(r2);
            if (q.kind === 'cue') { var r3 = h('div', 'ie-row'); r3.appendChild(field('Gợi ý “You should say” (mỗi dòng một ý)', area(q, 'bullets', '', 4), 'ie-wide')); el.appendChild(r3); }
            return el;
        }
        // câu có đáp án tự chấm
        var t = area(q, 'text', g.type === 'tfng' ? 'Nhận định' : 'Nội dung câu hỏi', 2); t.style.width = '100%'; el.appendChild(t);
        if (g.type === 'mcq') {
            q.options.forEach(function (o, k) {
                var row = h('div', 'opt'), ck = document.createElement('input'); ck.type = 'checkbox'; ck.checked = (q.correct || []).indexOf(LETTERS[k]) !== -1; ck.title = 'Đáp án đúng';
                ck.onchange = function () { var c = (q.correct || []).filter(function (x) { return x !== LETTERS[k]; }); if (ck.checked) c.push(LETTERS[k]); q.correct = c.sort(); updateLive(); };
                row.appendChild(ck); row.appendChild(h('b', '', LETTERS[k] + '.'));
                var inp = document.createElement('input'); inp.type = 'text'; inp.value = o; inp.oninput = function () { q.options[k] = inp.value; }; row.appendChild(inp);
                row.appendChild(btn('✕', function () { q.options.splice(k, 1); q.correct = (q.correct || []).filter(function (x) { return LETTERS.indexOf(x) < q.options.length; }); rerender(); }, 'del')); el.appendChild(row);
            });
            el.appendChild(btn('＋ Thêm đáp án', function () { if (q.options.length < 26) { q.options.push(''); rerender(); } }));
            el.appendChild(h('div', 'ie-hint', 'Tick ô vuông ở đáp án đúng. Tick nhiều đáp án = câu chọn nhiều (mỗi đáp án đúng tính điểm riêng).'));
        } else if (g.type === 'tfng' || g.type === 'matching') {
            var opts = g.type === 'tfng' ? (g.variant === 'ynng' ? ['YES', 'NO', 'NOT GIVEN'] : ['TRUE', 'FALSE', 'NOT GIVEN']) : g.options.map(function (_, k) { return LETTERS[k]; });
            var pills = h('div'); pills.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px';
            opts.forEach(function (v) {
                var b = btn(v, function () { q.correct = v; Array.prototype.forEach.call(pills.children, function (c) { c.style.background = c === b ? '#a61c2f' : ''; c.style.color = c === b ? '#fff' : ''; }); });
                if (q.correct === v) { b.style.background = '#a61c2f'; b.style.color = '#fff'; } pills.appendChild(b);
            });
            el.appendChild(h('div', 'ie-hint', 'Chọn đáp án đúng:')); el.appendChild(pills);
        } else if (g.type === 'short') {
            el.appendChild(field('Đáp án chấp nhận (ngăn cách bằng |)', txt(q, 'answers', 'vd: robot vacuum|robot'), 'ie-wide'));
        }
        el.appendChild(field('Giải thích (tuỳ chọn, sinh viên xem sau khi nộp)', area(q, 'explanation', '', 1), 'ie-wide'));
        return el;
    }
    function bulkEl(g) {
        var d = document.createElement('details'); d.style.marginTop = '8px';
        d.appendChild(h('summary', '', '📋 Dán hàng loạt câu hỏi'));
        var ex = g.type === 'mcq' ? '1. What does the man order?\nA. soup\nB. salad\nC. fish\nĐáp án: B' : (g.type === 'tfng' ? '1. Wayne likes folk music.\nĐáp án: NG' : (g.type === 'short' ? '1. What time is the meeting?\nĐáp án: 9.30|half past nine' : '1. Paragraph one\nĐáp án: C'));
        d.appendChild(h('div', 'ie-hint', 'Mỗi câu: dòng “1. nội dung”' + (g.type === 'mcq' ? ', các dòng “A. …”' : '') + ', dòng “Đáp án: …”. Ví dụ:\n' + ex));
        var t = document.createElement('textarea'); t.className = 'ie-bulk'; t.placeholder = ex; d.appendChild(t);
        var row = h('div'); row.appendChild(btn('➕ Thêm các câu đã dán', function () {
            var qs = parseBulk(g.type, t.value); if (!qs.length) { alert('Không nhận ra câu nào. Kiểm tra định dạng “1. …”.'); return; }
            if (g.questions.length === 1 && !(g.questions[0].text || '').trim()) g.questions = [];
            qs.forEach(function (q) { g.questions.push(q); }); t.value = ''; rerender();
        })); d.appendChild(row); return d;
    }

    // ---------- lưu ----------
    function clean() {
        var copy = JSON.parse(JSON.stringify(S.sections));
        copy.forEach(function (s) { s.parts.forEach(function (p) { p.groups.forEach(function (g) {
            (g.questions || []).forEach(function (q) { if (q.explanation !== undefined) { q.explanationHtml = q.explanation; delete q.explanation; } });
            (g.lines || []).forEach(function (l) { if (l.explanation !== undefined) { l.explanationHtml = l.explanation; } });
        }); }); });
        return copy;
    }
    function showErr(list) {
        var b = $('ieErrors'); b.textContent = '';
        if (!list || !list.length) { b.hidden = true; return; }
        b.hidden = false; var ul = h('ul'); list.slice(0, 60).forEach(function (e) { ul.appendChild(h('li', '', typeof e === 'string' ? e : e.msg)); }); b.appendChild(ul); b.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    function timerMode() { var r = root.querySelector('input[name="fTimerMode"]:checked'); return r ? r.value : 'shared'; }
    function isUntimed() { return timerMode() === 'untimed'; }
    /** Chung → chỉ ô thời gian chung được nhập; Riêng → chỉ các ô thời gian của từng kỹ năng; Không đếm giờ → khoá hết. */
    function syncTimer() {
        var m = timerMode();
        $('fDuration').disabled = m !== 'shared';
        root.querySelectorAll('.ie-secdur').forEach(function (i) { i.disabled = m !== 'section'; });
        var hint = $('fTimerHint');
        if (hint) hint.textContent = m === 'shared' ? 'Thời gian chung cho cả bài (không đặt được thời gian riêng từng phần). Ở phần Writing đồng hồ tạm dừng cho tới khi kết nối được AI.'
            : m === 'section' ? 'Mỗi kỹ năng có đồng hồ riêng — nhập số phút ở ô “Thời gian riêng” trong từng kỹ năng A, B, C… (không dùng thời gian chung).' : 'Bài không giới hạn thời gian.';
    }
    var saving = false;
    $('btnSave').onclick = function () {
        if (saving) return; $('ieOk').hidden = true;
        var errs = [];
        if (!$('fSubject').value.trim()) errs.push('Chưa nhập môn học.');
        if (!$('fTitle').value.trim()) errs.push('Chưa nhập tiêu đề.');
        if (!S.sections.length) errs.push('Cần ít nhất 1 kỹ năng.');
        if (!F.parse($('fMax').value)) errs.push('Thang điểm cả bài không hợp lệ (vd 10, 6.788, 7/8).');
        S.sections.forEach(function (s, i) { if (!F.parse(s.maxScore)) errs.push('Kỹ năng ' + (i + 1) + ': điểm tối đa không hợp lệ.'); });
        var mode = timerMode(), secTotal = 0;
        if (mode === 'section') S.sections.forEach(function (s, i) {
            if (s.skill === 'speaking') return;
            var d = Number(s.duration);
            if (!(Number.isInteger(d) && d >= 1 && d <= 600)) errs.push('Kỹ năng ' + String.fromCharCode(65 + i) + ': nhập thời gian riêng (số phút nguyên 1–600) hoặc chuyển sang “Đếm giờ chung”.'); else secTotal += d;
        });
        if (errs.length) { showErr(errs); return; }
        showErr([]); saving = true; var old = this.textContent; this.disabled = true; this.textContent = 'Đang lưu…'; var me = this;
        var body = {
            kind: 'ielts', subject: $('fSubject').value.trim(), title: $('fTitle').value.trim(),
            maxScore: $('fMax').value.trim(), timerMode: mode,
            duration: mode === 'untimed' ? null : mode === 'section' ? secTotal : Number($('fDuration').value) || 60,
            contentHtml: $('fDesc').value, sections: clean()
        };
        if (mode !== 'section') body.sections.forEach(function (s) { delete s.duration; });
        host.save(body)
            .then(function () {
                dirty = false; var o = $('ieOk'); o.hidden = false; o.textContent = '✓ Đã lưu bài IELTS.'; setTimeout(function () { host.done(); }, 700);
            }).catch(function (e) { showErr(e.errors && e.errors.length ? e.errors : [e.message || 'Lưu thất bại.']); })
            .then(function () { saving = false; me.disabled = false; me.textContent = old; });
    };

    // ---------- dán lệnh từ AI ----------
    (function () {
        var P = window.IeltsPrompts, sel = $('ieAiSkill'); if (!P || !sel) return;
        function showPrompt() { $('iePrompt').value = P.get(sel.value); }
        sel.onchange = showPrompt; showPrompt();
        $('ieCopyPrompt').onclick = function () {
            var t = $('iePrompt'); t.select();
            (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(function () { alert('Đã sao chép prompt.'); }, function () { try { document.execCommand('copy'); alert('Đã sao chép prompt.'); } catch (e) { alert('Hãy tự copy ô prompt.'); } });
        };
        $('ieImport').onclick = function () {
            var r; try { r = P.parse($('iePaste').value); } catch (e) { showErr([e.message]); return; }
            var added = 0, replaced = 0;
            norm(r.sections).forEach(function (s) {
                if (s.maxScore == null || s.maxScore === '') s.maxScore = '10';
                if (!s.title) s.title = SKILLS[s.skill].toUpperCase();
                s.instructionsHtml = s.instructionsHtml || '';
                var at = $('ieReplace').checked ? S.sections.findIndex(function (x) { return x.skill === s.skill; }) : -1;
                if (at >= 0) { S.sections[at] = s; replaced++; } else { S.sections.push(s); added++; }
                s.title = String(s.title).replace(/^[A-H]\s*[.)]\s*/, ''); s.title = String.fromCharCode(65 + (at >= 0 ? at : S.sections.length - 1)) + '. ' + s.title;
            });
            dirty = true; $('iePaste').value = ''; rerender();
            showErr([]); var o = $('ieOk'); o.hidden = false;
            o.textContent = '✓ Đã ' + (added ? 'thêm ' + added : '') + (added && replaced ? ' và ' : '') + (replaced ? 'thay ' + replaced : '') + ' kỹ năng.' + (r.warnings.length ? ' Lưu ý: ' + r.warnings.join(' • ') : '') + ' Hãy kiểm tra đáp án và tải audio cho từng Part Listening.';
        };
    })();

    // ---------- khởi động ----------
    root.querySelectorAll('[data-addskill]').forEach(function (b) { b.onclick = function () { S.sections.push(newSection(b.getAttribute('data-addskill'))); rerender(); }; });
    $('btnSample').onclick = function () {
        if (S.sections.length && !confirm('Thay toàn bộ nội dung hiện có bằng đề mẫu?')) return;
        fetch(host.sampleUrl, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
            S.sections = norm(d.sections); if (!$('fTitle').value.trim()) $('fTitle').value = 'PRE-IELTS — Đề cương 1'; $('fMax').value = d.maxScore || '10'; rerender();
            alert('Đã nạp đề mẫu. Hãy tải audio cho từng Part Listening và điền đáp án phần Listening (đề cương gốc không kèm đáp án).');
        }).catch(function (e) { alert('Không nạp được đề mẫu: ' + e.message); });
    };
    $('fMax').addEventListener('input', updateLive);
    root.querySelectorAll('input[name="fTimerMode"]').forEach(function (r) { r.onchange = function () { dirty = true; syncTimer(); }; });
    $('fSubject').value = D.subject || '';
    $('fTitle').value = D.title || ''; $('fDuration').value = D.duration || 60; $('fDesc').value = D.contentHtml || '';
    (function () {      // chế độ giờ đã lưu: không đếm giờ / riêng từng phần / chung (mặc định, cả bài cũ chưa có timerMode)
        var m = D.duration === null ? 'untimed' : (D.quiz && D.quiz.timerMode === 'section' ? 'section' : 'shared');
        var r = root.querySelector('input[name="fTimerMode"][value="' + m + '"]'); if (r) r.checked = true;
        if (m === 'section') $('fDuration').value = 60;
    })();
    var q0 = D.quiz;
    $('fMax').value = (q0 && q0.maxScore) || '10';
    S.sections = q0 ? norm(q0.sections) : [];
    if (D.quiz && D.quiz.contentHtml) $('fDesc').value = D.quiz.contentHtml;
    rerender();
    function onUnload(e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } }
    window.addEventListener('beforeunload', onUnload);
    return function () { window.removeEventListener('beforeunload', onUnload); };
}
