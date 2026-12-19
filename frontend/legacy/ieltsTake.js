import { createTakeNote, renderNotesCard } from './takeNote.js';

/** root = phần tử chứa markup (pages/ielts.js dựng); CFG = { itemId, userId, title, duration, quiz (view cho sinh viên), readOnly }. Trả về hàm dọn dẹp. */
export function mountIeltsTake(root, CFG, host) {
    var Q = CFG.quiz, SECS = Q.sections || [];
    var $ = function (id) { return root.querySelector('#' + id); };
    var destroyed = false;
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    var LETTER = 'ABCDEFGH';
    var SKILL_LABEL = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };
    var KEY = 'ielts:' + CFG.itemId + ':' + (CFG.userId || '');

    // Chế độ giờ: 'none' (không đếm) | 'shared' (1 đồng hồ chung — mặc định) | 'section' (mỗi kỹ năng A/B/C… một đồng hồ riêng, không dùng chung)
    var MODE = !CFG.duration ? 'none' : (Q.timerMode === 'section' && SECS.some(function (s) { return s.duration; }) ? 'section' : 'shared');
    var st = { started: false, submitted: false, submitting: false, sec: 0, part: 0, answers: {}, timeLeft: MODE === 'shared' ? CFG.duration * 60 : null,
        secLeft: {}, secDone: {}, aiOk: false, aiChecking: false, tick: null, timeUp: false };
    if (MODE === 'section') SECS.forEach(function (s) { if (s.duration && !s.maintenance) st.secLeft[s.id] = s.duration * 60; });

    // ---------- Take note (bôi đen → highlight / ghi chú; lưu nháp, gửi kèm khi nộp) ----------
    var tn = createTakeNote({ storageKey: KEY, context: function () {
        var s = curSec(); if (!s || s.maintenance) return '';
        var p = (s.parts || [])[st.part];
        return LETTER[st.sec] + '. ' + secLabel(s) + (p && p.title ? ' · ' + p.title : '');
    } });
    function zlabel(extra) { var s = curSec(); return LETTER[st.sec] + '. ' + secLabel(s) + (extra ? ' · ' + extra : ''); }
    function zone(node, key, label) { node.setAttribute('data-tn-zone', key); node.setAttribute('data-tn-label', label); return node; }

    // ---------- nháp ----------
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify({ a: st.answers, t: st.timeLeft, sl: st.secLeft, sd: st.secDone, m: MODE, at: Date.now() })); } catch (e) { /* ignore */ }
    }
    function restore() {
        try {
            var d = JSON.parse(localStorage.getItem(KEY) || 'null');
            if (!d || Date.now() - d.at > 7 * 864e5) return;
            st.answers = d.a || {};
            if (MODE === 'shared' && typeof d.t === 'number') st.timeLeft = d.t;
            if (MODE === 'section' && d.m === 'section') { Object.keys(st.secLeft).forEach(function (k) { if (d.sl && typeof d.sl[k] === 'number') st.secLeft[k] = d.sl[k]; if (d.sd && d.sd[k]) st.secDone[k] = true; }); }
        } catch (e) { /* ignore */ }
    }
    function clearDraft() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } tn.clearDraft(); }

    // ---------- tiện ích ----------
    function words(s) { var m = String(s || '').trim().match(/\S+/g); return m ? m.length : 0; }
    function setAns(id, v) {
        var empty = v == null || v === '' || (Array.isArray(v) && !v.length);
        if (empty) delete st.answers[id]; else st.answers[id] = v;
        save(); refreshPalette();
        var row = root.querySelector('[data-qid="' + id + '"]'); if (row) row.classList.toggle('done', !empty);
    }
    function isDone(id) { var v = st.answers[id]; return !!(v && (!Array.isArray(v) || v.length)); }
    function curSec() { return SECS[st.sec]; }
    function allQs(sec) { var out = []; (sec.parts || []).forEach(function (p, pi) { p.groups.forEach(function (g) { g.questions.forEach(function (q) { out.push({ q: q, g: g, pi: pi }); }); }); }); return out; }
    function secLocked() { var s = curSec(); return MODE === 'section' && !!(s && st.secDone[s.id]); }
    function locked() { return st.submitted || st.timeUp || CFG.readOnly || secLocked(); }
    function secLabel(s) { return String(s.title || SKILL_LABEL[s.skill]).replace(/^[A-H]\s*[.)]\s*/, ''); }

    // ---------- đồng hồ ----------
    function fmt(s) { var m = Math.floor(s / 60), r = s % 60; return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r; }
    function paused() { var s = curSec(); return !!(s && s.skill === 'writing' && !st.aiOk); }
    function curLeft() { if (MODE === 'shared') return st.timeLeft; var s = curSec(); return s && st.secLeft[s.id] != null ? st.secLeft[s.id] : null; }
    function renderTimer() {
        var t = $('ieTimer'), note = $('ieTimerNote'), left = curLeft();
        if (MODE === 'none' || left === null) {
            t.textContent = MODE === 'section' ? '—' : '∞'; t.className = 'timer'; note.style.display = 'none';
            if (MODE === 'section' && curSec() && curSec().maintenance) t.textContent = '—';
            return;
        }
        var s = curSec(), prefix = MODE === 'section' ? LETTER[st.sec] + ' · ' : '';
        t.textContent = prefix + fmt(Math.max(0, left));
        var p = paused();
        t.className = 'timer' + (p ? ' waiting' : (left <= 60 ? ' danger' : (left <= 300 ? ' warning' : '')));
        if (p && st.started && !st.submitted) {
            note.style.display = ''; note.textContent = '⏸ Đồng hồ đang tạm dừng — chờ kết nối AI chấm Writing. Kết nối được AI (hoặc chuyển sang phần Nghe / Đọc) thì đồng hồ chạy tiếp.';
        } else if (MODE === 'section' && s && st.secDone[s.id] && !st.submitted) {
            note.style.display = ''; note.textContent = '⏰ Phần ' + LETTER[st.sec] + ' đã hết giờ nên bị khoá (chỉ xem được). Chuyển sang phần khác hoặc bấm “Nộp bài”.';
        } else note.style.display = 'none';
    }
    function nextOpenSection() {
        for (var i = 0; i < SECS.length; i++) { var s = SECS[i]; if (!s.maintenance && !st.secDone[s.id] && st.secLeft[s.id] != null) return i; }
        return -1;
    }
    function startTick() {
        if (st.tick) return;
        st.tick = setInterval(function () {
            if (!root.isConnected) return destroy();
            if (!st.started || st.submitted || paused()) return renderTimer();
            if (MODE === 'shared') {
                st.timeLeft -= 1; if (st.timeLeft % 5 === 0) save();
                if (st.timeLeft <= 0) { st.timeLeft = 0; onTimeUp(); }
            } else if (MODE === 'section') {
                var s = curSec();
                if (s && !s.maintenance && !st.secDone[s.id] && st.secLeft[s.id] != null) {
                    st.secLeft[s.id] -= 1; if (st.secLeft[s.id] % 5 === 0) save();
                    if (st.secLeft[s.id] <= 0) { st.secLeft[s.id] = 0; onSectionTimeUp(s); }
                }
            }
            renderTimer();
        }, 1000);
    }
    function onTimeUp() {
        st.timeUp = true;
        var l = $('ieLock'); l.className = 'lock-msg show timeup'; l.textContent = '⏰ Hết giờ! Ô nhập đã khoá — hãy bấm "Nộp bài" ngay.';
        renderPanels();
    }
    /** Hết giờ MỘT kỹ năng: khoá kỹ năng đó rồi chuyển sang kỹ năng kế tiếp còn giờ; hết sạch thì khoá cả bài. */
    function onSectionTimeUp(s) {
        st.secDone[s.id] = true; save();
        var nx = nextOpenSection(), l = $('ieLock');
        if (nx < 0) { onTimeUp(); l.textContent = '⏰ Hết giờ tất cả các phần! Ô nhập đã khoá — hãy bấm "Nộp bài" ngay.'; return; }
        l.className = 'lock-msg show timeup'; l.textContent = '⏰ Hết giờ phần ' + LETTER[SECS.indexOf(s)] + ' (' + secLabel(s) + ') — đã khoá phần này và chuyển sang phần ' + LETTER[nx] + ' (' + secLabel(SECS[nx]) + ').';
        go(nx, 0);
        setTimeout(function () { if (l.textContent.indexOf('Hết giờ phần') === 0) l.className = 'lock-msg'; }, 8000);
    }

    // ---------- kiểm tra AI ----------
    function setAi(kind, text) { var p = $('ieAiPill'); p.className = 'ai-status-pill ' + kind; p.textContent = text; }
    var picker = host.mountAiPicker($('ieAiSel'), function () {      // đổi key/model → phải kiểm tra lại
        st.aiOk = false; setAi('', '🤖 Chưa kiểm tra AI'); $('ieAiMsg').textContent = 'Đổi key/model — hãy kiểm tra lại kết nối.'; renderTimer();
    });
    function checkAi() {
        if (st.aiChecking) return Promise.resolve();
        st.aiChecking = true; $('ieAiCheck').disabled = true; setAi('checking', '🤖 Đang kiểm tra AI…');
        return picker.loaded.then(function () {
            if (!picker.hasKeys()) throw new Error('Chưa có API key AI nào — vào Cài đặt → Nhà cung cấp AI để thêm.');
            return host.checkAi(picker.provider(), picker.model());
        }).then(function (d) {
            st.aiOk = true; setAi('connected', '🤖 Đã kết nối' + (d && d.model ? ' (' + d.model + ')' : '')); $('ieAiMsg').textContent = d && d.ms ? 'model ' + d.model + ' · ' + d.ms + 'ms' : '';
        }).catch(function (e) {
            st.aiOk = false; setAi('error', '🤖 Chưa kết nối AI'); $('ieAiMsg').textContent = e.message;
        }).then(function () { st.aiChecking = false; $('ieAiCheck').disabled = false; renderTimer(); });
    }
    function syncAiBar() { $('ieAi').style.display = (curSec() && curSec().skill === 'writing') ? '' : 'none'; }

    // ---------- dựng đề ----------
    var audioEls = [];
    function renderTabs() {
        var box = $('ieTabs'); box.textContent = '';
        SECS.forEach(function (s, i) {
            var b = h('button', 'ie-tab' + (i === st.sec ? ' active' : '') + (s.maintenance ? ' maint' : ''), LETTER[i] + '. ' + String(s.title || SKILL_LABEL[s.skill]).replace(/^[A-H]\s*[.)]\s*/, ''));
            b.type = 'button';
            if (s.maintenance) b.appendChild(h('small', '', '🔧'));
            else if (MODE === 'section' && s.duration) b.appendChild(h('small', '', (st.secDone[s.id] ? ' 🔒' : ' ⏱' + s.duration + 'p')));
            b.onclick = function () { go(i, 0); };
            box.appendChild(b);
        });
    }
    function go(si, pi) {
        st.sec = si; st.part = pi; renderTabs(); renderPanels(); renderTimer(); syncAiBar();
        if (curSec().skill === 'writing' && !st.aiOk && !st.aiChecking) checkAi();
    }
    function renderPtabs() {
        var box = $('iePtabs'); box.textContent = '';
        var s = curSec(); if (!s || s.maintenance || (s.parts || []).length < 2) return;
        s.parts.forEach(function (p, i) {
            var b = h('button', 'ie-ptab' + (i === st.part ? ' active' : ''), p.title || ('Part ' + (i + 1))); b.type = 'button';
            b.onclick = function () { st.part = i; renderPanels(); }; box.appendChild(b);
        });
    }
    function refreshPalette() {
        var s = curSec(), box = $('iePalette'); box.textContent = '';
        if (!s || s.maintenance) return;
        var n = 0, done = 0;
        allQs(s).forEach(function (x) {
            if (x.g.type === 'writing' || x.g.type === 'speaking') return;
            var no = x.q.no; if (!no) return;
            n++; if (isDone(x.q.id)) done++;
            var b = h('button', 'ie-pb' + (isDone(x.q.id) ? ' done' : ''), String(no)); b.type = 'button';
            b.onclick = function () { st.part = x.pi; renderPanels(); var el = root.querySelector('[data-qid="' + x.q.id + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
            box.appendChild(b);
        });
        $('ieProgress').textContent = n ? 'Đã làm ' + done + '/' + n : '';
    }

    function renderPanels() {
        renderPtabs(); refreshPalette();
        var s = curSec(), L = $('ieLeft'), R = $('ieRight'); L.textContent = ''; R.textContent = '';
        $('ieLayout').style.display = '';
        if (s.maintenance) {
            $('ieLayout').style.gridTemplateColumns = '1fr';
            $('ieLeftTitle').textContent = s.title || 'Speaking'; $('ieRightTitle').textContent = '';
            L.parentNode.style.display = ''; R.parentNode.style.display = 'none';
            var m = h('div', 'ie-speak'); m.appendChild(h('div', 'big', '🔧'));
            m.appendChild(h('h3', '', 'Phần ' + (s.title || 'Speaking') + ' đang bảo trì'));
            m.appendChild(h('p', '', 'Tạm thời chưa mở. Phần này chưa tính vào điểm — bạn có thể nộp bài với các phần còn lại.'));
            L.appendChild(m); return;
        }
        $('ieLayout').style.gridTemplateColumns = ''; L.parentNode.style.display = ''; R.parentNode.style.display = '';
        var p = s.parts[st.part] || s.parts[0];
        $('ieLeftTitle').textContent = (p.title || s.title);
        $('ieRightTitle').textContent = s.title || SKILL_LABEL[s.skill];
        // trái: hướng dẫn, audio, bài đọc, ảnh
        if (s.instructionsHtml) { var ins = h('div', 'ie-instr'); ins.innerHTML = s.instructionsHtml; zone(ins, 'i:' + s.id + ':' + st.part, zlabel('Hướng dẫn')); L.appendChild(ins); }
        if (p.note) { var nt = h('div', 'ie-instr'); nt.innerHTML = p.note; zone(nt, 'n:' + s.id + ':' + st.part, zlabel((p.title || 'Part ' + (st.part + 1)) + ' — ghi chú đề')); L.appendChild(nt); }
        if (p.audio) L.appendChild(audioBar(p));
        if (p.passage || p.passageTitle) {
            var ps = h('div', 'ie-passage'); if (p.passageTitle) ps.appendChild(h('h4', '', p.passageTitle));
            var body = h('div'); body.innerHTML = p.passage || ''; zone(body, 'p:' + s.id + ':' + st.part, zlabel(p.passageTitle || p.title || 'Bài đọc')); ps.appendChild(body); L.appendChild(ps);
        }
        if (p.image) L.appendChild(img(p.image));
        if (!L.childNodes.length) L.appendChild(h('p', 'ie-instr', 'Làm các câu hỏi ở khung bên phải.'));
        // phải: các nhóm câu
        p.groups.forEach(function (g) { R.appendChild(renderGroup(g)); });
        if (!p.groups.length) R.appendChild(h('p', '', 'Part này chưa có câu hỏi.'));
        tn.scan(root);
    }
    function img(src) {
        var i = document.createElement('img'); i.className = 'ie-img'; i.alt = '';
        if (/^\d{1,3}\.[a-f0-9]{16,32}$/.test(String(src))) host.imageUrl(src).then(function (u) { i.src = u; }).catch(function () { i.alt = '[không tải được ảnh]'; });
        else i.src = src;
        return i;
    }
    function audioBar(part) {
        var bar = h('div', 'audio-bar locked'); bar.appendChild(h('div', 'audio-bar-icon', '🎧'));
        var info = h('div', 'audio-bar-info'); info.appendChild(h('div', 'title', 'Audio ' + (part.title || '')));
        var d = h('div', 'desc', st.started ? 'Đang tải & giải mã audio…' : 'Bấm "Bắt đầu" để nghe'); info.appendChild(d); bar.appendChild(info);
        var a = document.createElement('audio'); a.controls = true; a.preload = 'auto'; a.controlsList = 'nodownload noplaybackrate'; bar.appendChild(a);
        a.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        if (st.started) {
            host.lockAudio(a);
            host.loadAudio(part.audio, function (pc, msg) { d.textContent = msg || ('Đang tải… ' + pc + '%'); })
                .then(function (url) { a.src = url; d.textContent = 'Sẵn sàng — nghe tuần tự, không tua.'; bar.className = 'audio-bar unlocked'; })
                .catch(function (e) { d.textContent = '⚠️ ' + e.message; });
        }
        audioEls.push(a);
        return bar;
    }
    function noLabel(q) { return q.no ? (q.noTo && q.noTo !== q.no ? q.no + '–' + q.noTo : String(q.no)) : ''; }
    function groupRange(g) {
        var nos = g.questions.map(function (q) { return q.no; }).filter(Boolean);
        if (!nos.length) return '';
        var last = g.questions[g.questions.length - 1]; var a = nos[0], b = last.noTo || last.no;
        return a === b ? 'Câu ' + a : 'Câu ' + a + '–' + b;
    }

    function renderGroup(g) {
        var box = h('div', 'ie-group'), head = h('div', 'ie-group-head');
        var rg = groupRange(g); if (rg) head.appendChild(h('span', 'ie-range', rg));
        if (g.title) { var t = h('div', 'ie-gtitle'); t.innerHTML = g.title; head.appendChild(t); }
        box.appendChild(head);
        if (g.note) box.appendChild(h('div', 'ie-gnote', g.note));
        if (g.image) box.appendChild(img(g.image));
        if (g.type === 'matching') {
            var ob = h('div', 'ie-opts-box');
            g.options.forEach(function (o) { var d = h('div'); d.appendChild(h('b', '', o.key)); d.appendChild(document.createTextNode(o.text)); ob.appendChild(d); });
            box.appendChild(ob);
        }
        if (g.type === 'completion') box.appendChild(completion(g));
        else g.questions.forEach(function (q) { box.appendChild(question(g, q)); });
        if (g.type !== 'writing' && g.questions.length) zone(box, 'g:' + g.questions[0].id, zlabel(rg || (g.title ? 'Nhóm câu hỏi' : 'Câu hỏi')));
        return box;
    }
    function qwrap(q, inner, label) {
        var row = h('div', 'ie-q' + (isDone(q.id) ? ' done' : '')); row.setAttribute('data-qid', q.id);
        if (label !== false) row.appendChild(h('div', 'ie-no', noLabel(q) || '•'));
        var b = h('div', 'ie-qbody'); b.appendChild(inner); row.appendChild(b); return row;
    }
    function question(g, q) {
        var wrap = h('div');
        if (g.type === 'mcq') {
            if (q.text) wrap.appendChild(h('div', 'ie-qtext', q.text));
            if (q.image) wrap.appendChild(img(q.image));
            if (q.pick > 1) wrap.appendChild(h('div', 'ie-gnote', 'Chọn ' + q.pick + ' đáp án.'));
            q.options.forEach(function (o) {
                var lab = h('label', 'ie-opt'), inp = document.createElement('input');
                inp.type = q.pick > 1 ? 'checkbox' : 'radio'; inp.name = 'q_' + q.id; inp.value = o.key; inp.disabled = locked();
                var cur = st.answers[q.id] || []; inp.checked = cur.indexOf(o.key) !== -1;
                inp.onchange = function () {
                    var v = (st.answers[q.id] || []).slice();
                    if (q.pick > 1) { if (inp.checked) { if (v.length >= q.pick) { inp.checked = false; return; } v.push(o.key); } else v = v.filter(function (k) { return k !== o.key; }); }
                    else v = [o.key];
                    setAns(q.id, v);
                };
                lab.appendChild(inp); var tx = h('span'); tx.appendChild(h('b', '', o.key + '. ')); tx.appendChild(document.createTextNode(o.text)); lab.appendChild(tx); wrap.appendChild(lab);
            });
        } else if (g.type === 'tfng') {
            wrap.appendChild(h('div', 'ie-qtext', q.text));
            var pills = h('div', 'ie-pills');
            (g.variant === 'ynng' ? ['YES', 'NO', 'NOT GIVEN'] : ['TRUE', 'FALSE', 'NOT GIVEN']).forEach(function (v) {
                var b = h('button', 'ie-pill' + (st.answers[q.id] === v ? ' on' : ''), v); b.type = 'button'; b.disabled = locked();
                b.onclick = function () { setAns(q.id, v); Array.prototype.forEach.call(pills.children, function (c) { c.classList.toggle('on', c === b); }); };
                pills.appendChild(b);
            });
            wrap.appendChild(pills);
        } else if (g.type === 'matching') {
            wrap.appendChild(h('div', 'ie-qtext', q.text));
            var sel = h('select', 'ie-select'); sel.disabled = locked();
            var o0 = h('option', '', '— chọn —'); o0.value = ''; sel.appendChild(o0);
            g.options.forEach(function (o) { var op = h('option', '', o.key + '. ' + o.text.slice(0, 80)); op.value = o.key; sel.appendChild(op); });
            sel.value = st.answers[q.id] || ''; sel.onchange = function () { setAns(q.id, sel.value); };
            wrap.appendChild(sel);
        } else if (g.type === 'short') {
            wrap.appendChild(h('div', 'ie-qtext', q.text));
            wrap.appendChild(textInput(q, false));
        } else if (g.type === 'writing') return writingBox(q);
        else return h('div');
        return qwrap(q, wrap);
    }
    function textInput(q, inline) {
        var i = document.createElement('input'); i.type = 'text'; i.className = 'ie-input' + (inline ? ' inline' : ''); i.autocomplete = 'off'; i.spellcheck = false;
        i.setAttribute('data-qid-input', q.id); i.placeholder = q.no ? String(q.no) : ''; i.value = st.answers[q.id] || ''; i.disabled = locked();
        i.oninput = function () { setAns(q.id, i.value.replace(/\s+/g, ' ').trim() ? i.value : ''); };
        return i;
    }
    function fillLine(text, qmap) {
        var frag = document.createDocumentFragment(), re = /\[\[([^\]]+)\]\]/g, last = 0, m;
        while ((m = re.exec(text))) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            var q = qmap[m[1]]; if (q) { var w = h('span'); w.setAttribute('data-qid', q.id); if (q.no) w.appendChild(h('b', '', '(' + q.no + ') ')); w.appendChild(textInput(q, true)); frag.appendChild(w); }
            last = m.index + m[0].length;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        return frag;
    }
    function completion(g) {
        var qmap = {}; g.questions.forEach(function (q) { qmap[q.id] = q; });
        if (g.layout === 'form') {
            var t = h('table', 'ie-table');
            g.lines.forEach(function (l) {
                var tr = h('tr'), a = h('td', 'lbl', l.label || ''), b = h('td'); b.appendChild(fillLine(l.text || '', qmap)); tr.appendChild(a); tr.appendChild(b); t.appendChild(tr);
            });
            return t;
        }
        var box = h('div', g.layout === 'notes' ? 'ie-notes' : '');
        g.lines.forEach(function (l) {
            if (l.heading) { box.appendChild(h('div', 'h', l.text)); return; }
            var d = h('div', g.layout === 'notes' ? 'l' : 'ie-qtext');
            if (l.label) d.appendChild(h('b', '', l.label + ' '));
            d.appendChild(fillLine(l.text || '', qmap)); box.appendChild(d);
        });
        return box;
    }
    function writingBox(q) {
        var box = h('div', 'ie-writing');
        var pr = h('div', 'ie-instr'); pr.innerHTML = q.prompt || ''; zone(pr, 'w:' + q.id, zlabel('Đề Writing')); box.appendChild(pr);
        if (q.image) box.appendChild(img(q.image));
        var ta = document.createElement('textarea'); ta.className = 'writing-input'; ta.placeholder = 'Viết bài của bạn ở đây…'; ta.value = st.answers[q.id] || ''; ta.disabled = locked();
        var info = h('div', 'writing-info'), wc = h('span', 'word-count'); info.appendChild(wc);
        info.appendChild(h('span', '', q.minWords ? 'Yêu cầu tối thiểu ' + q.minWords + ' từ' + (q.maxWords ? ' • tối đa ' + q.maxWords : '') : ''));
        function upd() { var n = words(ta.value); wc.textContent = n + ' từ'; wc.className = 'word-count ' + (q.minWords && n < q.minWords ? 'low' : 'good'); }
        ta.oninput = function () { setAns(q.id, ta.value.trim() ? ta.value : ''); upd(); };
        upd(); box.appendChild(ta); box.appendChild(info);
        var row = h('div'); row.setAttribute('data-qid', q.id); row.appendChild(box); return row;
    }

    // ---------- nộp bài ----------
    function unanswered() {
        var n = 0; SECS.forEach(function (s) { if (s.maintenance) return; allQs(s).forEach(function (x) { if (!isDone(x.q.id)) n++; }); }); return n;
    }
    function submit() {
        if (st.submitting || st.submitted || CFG.readOnly) return;
        var left = unanswered();
        if (!st.timeUp && !confirm(left ? 'Còn ' + left + ' mục chưa làm. Vẫn nộp bài?' : 'Nộp bài ngay?')) return;
        st.submitting = true; var b = $('ieSubmit'); b.disabled = true; b.textContent = '🤖 Đang chấm (AI chấm Writing có thể mất vài chục giây)…';
        setAi('checking', '🤖 AI đang chấm Writing…');
        host.submit(st.answers, picker.provider(), picker.model(), function (msg) { setAi('checking', '🤖 ' + msg); }, tn.get())
            .then(function (d) {
                st.submitted = true; tn.lock(); clearDraft(); renderPanels(); renderTimer();
                setAi('connected', '🤖 Đã chấm xong'); b.textContent = '✓ Đã nộp';
                var box = $('ieResult'); box.classList.add('show');
                host.renderResult($('ieResultBody'), d);
                if (tn.get().length) $('ieResultBody').appendChild(renderNotesCard(tn.get()));   // Take note hiện lại ngay sau khi nộp để ôn
                var a = h('a', '', 'Xem chi tiết đầy đủ →'); a.href = '#/submission/' + d.submissionId; a.style.cssText = 'display:inline-block;margin-top:12px;font-weight:700;color:#a61c2f';
                $('ieResultBody').appendChild(a);
                box.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }).catch(function (e) {
                st.submitting = false; b.disabled = false; b.textContent = '🚀 Nộp bài'; setAi(st.aiOk ? 'connected' : 'error', st.aiOk ? '🤖 Đã kết nối AI' : '🤖 Chưa kết nối AI'); alert('❌ ' + e.message);
            });
    }

    // ---------- khởi động ----------
    function start() {
        st.started = true; tn.show(); $('ieStart').style.display = 'none'; $('ieMain').classList.add('show');
        var first = 0; for (var i = 0; i < SECS.length; i++) { if (!SECS[i].maintenance) { first = i; break; } }
        if (MODE === 'section' && st.secDone[SECS[first].id]) { var nx = nextOpenSection(); if (nx >= 0) first = nx; }
        renderTabs(); go(first, 0); renderTimer(); startTick();
    }
    function onUnload(e) { if (st.started && !st.submitted) { save(); e.preventDefault(); e.returnValue = ''; } }
    function destroy() { if (destroyed) return; destroyed = true; tn.destroy(); clearInterval(st.tick); window.removeEventListener('beforeunload', onUnload); }
    restore();
    $('ieStartBtn').onclick = start;
    $('ieAiCheck').onclick = checkAi;
    $('ieSubmit').onclick = submit;
    if (CFG.readOnly) $('ieSubmit').disabled = true;
    window.addEventListener('beforeunload', onUnload);
    return destroy;
}
