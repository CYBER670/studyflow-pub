// Exam countdown mode (board exams, pre-boards, school exams).
// Students pick the exam type, upload or type each subject's exam date; this page shows a live countdown and how ready they are,
// and the study calendar shifts toward revision and past papers as each exam gets close (done on the server).
// Kept in its own file so it does not clash with changes to app.js.
document.addEventListener('DOMContentLoaded', () => {
    if (location.protocol === 'file:') return;
    const TOKEN_KEY = 'studyflow_token';
    const root = document.getElementById('exams-root');
    let data = null;          // last /api/exams answer
    let tick = null;

    const PHASES = {
        normal:   { label: 'Learning',     cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
        revision: { label: 'Revision mode', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
        final:    { label: 'Final stretch',   cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
        eve:      { label: 'Exam tomorrow', cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
        over:     { label: 'Done',         cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    };

    function api(path, options = {}) {
        const headers = { ...(options.headers || {}) };
        const token = localStorage.getItem(TOKEN_KEY);
        if (token) headers['Authorization'] = `Bearer ${token}`;
        return fetch(`/api${path}`, { ...options, headers });
    }
    async function errorText(res, fallback) {
        try {
            const d = await res.json();
            if (typeof d.detail === 'string') return d.detail;
            if (Array.isArray(d.detail) && d.detail[0]) return d.detail[0].msg;
        } catch (e) {}
        return `${fallback} (error ${res.status})`;
    }
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function examMoment(x) {
        if (!x.date) return null;
        const [y, m, d] = x.date.split('-').map(Number);
        const [hh, mm] = (x.start || '09:00').split(':').map(Number);
        return new Date(y, m - 1, d, hh, mm);
    }
    function niceDate(iso) {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    }
    function daysText(n) {
        if (n === null || n === undefined) return 'No date yet';
        if (n < 0) return 'Finished';
        if (n === 0) return 'Today';
        if (n === 1) return 'Tomorrow';
        return `${n} days`;
    }
    function nextExam() {
        if (!data) return null;
        const now = new Date();
        return data.exams
            .filter(x => x.date && examMoment(x) > now)
            .sort((a, b) => examMoment(a) - examMoment(b))[0] || null;
    }
    function splitTime(ms) {
        const s = Math.max(0, Math.floor(ms / 1000));
        return { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
    }
    const pad = n => String(n).padStart(2, '0');

    async function load() {
        if (!localStorage.getItem(TOKEN_KEY)) return null;
        try {
            const res = await api('/exams');
            if (!res.ok) return null;
            data = await res.json();
            // An older StudyFlow server (not restarted since an update) sends no exam setup.
            if (data && !data.setup) data.setup = { kind: 'board', name: '' };
        } catch (e) { return null; }
        renderDashboardCard();
        showSetupSteps();
        return data;
    }

    // ---------------- one-time pop-up: free times first, then the exam timetable ----------------
    let stepsLater = false;   // "Later" hides it until the next visit only
    function showSetupSteps() {
        if (!data || !data.setup_steps_notice || stepsLater || document.getElementById('exam-steps-modal')) return;
        const dash = document.getElementById('dashboard');
        if (!dash || dash.classList.contains('hidden')) return;
        const done = () => { data.setup_steps_notice = false; api('/exams/setup_notice_seen', { method: 'POST' }).catch(() => {}); };
        const close = () => { const m = document.getElementById('exam-steps-modal'); if (m) m.remove(); };
        const overlay = el('div', 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4');
        overlay.id = 'exam-steps-modal';
        const box = el('div', 'glass-card bg-surface rounded-2xl p-6 md:p-8 border border-border max-w-lg w-full space-y-5');
        box.append(el('h2', 'text-xl font-bold text-white', 'Set up your exam plan'),
            el('p', 'text-gray-400 text-sm', 'Exam Countdown now covers board, pre-board and school exams. Set it up again in two steps so your calendar plans around the right exam.'));
        const steps = el('ol', 'space-y-3');
        [['1', 'Enter your free times', 'Go to the Study Calendar and open "My free times". Your study sessions and papers only go in these times.'],
         ['2', 'Upload your exam timetable', 'Then go to Exam Countdown, pick Board exam, Pre-board or School exam, and upload your date sheet.']]
            .forEach(([n, title, text]) => {
                const li = el('li', 'flex gap-3');
                li.append(el('span', 'shrink-0 w-7 h-7 rounded-full bg-accent text-white text-sm font-bold flex items-center justify-center', n));
                const t = el('div');
                t.append(el('div', 'text-sm font-bold text-white', title), el('div', 'text-xs text-gray-400 mt-0.5', text));
                li.append(t);
                steps.append(li);
            });
        box.append(steps);
        const btns = el('div', 'flex flex-wrap gap-2 justify-end');
        const later = el('button', 'text-sm font-bold rounded-xl px-4 py-2.5 text-gray-400 hover:text-white', 'Later');
        later.type = 'button';
        later.addEventListener('click', () => { stepsLater = true; close(); });
        const skip = el('button', 'text-sm font-bold rounded-xl px-4 py-2.5 bg-surface border border-border text-gray-300 hover:text-white', 'Free times are set: upload timetable');
        skip.type = 'button';
        skip.addEventListener('click', () => { done(); close(); openPage(); });
        const go = el('button', 'text-sm font-bold rounded-xl px-4 py-2.5 bg-accent text-white hover:bg-blue-600', 'Step 1: Enter free times →');
        go.type = 'button';
        go.addEventListener('click', () => {
            done(); close();
            const btn = document.querySelector('#main-nav .nav-btn[data-target="calendar"]') || document.querySelector('.nav-btn[data-target="calendar"]');
            if (btn) btn.click();
            setTimeout(() => {   // open the "My free times" panel
                const panel = document.getElementById('cal-setup');
                const toggle = document.getElementById('cal-toggle-setup');
                if (panel && panel.classList.contains('hidden') && toggle) toggle.click();
                if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 600);
        });
        btns.append(later, skip, go);
        box.append(btns);
        overlay.append(box);
        document.body.append(overlay);
    }

    // ---------------- dashboard card ----------------
    function renderDashboardCard() {
        const dash = document.getElementById('dashboard');
        if (!dash || !data) return;
        let card = document.getElementById('exam-countdown-card');
        const next = nextExam();
        if (!card) {
            card = el('div', 'glass-card rounded-2xl p-6 md:p-8 border border-border relative overflow-hidden cursor-pointer');
            card.id = 'exam-countdown-card';
            card.title = 'Open Exam Countdown';
            card.addEventListener('click', () => openPage());
            const host = dash.firstElementChild || dash;
            host.insertBefore(card, host.firstChild);
        }
        card.innerHTML = '';
        if (!next) {
            const row = el('div', 'flex flex-wrap items-center justify-between gap-4');
            const left = el('div');
            left.append(el('h2', 'text-xl font-bold text-white mb-1', 'Exam countdown'),
                el('p', 'text-gray-400 text-sm', 'Upload your board, pre-board or school exam timetable. Your plan switches to revision as each paper gets close.'));
            row.append(left, el('span', 'bg-accent text-white font-bold rounded-xl px-5 py-3 text-sm', 'Add exam dates →'));
            card.append(row);
            return;
        }
        const phase = PHASES[next.phase] || PHASES.normal;
        const row = el('div', 'flex flex-wrap items-center justify-between gap-6');
        const left = el('div', 'min-w-0');
        left.append(
            el('div', 'text-xs font-bold text-gray-400 uppercase tracking-wider mb-1', `Next: ${data.setup && data.setup.name || (data.setup ? kindLabel(data.setup.kind) : 'exam')}`),
            el('h2', 'text-2xl font-bold text-white break-words', next.subject),
            el('p', 'text-gray-400 text-sm mt-1', `${niceDate(next.date)}${next.start ? ' · ' + next.start : ''}`));
        const chip = el('span', `inline-block mt-3 text-xs font-bold border rounded-full px-3 py-1 ${phase.cls}`, phase.label);
        left.append(chip);
        const clock = el('div', 'flex gap-1.5 sm:gap-3 font-mono max-w-full');
        clock.id = 'exam-dash-clock';
        row.append(left, clock);
        card.append(row);
        const others = data.exams.filter(x => x.date && x !== next && x.days_left > 0).length;
        if (others) card.append(el('p', 'text-xs text-gray-500 mt-4', `+ ${others} more exam${others > 1 ? 's' : ''} after this · click to see all`));
        updateClocks();
    }

    function clockBoxes(target, ms, big) {
        if (!target) return;
        const t = splitTime(ms);
        target.innerHTML = '';
        [[t.d, 'days'], [pad(t.h), 'hrs'], [pad(t.m), 'min'], [pad(t.s), 'sec']].forEach(([v, label]) => {
            const box = el('div', `text-center rounded-2xl bg-surface/60 border border-border ${big ? 'px-1.5 sm:px-2 md:px-4 py-3 min-w-[52px] sm:min-w-[60px] md:min-w-[76px]' : 'px-2 sm:px-3 py-2 min-w-[50px] sm:min-w-[60px]'}`);
            box.append(el('div', `${big ? 'text-2xl sm:text-3xl md:text-5xl' : 'text-xl sm:text-2xl md:text-3xl'} font-black text-white`, String(v)),
                el('div', 'text-[10px] uppercase tracking-wider text-gray-500 mt-1 font-sans font-bold', label));
            target.append(box);
        });
    }
    function updateClocks() {
        const next = nextExam();
        if (!next) return;
        const ms = examMoment(next) - new Date();
        clockBoxes(document.getElementById('exam-dash-clock'), ms, false);
        clockBoxes(document.getElementById('exam-hero-clock'), ms, true);
        if (ms <= 0) load().then(() => { if (isPageOpen()) renderPage(); });
    }

    // ---------------- countdown page ----------------
    function isPageOpen() {
        const page = document.getElementById('exams');
        return page && !page.classList.contains('hidden');
    }
    function openPage() {
        const btn = document.querySelector('#main-nav .nav-btn[data-target="exams"]') || document.querySelector('.nav-btn[data-target="exams"]');
        if (btn) btn.click();
    }

    function notice(text, kind) {
        const n = document.getElementById('exams-notice');
        if (!n) return;
        n.textContent = text;
        n.className = 'text-sm font-bold rounded-xl px-4 py-3 border ' + (kind === 'error'
            ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300');
    }

    // ---------------- exam setup: which exam, marks, and a timetable photo the AI reads ----------------
    let setupDraft = null;    // { kind, name, total_marks } being edited, saved with the dates
    let review = null;        // rows the AI read from a timetable, waiting for the student to check them

    // Board exams and pre-boards both cover the full portion, so both get full timed board papers.
    function isBoard() { return ['board', 'preboard'].includes((setupDraft || (data && data.setup) || {}).kind || 'board'); }
    function kindLabel(kind) {
        const k = (data.kinds || []).find(x => x.kind === kind);
        return k ? k.label : 'Exam';
    }
    function inputCls(extra) { return `bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white focus:border-accent outline-none ${extra || ''}`; }

    let setupOpen = false;
    function setupCard() {
        if (!setupDraft) setupDraft = { ...data.setup };
        const hasDates = data.exams.some(x => x.date);
        if (hasDates && !setupOpen && !review) {
            // compact: the exam is set up, keep the countdown near the top
            const bar = el('div', 'glass-card rounded-2xl border border-border px-5 py-4 flex flex-wrap items-center gap-3');
            bar.id = 'exam-setup';
            const t = el('div', 'flex-1 min-w-[200px]');
            t.append(el('div', 'text-sm font-bold text-white', data.setup.name || kindLabel(data.setup.kind)),
                el('div', 'text-xs text-gray-400', [kindLabel(data.setup.kind), data.setup.total_marks ? `${data.setup.total_marks} marks per paper` : ''].filter(Boolean).join(' · ')));
            const change = el('button', 'text-xs font-bold rounded-lg px-3 py-2 bg-surface border border-border text-gray-300 hover:text-white', 'Change exam');
            change.type = 'button';
            change.addEventListener('click', () => { setupOpen = true; rerenderSetup(); });
            const upl = el('button', 'text-xs font-bold rounded-lg px-3 py-2 bg-accent text-white hover:bg-blue-600', 'Upload a new timetable');
            upl.type = 'button';
            upl.addEventListener('click', () => { setupOpen = true; rerenderSetup(); const f = document.getElementById('timetable-file'); if (f) f.click(); });
            bar.append(t, change, upl);
            return bar;
        }
        const card = el('div', 'glass-card rounded-2xl p-6 md:p-8 border border-border space-y-5');
        card.id = 'exam-setup';
        const head = el('div', 'flex flex-wrap items-start justify-between gap-4');
        const hl = el('div');
        hl.append(el('h2', 'text-xl font-bold text-white', 'Which exam are you preparing for?'),
            el('p', 'text-gray-400 text-sm mt-1', 'A board exam gets the longest run-up. A pre-board covers the full portion, so your calendar adds full board papers, mostly in your weakest subjects.'));
        head.append(hl);
        card.append(head);

        const pills = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-2');
                (data.kinds || []).forEach(k => {
            const on = setupDraft.kind === k.kind;
            const b = el('button', `text-sm font-bold rounded-2xl px-4 py-3 border transition-colors text-left ${on
                ? 'bg-accent/20 border-accent text-white' : 'bg-surface border-border text-gray-300 hover:text-white'}`);
            b.type = 'button';
            b.append(el('div', '', k.label),
                el('div', 'text-[11px] font-semibold text-gray-400 mt-0.5', `Revision starts ${k.revision} days before`));
            b.addEventListener('click', () => {
                setupDraft.kind = k.kind;
                if (k.kind !== 'other' && !setupDraft.total_marks) setupDraft.total_marks = 80;
                if (k.kind === 'preboard' && !/^pre-?board/i.test(setupDraft.name || '')) setupDraft.name = 'Pre-board 1';
                if (k.kind !== 'preboard' && /^pre-?board \d$/i.test(setupDraft.name || '')) setupDraft.name = '';
                rerenderSetup();
            });
            pills.append(b);
        });
        card.append(pills);

        if (setupDraft.kind === 'preboard') {
            // Pre-board 1, 2, 3: schools hold more than one, each with the full portion.
            const rounds = el('div', 'flex flex-wrap items-center gap-2');
            rounds.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider mr-1', 'Which pre-board?'));
            [1, 2, 3, 4].forEach(n => {
                const label = `Pre-board ${n}`;
                const on = (setupDraft.name || '').toLowerCase() === label.toLowerCase();
                const b = el('button', `text-xs font-bold rounded-lg px-3 py-2 border ${on
                    ? 'bg-accent/20 border-accent text-white' : 'bg-surface border-border text-gray-300 hover:text-white'}`, label);
                b.type = 'button';
                b.addEventListener('click', () => { setupDraft.name = label; rerenderSetup(); });
                rounds.append(b);
            });
            card.append(rounds);
        }

        const row = el('div', 'grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-3');
        const nl = el('label', 'block space-y-1');
        const name = el('input', inputCls('w-full'));
        name.placeholder = setupDraft.kind === 'board' ? 'e.g. Board exam 2027' : setupDraft.kind === 'preboard' ? 'e.g. Pre-board 1' : 'e.g. Half-Yearly Exam';
        name.value = setupDraft.name || '';
        name.maxLength = 80;
        name.addEventListener('input', () => { setupDraft.name = name.value; });
        nl.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Name of the exam (optional)'), name);
        const ml = el('label', 'block space-y-1');
        const marks = el('input', inputCls('w-full'));
        marks.type = 'number'; marks.min = '1'; marks.max = '500';
        marks.placeholder = 'e.g. 80';
        marks.value = setupDraft.total_marks || '';
        marks.addEventListener('input', () => { setupDraft.total_marks = marks.value ? Number(marks.value) : null; });
        ml.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Marks per paper'), marks);
        row.append(nl, ml);
        card.append(row);

        // timetable upload
        const up = el('div', 'rounded-2xl border border-dashed border-accent/50 bg-accent/5 p-5 flex flex-wrap items-center gap-4');
        const ul = el('div', 'flex-1 min-w-[220px]');
        ul.append(el('div', 'text-base font-bold text-white', 'Upload your timetable'),
            el('p', 'text-xs text-gray-400 mt-1', 'A photo, screenshot or PDF of your date sheet. The AI reads the subjects, dates and times, and you check them before anything is saved.'));
        const file = el('input', 'hidden');
        file.type = 'file';
        file.accept = 'image/png,image/jpeg,image/webp,image/heic,application/pdf';
        file.id = 'timetable-file';
        file.addEventListener('change', () => { if (file.files[0]) readTimetable(file.files[0]); file.value = ''; });
        const pick = el('button', 'bg-accent text-white font-bold rounded-xl px-5 py-3 text-sm hover:bg-blue-600 transition-all disabled:opacity-60', 'Upload timetable');
        pick.type = 'button';
        pick.id = 'timetable-pick';
        pick.addEventListener('click', () => file.click());
        up.append(ul, pick, file);
        card.append(up);
        const status = el('p', 'hidden text-sm');
        status.id = 'timetable-status';
        card.append(status);
        if (review) card.append(reviewPanel());
        return card;
    }

    function rerenderSetup() {
        const old = document.getElementById('exam-setup');
        if (old) old.replaceWith(setupCard());
    }

    function setStatus(text, kind) {
        const s = document.getElementById('timetable-status');
        if (!s) return;
        s.textContent = text;
        s.className = 'text-sm font-bold ' + (kind === 'error' ? 'text-red-300' : kind === 'ok' ? 'text-emerald-300' : 'text-gray-300');
    }

    // Phone photos are often 4000 px and several MB: a 1600 px JPEG is just as readable and uploads far faster.
    async function shrinkImage(f) {
        if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size < 400 * 1024) return f;
        try {
            const bmp = await createImageBitmap(f);
            const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
            const c = document.createElement('canvas');
            c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
            const g = c.getContext('2d');
            g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
            g.drawImage(bmp, 0, 0, c.width, c.height);
            const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
            return blob && blob.size < f.size ? new File([blob], 'timetable.jpg', { type: 'image/jpeg' }) : f;
        } catch (e) { return f; }
    }

    async function readTimetable(f) {
        const pick = document.getElementById('timetable-pick');
        if (pick) { pick.disabled = true; pick.textContent = 'Reading...'; }
        const started = Date.now();
        let stage = 'Preparing the picture';
        const tick = () => {
            const sec = Math.round((Date.now() - started) / 1000);
            setStatus(`${stage}... ${sec}s${sec > 25 ? ' (Google is slow right now, still working)' : ''}`);
        };
        tick();
        const timer = setInterval(tick, 1000);
        try {
            f = await shrinkImage(f);
            if (f.size > 8 * 1024 * 1024) { setStatus('That file is larger than 8 MB. Try a screenshot instead.', 'error'); return; }
            stage = 'The AI is reading your timetable';
            tick();
            const fd = new FormData();
            fd.append('file', f, f.name || 'timetable');
            const res = await api('/exams/timetable', { method: 'POST', body: fd });
            clearInterval(timer);
            if (res.status === 409) { setStatus('Reading a timetable needs the AI, and it is not connected yet. Add your Gemini key in Settings, or type the dates in below.', 'error'); return; }
            if (!res.ok) { setStatus(await errorText(res, 'Could not read that timetable.'), 'error'); return; }
            const out = await res.json();
            if (!out.exams || !out.exams.length) { setStatus('No exams were found in that picture. Try a clearer photo, or type the dates in below.', 'error'); return; }
            review = out.exams.map(r => ({ ...r, use: !!r.subject }));
            if (out.kind) setupDraft.kind = out.kind;
            if (out.name && !setupDraft.name) setupDraft.name = out.name;
            if (out.total_marks) setupDraft.total_marks = out.total_marks;
            rerenderSetup();
            setStatus(`Found ${out.exams.length} exam${out.exams.length > 1 ? 's' : ''}. Check them below, fix anything that is wrong, then press "Use these dates".`, 'ok');
            const panel = document.getElementById('timetable-review');
            if (panel) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (e) {
            setStatus('Could not reach the StudyFlow server.', 'error');
        } finally {
            clearInterval(timer);
            const p = document.getElementById('timetable-pick');
            if (p) { p.disabled = false; p.textContent = 'Upload timetable'; }
        }
    }

    function reviewPanel() {
        const box = el('div', 'rounded-2xl border border-border bg-surface/40 p-4 space-y-3');
        box.id = 'timetable-review';
        box.append(el('div', 'text-sm font-bold text-white', 'Check what the AI read'));
        const subjects = data.exams.map(x => x.subject);
        const others = allSubjects().filter(s => !subjects.includes(s));
        const today = data.today || new Date().toISOString().slice(0, 10);
        const list = el('div', 'space-y-2');
        review.forEach((r, i) => {
            const row = el('div', `grid grid-cols-2 md:grid-cols-[auto_1.4fr_1fr_0.8fr_0.7fr_0.7fr] gap-2 items-center rounded-xl p-2 ${r.use ? 'bg-surface/60' : 'opacity-60'}`);
            const use = el('input', 'w-4 h-4 accent-blue-500');
            use.type = 'checkbox'; use.checked = r.use;
            use.setAttribute('aria-label', 'Use this exam');
            use.addEventListener('change', () => { r.use = use.checked; row.classList.toggle('opacity-60', !r.use); });
            const sel = el('select', inputCls('w-full text-sm'));
            sel.append(new Option(`Pick the subject${r.raw_subject ? ` (${r.raw_subject})` : ''}`, ''));
            const g1 = document.createElement('optgroup'); g1.label = 'My subjects';
            subjects.forEach(s => g1.append(new Option(s, s)));
            const g2 = document.createElement('optgroup'); g2.label = 'Second languages and electives';
            others.forEach(s => g2.append(new Option(s, s)));
            sel.append(g1, g2);
            if (r.subject && !subjects.includes(r.subject) && !others.includes(r.subject)) sel.append(new Option(r.subject, r.subject));
            sel.value = r.subject || '';
            sel.title = r.raw_subject ? `On the timetable: ${r.raw_subject}` : '';
            sel.addEventListener('change', () => {
                r.subject = sel.value || null;
                r.use = !!r.subject; use.checked = r.use;
                row.classList.toggle('opacity-60', !r.use);
            });
            const d = el('input', inputCls('w-full text-sm')); d.type = 'date'; d.value = r.date || '';
            const past = () => d.classList.toggle('!border-amber-400', !!r.date && r.date < today);
            d.title = 'If this shows in amber, the date has already passed: check the year.';
            d.addEventListener('change', () => { r.date = d.value || null; past(); });
            past();
            const t = el('input', inputCls('w-full text-sm')); t.type = 'time'; t.value = r.start || '';
            t.addEventListener('change', () => { r.start = t.value || null; });
            const m = el('input', inputCls('w-full text-sm')); m.type = 'number'; m.min = '10'; m.max = '300'; m.placeholder = 'min'; m.value = r.minutes || '';
            m.title = 'Length in minutes';
            m.addEventListener('input', () => { r.minutes = m.value ? Number(m.value) : null; });
            const mk = el('input', inputCls('w-full text-sm')); mk.type = 'number'; mk.min = '1'; mk.max = '500'; mk.placeholder = 'marks'; mk.value = r.max_marks || '';
            mk.addEventListener('input', () => { r.max_marks = mk.value ? Number(mk.value) : null; });
            row.append(use, sel, d, t, m, mk);
            list.append(row);
        });
        box.append(el('div', 'hidden md:grid grid-cols-[auto_1.4fr_1fr_0.8fr_0.7fr_0.7fr] gap-2 px-2 text-[10px] uppercase tracking-wider font-bold text-gray-500',
            ''), list);
        const hdr = box.children[1];
        ['Use', 'Subject', 'Date', 'Starts', 'Minutes', 'Marks'].forEach(h => hdr.append(el('span', '', h)));
        const actions = el('div', 'flex flex-wrap gap-3 pt-1');
        const ok = el('button', 'bg-accent text-white font-bold rounded-xl px-5 py-3 text-sm hover:bg-blue-600', 'Use these dates and update my plan');
        ok.type = 'button';
        ok.addEventListener('click', applyReview);
        const cancel = el('button', 'bg-surface border border-border text-gray-300 font-bold rounded-xl px-5 py-3 text-sm hover:text-white', 'Discard');
        cancel.type = 'button';
        cancel.addEventListener('click', () => { review = null; rerenderSetup(); });
        actions.append(ok, cancel);
        box.append(actions);
        return box;
    }

    function applyReview() {
        const noSubject = review.find(r => r.use && !r.subject);
        if (noSubject) { setStatus(`Pick the subject for "${noSubject.raw_subject || 'one row'}", or untick it.`, 'error'); return; }
        const chosen = review.filter(r => r.use && r.subject);
        if (!chosen.length) { setStatus('Tick at least one exam first.', 'error'); return; }
        const bad = chosen.find(r => !r.date);
        if (bad) { setStatus(`Add a date for ${bad.subject}, or untick it.`, 'error'); return; }
        const seen = new Set();
        const dup = chosen.find(r => seen.has(r.subject) || !seen.add(r.subject));
        if (dup) { setStatus(`${dup.subject} is ticked twice. Keep one of them.`, 'error'); return; }
        // Subjects that are not on the page yet (a second language or elective) are saved as well.
        saveExams(chosen.map(r => ({ subject: r.subject, date: r.date, start: r.start || null, minutes: r.minutes || null, max_marks: r.max_marks || null })));
    }

    function allSubjects() {
        return (data.all_subjects || data.exams).map(x => x.subject);
    }

    function renderPage() {
        if (!root) return;
        root.innerHTML = '';
        if (!data) {
            root.append(el('p', 'text-gray-400', 'Could not load your exams. Make sure the StudyFlow server is running, then try again.'));
            return;
        }
        const wrap = el('div', 'max-w-6xl mx-auto space-y-8');

        const header = el('header', 'pb-6 border-b border-border/50');
        header.append(el('h1', 'text-3xl font-bold text-white tracking-tight mb-1', 'Exam Countdown'),
            el('p', 'text-gray-400 text-sm max-w-2xl', 'Add your exam dates and StudyFlow counts down to each paper. As an exam gets close, your calendar gives that subject more time and moves from new chapters to revision and timed practice.'));
        wrap.append(header);

        const n = el('p', 'hidden');
        n.id = 'exams-notice';
        wrap.append(n);
        const hasDates = data.exams.some(x => x.date);
        if (!hasDates) wrap.append(setupCard());

        // hero
        const next = nextExam();
        const hero = el('div', 'glass-card rounded-2xl p-6 md:p-8 border border-border');
        if (next) {
            const phase = PHASES[next.phase] || PHASES.normal;
            const top = el('div', 'flex flex-wrap items-end justify-between gap-6');
            const left = el('div');
            left.append(el('div', 'text-xs font-bold text-gray-400 uppercase tracking-wider mb-1', `Next: ${data.setup.name || kindLabel(data.setup.kind)}`),
                el('h2', 'text-3xl font-black text-white', next.subject),
                el('p', 'text-gray-400 mt-1', `${niceDate(next.date)}${next.start ? ' · starts ' + next.start : ''}`));
            const facts = [next.minutes ? hm(next.minutes) : '', next.max_marks ? `${next.max_marks} marks` : ''].filter(Boolean).join(' · ');
            if (facts) left.append(el('p', 'text-gray-500 text-sm', facts));
            const clock = el('div', 'flex gap-1.5 sm:gap-2 md:gap-3 font-mono max-w-full');
            clock.id = 'exam-hero-clock';
            top.append(left, clock);
            const status = el('div', 'mt-6 flex flex-wrap items-center gap-3');
            status.append(el('span', `text-xs font-bold border rounded-full px-3 py-1 ${phase.cls}`, phase.label),
                el('span', 'text-sm text-gray-300', next.phase_text));
            hero.append(top, status);
        } else {
            hero.append(el('h2', 'text-xl font-bold text-white mb-1', 'No upcoming exams yet'),
                el('p', 'text-gray-400 text-sm', 'Upload your timetable above, or pick a date for each subject below and press Save.'));
        }
        wrap.append(hero);
        if (hasDates) wrap.append(setupCard());

        // how it works
        const how = el('div', 'grid grid-cols-1 md:grid-cols-4 gap-3');
        const ph = data.phases || { revision: 30, final: 7, paper: 'past paper' };
        [['normal', `More than ${ph.revision} days`, 'New chapters in syllabus order, plus spaced revision.'],
         ['revision', `${ph.revision} to ${ph.final + 1} days`, `This subject gets more sessions. Half are revision, and every 4th is a timed ${ph.paper}.`],
         ['final', `Last ${ph.final} day${ph.final > 1 ? 's' : ''}`, `No new chapters. Revision of weak chapters first, and a timed ${ph.paper} every other session.`],
         ['eve', 'Day before', `Most free sessions go to this subject: quick revision and one last ${ph.paper}.`]]
            .forEach(([key, when, what]) => {
                const box = el('div', 'rounded-2xl border border-border bg-surface/40 p-4');
                box.append(el('span', `text-xs font-bold border rounded-full px-3 py-1 ${PHASES[key].cls}`, PHASES[key].label),
                    el('div', 'text-sm font-bold text-white mt-3', when), el('p', 'text-xs text-gray-400 mt-1', what));
                how.append(box);
            });
        wrap.append(how);

        // subject cards
        const listHead = el('div', 'flex flex-wrap items-center justify-between gap-3');
        listHead.append(el('h2', 'text-xl font-bold text-white', 'Your exams'));
        const shown = data.exams.map(x => x.subject);
        const addable = allSubjects().filter(s => !shown.includes(s));
        if (addable.length) {
            const add = el('select', inputCls('text-sm w-full sm:w-auto max-w-full'));
            add.setAttribute('aria-label', 'Add a subject');
            add.append(new Option('+ Add a subject (second language, elective)', ''));
            addable.forEach(s => add.append(new Option(s, s)));
            add.addEventListener('change', () => {
                const sub = add.value;
                if (!sub) return;
                const info = (data.all_subjects || []).find(x => x.subject === sub) || {};
                data.exams.push({ subject: sub, date: null, start: null, minutes: null, max_marks: data.setup.total_marks || null,
                    days_left: null, phase: 'normal', phase_text: '', chapters_total: info.chapters || 0, chapters_covered: 0,
                    revisions_done: 0, papers_done: 0, last_paper_pct: null, verified: 0, sessions_before_exam: 0 });
                renderPage();
                const card = root.querySelector(`[data-subject="${CSS.escape(sub)}"]`);
                if (card) { card.scrollIntoView({ block: 'center' }); card.querySelector('.exam-date').focus(); }
            });
            listHead.append(add);
        }
        wrap.append(listHead);
        const grid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-4');
        data.exams.forEach(x => grid.append(subjectCard(x)));
        grid.append(isBoard() ? progressCard(data.exams.length % 2 === 0) : timetableCard(data.exams.length % 2 === 0));
        wrap.append(grid);

        const save = el('button', 'bg-accent text-white font-bold rounded-xl px-6 py-3 hover:bg-blue-600 transition-all disabled:opacity-60', 'Save dates and update my plan');
        save.id = 'exams-save';
        save.type = 'button';
        save.addEventListener('click', saveExams);
        const foot = el('div', 'flex flex-wrap items-center gap-4');
        foot.append(save, el('span', 'text-xs text-gray-500', 'Leave a date empty for a subject you are not taking.'));
        wrap.append(foot);
        if (isBoard()) wrap.append(papersSection());

        root.append(wrap);
        updateClocks();
        if (typeof pendingNotice === 'string') {
            notice(pendingNotice, 'ok');
            pendingNotice = null;
            const nb = document.getElementById('exams-notice');
            if (nb) nb.scrollIntoView({ block: 'center' });
        }
    }

    // Fills the subject grid for school exams: the whole timetable at a glance.
    function timetableCard(span) {
        const card = el('div', `rounded-2xl border border-border bg-surface/60 p-5 space-y-3 ${span ? 'md:col-span-2' : ''}`);
        card.append(el('h3', 'text-lg font-bold text-white', `${data.setup.name || kindLabel(data.setup.kind)} timetable`));
        const dated = data.exams.filter(x => x.date).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
        if (!dated.length) {
            card.append(el('p', 'text-sm text-gray-400', 'Upload your timetable or add dates to your subjects, and the full list shows up here.'));
            return card;
        }
        const list = el('div', 'divide-y divide-border/60');
        dated.forEach(x => {
            const row = el('div', `flex items-center gap-3 py-2 ${x.days_left !== null && x.days_left <= 0 ? 'opacity-50' : ''}`);
            const [y, m, d] = x.date.split('-').map(Number);
            const day = new Date(y, m - 1, d);
            const badge = el('div', 'w-12 shrink-0 text-center rounded-xl bg-surface/70 border border-border py-1');
            badge.append(el('div', 'text-[10px] font-bold uppercase text-accent', day.toLocaleDateString(undefined, { month: 'short' })),
                el('div', 'text-lg font-black text-white leading-none', String(d)));
            const mid = el('div', 'flex-1 min-w-0');
            mid.append(el('div', 'text-sm font-bold text-white truncate', x.subject),
                el('div', 'text-xs text-gray-500', [day.toLocaleDateString(undefined, { weekday: 'short' }), x.start, x.minutes ? hm(x.minutes) : '', x.max_marks ? `${x.max_marks} marks` : ''].filter(Boolean).join(' · ')));
            row.append(badge, mid, el('div', `text-sm font-black shrink-0 ${x.days_left > 0 && x.days_left <= 3 ? 'text-amber-300' : 'text-gray-300'}`, daysText(x.days_left)));
            list.append(row);
        });
        card.append(list);
        return card;
    }

    function stat(value, label) {
        const s = el('div', 'rounded-xl bg-surface/50 border border-border px-3 py-2 text-center');
        s.append(el('div', 'text-lg font-black text-white', String(value)), el('div', 'text-[10px] uppercase tracking-wider text-gray-500 font-bold', label));
        return s;
    }

    function subjectCard(x) {
        const phase = PHASES[x.phase] || PHASES.normal;
        const card = el('div', 'rounded-2xl border border-border bg-surface/30 p-5 space-y-4');
        card.dataset.subject = x.subject;

        const top = el('div', 'flex items-start justify-between gap-3');
        const name = el('div', 'min-w-0');
        name.append(el('h3', 'text-lg font-bold text-white break-words', x.subject));
        if (x.date) name.append(el('p', 'text-xs text-gray-400 mt-0.5', niceDate(x.date)));
        const right = el('div', 'text-right shrink-0');
        right.append(el('div', `text-2xl font-black ${x.days_left !== null && x.days_left <= 7 && x.days_left > 0 ? 'text-amber-300' : 'text-white'}`, daysText(x.days_left)));
        if (x.date) right.append(el('span', `inline-block mt-1 text-[11px] font-bold border rounded-full px-2.5 py-0.5 ${phase.cls}`, phase.label));
        top.append(name, right);
        card.append(top);

        const inputs = el('div', 'grid grid-cols-2 gap-3');
        const d = el('input', 'exam-date w-full bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white focus:border-accent outline-none');
        d.type = 'date';
        d.value = x.date || '';
        d.setAttribute('aria-label', `${x.subject} exam date`);
        const t = el('input', 'exam-time w-full bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white focus:border-accent outline-none');
        t.type = 'time';
        t.value = x.start || '';
        t.setAttribute('aria-label', `${x.subject} exam begins at`);
        const dl = el('label', 'space-y-1 block');
        dl.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Exam date'), d);
        const tl = el('label', 'space-y-1 block');
        tl.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Exam begins at'), t);
        const mi = el('input', 'exam-minutes w-full bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white focus:border-accent outline-none');
        mi.type = 'number'; mi.min = '10'; mi.max = '300'; mi.placeholder = 'e.g. 120'; mi.value = x.minutes || '';
        mi.setAttribute('aria-label', `${x.subject} exam length in minutes`);
        const mk = el('input', 'exam-marks w-full bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white focus:border-accent outline-none');
        mk.type = 'number'; mk.min = '1'; mk.max = '500'; mk.placeholder = 'e.g. 80'; mk.value = x.max_marks || '';
        mk.setAttribute('aria-label', `${x.subject} maximum marks`);
        const mil = el('label', 'space-y-1 block');
        mil.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Length (minutes)'), mi);
        const mkl = el('label', 'space-y-1 block');
        mkl.append(el('span', 'text-[11px] font-semibold text-gray-400 uppercase tracking-wider', 'Marks'), mk);
        inputs.append(dl, tl, mil, mkl);
        card.append(inputs);
        card.append(el('p', 'text-[11px] text-gray-500 -mt-2', 'The time the exam starts on that day (on your admit card). Optional: the countdown uses 9:00 AM if you leave it empty.'));

        const pct = x.chapters_total ? Math.round(x.chapters_covered / x.chapters_total * 100) : 0;
        const bar = el('div');
        const barHead = el('div', 'flex justify-between text-xs font-bold text-gray-400 mb-1');
        barHead.append(el('span', '', 'Chapters covered'), el('span', '', `${x.chapters_covered}/${x.chapters_total}`));
        const track = el('div', 'w-full bg-gray-900 rounded-full h-2.5 overflow-hidden border border-gray-800');
        const fill = el('div', 'h-2.5 rounded-full bg-accent');
        fill.style.width = `${pct}%`;
        track.append(fill);
        bar.append(barHead, track);
        card.append(bar);

        const stats = el('div', 'grid grid-cols-3 gap-2');
        stats.append(stat(x.revisions_done, 'Revisions'), stat(x.papers_done, isBoard() ? 'Past papers' : 'Practice papers'),
            stat(x.sessions_before_exam, x.date ? 'Planned before exam' : 'Planned'));
        card.append(stats);
        if (x.date && x.days_left > 0) card.append(el('p', 'text-xs text-gray-400', x.phase_text));
        const nextP = isBoard() ? nextPaperFor(x.subject) : null;
        if (nextP) {
            const row = el('div', 'flex flex-wrap items-center gap-2');
            const pb = el('button', 'text-xs font-bold rounded-lg px-3 py-2 bg-surface border border-border text-gray-200 hover:text-white hover:border-accent',
                `Sit the ${yearLabel(nextP)} paper (${hm(nextP.minutes)})`);
            pb.type = 'button';
            pb.addEventListener('click', () => confirmStart(nextP));
            const all = el('button', 'text-xs font-bold text-gray-400 hover:text-white', `All ${papersFor(x.subject).length} papers →`);
            all.type = 'button';
            all.addEventListener('click', () => {
                paperTab = x.subject;
                const old = document.getElementById('past-papers');
                if (old) { old.replaceWith(papersSection()); document.getElementById('past-papers').scrollIntoView({ behavior: 'smooth' }); }
            });
            row.append(pb, all);
            if (x.last_paper_pct != null) row.append(el('span', `ml-auto text-xs font-black ${scoreClass(x.last_paper_pct)}`, `last ${x.last_paper_pct}%`));
            card.append(row);
        }
        return card;
    }

    async function saveExams(extra) {
        const btn = document.getElementById('exams-save');
        const fromReview = Array.isArray(extra);
        const exams = [];
        let missingDate = false;
        root.querySelectorAll('[data-subject]').forEach(card => {
            const date = card.querySelector('.exam-date').value;
            const start = card.querySelector('.exam-time').value;
            const minutes = Number(card.querySelector('.exam-minutes').value) || null;
            const marks = Number(card.querySelector('.exam-marks').value) || null;
            if (date) exams.push({ subject: card.dataset.subject, date, start: start || null, minutes, max_marks: marks });
            else if (start) missingDate = true;
        });
        if (fromReview) extra.forEach(r => {
            const i = exams.findIndex(x => x.subject === r.subject);
            if (i >= 0) exams[i] = r; else exams.push(r);
        });
        if (missingDate && !fromReview) { notice('An exam time was entered without a date. Add the date or clear the time.', 'error'); return; }
        if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
        if (fromReview) setStatus('Saving your dates and rebuilding your plan...');
        try {
            const res = await api('/exams', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ exams, setup: setupDraft || data.setup }) });
            if (!res.ok) {
                const err = await errorText(res, 'Could not save your exam dates.');
                if (fromReview) setStatus(err, 'error'); else notice(err, 'error');
                return;
            }
            data = await res.json();
            review = null;
            setupDraft = null;
            setupOpen = false;
            const gen = await api('/calendar/generate', { method: 'POST' });
            let msg = 'Exam dates saved. Your study calendar now follows them.';
            if (gen.ok) {
                const genData = await gen.json().catch(() => ({}));
                const made = genData.created;
                msg = `Exam dates saved and your Study Calendar is rebuilt${made ? ` (${made} sessions)` : ''}. The exams are on the calendar and no study is planned around them. `
                    + 'Exams far away keep the normal pace; revision and timed papers build up only in the last few weeks.';
                const long = window.studyflowTooLongText ? window.studyflowTooLongText(genData) : '';
                if (long) msg += ' ' + long;
            }
            if (!gen.ok) msg = 'Exam dates saved. ' + await errorText(gen, 'The calendar could not be rebuilt yet.') + ' (Set this up in Study Calendar and the plan will follow your exams.)';
            await load();
            renderPage();
            notice(msg, gen.ok ? 'ok' : 'error');
            const nb = document.getElementById('exams-notice');
            if (nb) nb.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch (e) {
            if (fromReview) setStatus('Could not reach the StudyFlow server.', 'error');
            else notice('Could not reach the StudyFlow server.', 'error');
        } finally {
            const b = document.getElementById('exams-save');
            if (b) { b.disabled = false; b.textContent = 'Save dates and update my plan'; }
        }
    }

    // ---------------- real board past papers: timed like the real exam ----------------
    const RUN_KEY = 'studyflow_paper_run';
    let papers = [];          // last /api/past_papers answer
    let run = null;           // the paper being written: { paperId, startedAt, writingFrom }
    let pdfUrl = null;
    let runTick = null;
    let pendingNotice = null;   // shown once the page renders

    async function loadPapers() {
        try {
            const res = await api('/past_papers');
            if (res.ok) papers = (await res.json()).papers || [];
        } catch (e) {}
        return papers;
    }
    function hm(minutes) {
        const h = Math.floor(minutes / 60), m = minutes % 60;
        return [h ? `${h} hour${h > 1 ? 's' : ''}` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
    }
    function paperTimeText(p) {
        return `${hm(p.minutes)} writing${p.reading_minutes ? ` + ${p.reading_minutes} min reading` : ''} · ${p.max_marks} marks`;
    }
    function papersFor(subject) { return papers.filter(p => p.subject === subject); }

    let paperTab = null;      // subject shown in the past-paper list

    function yearLabel(p) { return `${p.year}${p.improvement ? ' Improvement' : ''}${p.specimen ? ' specimen' : ''}`; }
    function nextPaperFor(subject) {
        // newest paper the student has not sat yet, otherwise the one they sat longest ago
        const list = papersFor(subject);
        const fresh = list.filter(p => !p.attempts.length);
        if (fresh.length) return fresh[0];
        return list.slice().sort((a, b) => (a.attempts[0].taken_at < b.attempts[0].taken_at ? -1 : 1))[0] || null;
    }
    function scoreClass(pct) { return pct >= 75 ? 'text-emerald-300' : pct < 50 ? 'text-red-300' : 'text-amber-300'; }

    function papersSection() {
        const subjects = data.exams.map(x => x.subject).filter(s => papersFor(s).length);
        const box = el('div', 'space-y-4');
        box.id = 'past-papers';
        const head = el('div');
        const total = subjects.reduce((n, s) => n + papersFor(s).length, 0);
        head.append(el('h2', 'text-xl font-bold text-white', 'Past board papers, timed like the exam'),
            el('p', 'text-gray-400 text-sm mt-1 max-w-3xl', `${total} ICSE board papers and CISCE specimen papers (2017 to 2027) for your subjects. Each runs with the real time limit: 15 minutes reading time, then the full writing time. Write on paper, mark it with the answer key, and your marks shape your study plan.`));
        box.append(head);
        if (!subjects.length) {
            box.append(el('p', 'text-sm text-gray-500', 'No past papers are available for your subjects yet.'));
            return box;
        }
        if (!subjects.includes(paperTab)) {
            const next = nextExam();
            paperTab = next && subjects.includes(next.subject) ? next.subject : subjects[0];
        }
        const tabs = el('div', 'flex gap-2 overflow-x-auto pb-1 custom-scrollbar');
        subjects.forEach(s => {
            const on = s === paperTab;
            const t = el('button', `shrink-0 text-xs font-bold rounded-full px-4 py-2 border transition-colors ${on
                ? 'bg-accent text-white border-accent' : 'bg-surface border-border text-gray-300 hover:text-white'}`, `${s} · ${papersFor(s).length}`);
            t.type = 'button';
            t.addEventListener('click', () => {
                paperTab = s;
                const old = document.getElementById('past-papers');
                if (old) old.replaceWith(papersSection());
            });
            tabs.append(t);
        });
        box.append(tabs);

        const exam = data.exams.find(x => x.subject === paperTab);
        if (exam && exam.start) box.append(el('p', 'text-xs text-gray-500', `Tip: sit papers at ${exam.start}, the same time your real ${paperTab} exam begins.`));
        const list = el('div', 'rounded-2xl border border-border overflow-hidden divide-y divide-border');
        papersFor(paperTab).forEach(p => {
            const row = el('div', 'flex flex-wrap items-center gap-3 px-4 py-3 bg-surface/30 hover:bg-surface/60 transition-colors');
            const yr = el('div', 'w-28 shrink-0');
            yr.append(el('div', 'text-base font-black text-white', String(p.year)));
            if (p.improvement) yr.append(el('div', 'text-[10px] font-bold uppercase tracking-wider text-amber-300', 'Improvement'));
            if (p.specimen) yr.append(el('div', 'text-[10px] font-bold uppercase tracking-wider text-sky-300', 'Specimen'));
            const mid = el('div', 'flex-1 min-w-[180px]');
            mid.append(el('div', 'text-sm font-bold text-gray-200 break-words', p.title.replace(/^ICSE \d{4}( Improvement)? (board|specimen) paper: /, '')),
                el('div', 'text-xs text-gray-500', paperTimeText(p) + (p.key_possible === false ? ' · practical, no answer key' : p.official_key ? ' · official CISCE answer key' : p.has_key ? ' · answer key ready' : '')));
            const res = el('div', 'w-28 text-right shrink-0');
            if (p.attempts.length) {
                const last = p.attempts[0];
                res.append(el('div', `text-lg font-black ${scoreClass(last.pct)}`, `${last.pct}%`),
                    el('div', 'text-[10px] text-gray-500', `${last.marks}/${last.max_marks}${p.attempts.length > 1 ? ` · ${p.attempts.length} tries` : ''}`));
            } else {
                res.append(el('div', 'text-xs text-gray-600', 'Not tried'));
            }
            const btn = el('button', 'shrink-0 bg-accent text-white font-bold rounded-xl px-4 py-2 text-sm hover:bg-blue-600 transition-all',
                p.attempts.length ? 'Again' : 'Start');
            btn.type = 'button';
            btn.addEventListener('click', () => confirmStart(p));
            row.append(yr, mid, res, btn);
            list.append(row);
        });
        box.append(list);
        return box;
    }

    // Fills the subject grid so there is never an empty half row: past-paper progress at a glance.
    function progressCard(span) {
        const card = el('div', `rounded-2xl border border-border bg-surface/60 p-5 space-y-4 ${span ? 'md:col-span-2' : ''}`);
        card.append(el('h3', 'text-lg font-bold text-white', 'Your board paper scores'));
        const mine = data.exams.map(x => x.subject);
        const tries = papers.filter(p => mine.includes(p.subject)).flatMap(p => p.attempts.map(a => ({ ...a, subject: p.subject })));
        const stats = el('div', 'grid grid-cols-3 gap-2');
        const avg = tries.length ? Math.round(tries.reduce((a, t) => a + t.pct, 0) / tries.length) : null;
        const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 16);
        stats.append(stat(tries.length, 'Papers sat'), stat(avg == null ? '-' : `${avg}%`, 'Average'),
            stat(tries.filter(t => t.taken_at >= weekAgo).length, 'This week'));
        card.append(stats);
        const bars = el('div', 'space-y-2');
        let any = false;
        mine.forEach(s => {
            const last = tries.filter(t => t.subject === s).sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1))[0];
            const row = el('div', 'grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-3');
            row.append(el('span', 'text-xs font-bold text-gray-300 truncate', s));
            const track = el('div', 'h-2.5 rounded-full bg-gray-900 border border-gray-800 overflow-hidden');
            if (last) {
                any = true;
                const fill = el('div', `h-full rounded-full ${last.pct >= 75 ? 'bg-emerald-400' : last.pct < 50 ? 'bg-red-400' : 'bg-amber-400'}`);
                fill.style.width = `${last.pct}%`;
                track.append(fill);
            }
            row.append(track, el('span', `text-xs font-black text-right ${last ? scoreClass(last.pct) : 'text-gray-600'}`, last ? `${last.pct}%` : '-'));
            bars.append(row);
        });
        card.append(bars);
        const next = nextExam();
        const suggest = next && nextPaperFor(next.subject);
        if (suggest) {
            const b = el('button', 'w-full bg-accent text-white font-bold rounded-xl px-4 py-3 text-sm hover:bg-blue-600 transition-all',
                `Next up: ${next.subject} ${yearLabel(suggest)} paper (${hm(suggest.minutes)})`);
            b.type = 'button';
            b.addEventListener('click', () => confirmStart(suggest));
            card.append(b);
        }
        if (!any) card.append(el('p', 'text-xs text-gray-500', 'Sit a timed paper and your score for each subject shows up here.'));
        return card;
    }

    // Full-screen exam room
    function overlay() {
        let o = document.getElementById('paper-room');
        if (!o) {
            o = el('div', 'fixed inset-0 z-[99999] bg-background flex flex-col');
            o.id = 'paper-room';
            document.body.append(o);
        }
        return o;
    }
    function closeRoom() {
        const o = document.getElementById('paper-room');
        if (o) o.remove();
        if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
        clearInterval(runTick);
    }
    function saveRun() { try { run ? localStorage.setItem(RUN_KEY, JSON.stringify(run)) : localStorage.removeItem(RUN_KEY); } catch (e) {} }

    function confirmStart(p) {
        const o = overlay();
        o.innerHTML = '';
        const box = el('div', 'm-auto max-w-lg w-[calc(100%-2rem)] glass-card rounded-2xl border border-border p-6 md:p-8 space-y-4');
        box.append(el('h2', 'text-2xl font-bold text-white', p.title),
            el('p', 'text-gray-300 text-sm', `Time allowed: ${paperTimeText(p)}.`));
        const ul = el('ul', 'text-sm text-gray-400 space-y-1 list-disc pl-5');
        ['Keep paper, pens and the things the real exam allows ready.',
         p.reading_minutes ? `The first ${p.reading_minutes} minutes are reading time: read the paper, do not write yet.` : 'The clock starts as soon as you begin.',
         'Write your answers on paper, just like the board exam.',
         'When time is up you can finish, then mark it and enter your marks.'].forEach(t => ul.append(el('li', '', t)));
        box.append(ul);
        const row = el('div', 'flex flex-wrap gap-3 pt-2');
        const go = el('button', 'bg-accent text-white font-bold rounded-xl px-5 py-3 hover:bg-blue-600', 'Start the clock');
        go.type = 'button';
        go.addEventListener('click', () => {
            run = { paperId: p.id, startedAt: Date.now(), writingFrom: Date.now() + p.reading_minutes * 60000 };
            saveRun();
            openRoom(p);
        });
        const cancel = el('button', 'bg-surface border border-border text-gray-300 font-bold rounded-xl px-5 py-3 hover:text-white', 'Not now');
        cancel.type = 'button';
        cancel.addEventListener('click', closeRoom);
        row.append(go, cancel);
        box.append(row);
        o.append(box);
    }

    // Starts writing the answer key while the student sits the paper, so it is ready when they finish.
    function prepareKey(p) {
        if (p.key_possible === false || p.has_key || p.official_key) return;
        api(`/past_papers/${encodeURIComponent(p.id)}/answer_key`, { method: 'POST' }).catch(() => {});
    }

    async function openRoom(p) {
        prepareKey(p);
        const o = overlay();
        o.innerHTML = '';
        const bar = el('div', 'flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3 border-b border-border bg-surface');
        const left = el('div', 'min-w-0');
        left.append(el('div', 'text-sm font-bold text-white truncate', p.title),
            el('div', 'text-xs text-gray-400', paperTimeText(p)));
        const mid = el('div', 'text-center');
        const stage = el('div', 'text-[11px] uppercase tracking-wider font-bold text-gray-400');
        stage.id = 'paper-stage';
        const clock = el('div', 'text-3xl font-black font-mono text-white');
        clock.id = 'paper-clock';
        mid.append(stage, clock);
        const right = el('div', 'flex gap-2');
        const skip = el('button', 'text-xs font-bold rounded-lg px-3 py-2 bg-surface border border-border text-gray-300 hover:text-white', 'Start writing now');
        skip.id = 'paper-skip';
        skip.type = 'button';
        skip.addEventListener('click', () => { run.writingFrom = Date.now(); saveRun(); updateRun(p); });
        const done = el('button', 'text-sm font-bold rounded-lg px-4 py-2 bg-accent text-white hover:bg-blue-600', 'I have finished');
        done.type = 'button';
        done.addEventListener('click', () => markForm(p));
        const quit = el('button', 'text-sm font-bold rounded-lg px-3 py-2 bg-surface border border-border text-gray-400 hover:text-red-300', 'Give up');
        quit.type = 'button';
        quit.addEventListener('click', async () => {
            if (!await window.sfConfirm('Stop this paper? Nothing will be saved.', { okText: 'Stop paper', cancelText: 'Keep going', danger: true })) return;
            run = null; saveRun(); closeRoom();
        });
        right.append(skip, done, quit);
        bar.append(left, mid, right);
        const banner = el('div', 'hidden px-4 py-2 text-center text-sm font-bold bg-red-500/15 text-red-200 border-b border-red-500/30');
        banner.id = 'paper-banner';
        const body = el('div', 'flex-1 min-h-0 relative bg-black');
        body.append(el('p', 'text-gray-400 p-6', 'Loading the question paper...'));
        o.append(bar, banner, body);
        runTick = setInterval(() => updateRun(p), 1000);
        updateRun(p);
        try {
            const res = await api(`/past_papers/${encodeURIComponent(p.id)}/file`);
            if (!res.ok) throw new Error(await errorText(res, 'Could not open the paper'));
            if (pdfUrl) URL.revokeObjectURL(pdfUrl);
            pdfUrl = URL.createObjectURL(await res.blob());
            body.innerHTML = '';
            // Browsers that cannot show a PDF inside the page (most Android phones) get a big button instead
            // of a blank white box: the paper opens in the phone's PDF viewer while the clock keeps running here.
            const inline = navigator.pdfViewerEnabled !== false;
            const open = el('a', inline
                ? 'absolute bottom-3 right-3 text-xs font-bold rounded-lg px-3 py-2 bg-surface/90 border border-border text-gray-200 hover:text-white'
                : 'bg-accent text-white font-bold rounded-xl px-6 py-4 text-lg', inline ? 'Open paper in a new tab' : 'Open the question paper');
            open.href = pdfUrl;
            open.target = '_blank';
            open.rel = 'noopener';
            open.download = `${p.id}.pdf`;
            if (inline) {
                const frame = el('iframe', 'w-full h-full border-0 bg-white');
                frame.title = p.title;
                frame.src = pdfUrl;
                open.removeAttribute('download');
                body.append(frame, open);
            } else {
                const box = el('div', 'h-full flex flex-col items-center justify-center gap-4 p-6 text-center');
                box.append(open, el('p', 'text-gray-400 text-sm max-w-xs', 'The paper opens in your PDF viewer. Come back to this tab when you finish: the clock keeps running here.'));
                body.append(box);
            }
        } catch (e) {
            body.innerHTML = '';
            body.append(el('p', 'text-red-300 p-6', e.message || 'Could not open the paper.'));
        }
    }

    function updateRun(p) {
        if (!run) return;
        const now = Date.now();
        const stage = document.getElementById('paper-stage');
        const clock = document.getElementById('paper-clock');
        const skip = document.getElementById('paper-skip');
        const banner = document.getElementById('paper-banner');
        if (!stage || !clock) return;
        const fmt = ms => { const t = splitTime(Math.abs(ms)); return `${t.d * 24 + t.h}:${pad(t.m)}:${pad(t.s)}`; };
        if (now < run.writingFrom) {
            stage.textContent = 'Reading time - do not write yet';
            stage.className = 'text-[11px] uppercase tracking-wider font-bold text-blue-300';
            clock.textContent = fmt(run.writingFrom - now);
            clock.className = 'text-3xl font-black font-mono text-blue-200';
            if (skip) skip.classList.remove('hidden');
            return;
        }
        if (skip) skip.classList.add('hidden');
        const left = run.writingFrom + p.minutes * 60000 - now;
        if (left > 0) {
            stage.textContent = 'Writing time left';
            stage.className = 'text-[11px] uppercase tracking-wider font-bold text-gray-400';
            clock.textContent = fmt(left);
            clock.className = 'text-3xl font-black font-mono ' + (left < 10 * 60000 ? 'text-amber-300' : 'text-white');
        } else {
            stage.textContent = "Time's up - pens down";
            stage.className = 'text-[11px] uppercase tracking-wider font-bold text-red-300';
            clock.textContent = '+' + fmt(left);
            clock.className = 'text-3xl font-black font-mono text-red-300';
            if (banner) {
                banner.textContent = 'Time is up. In the real exam you would stop now. Press "I have finished" to mark your paper.';
                banner.classList.remove('hidden');
            }
        }
    }

    // ---------------- answer key laid out like the question paper ----------------
    const KEY_CSS = `
.akey{background:#fff;color:#111827;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.55;padding:28px 30px}
.akey .ak-head{text-align:center;border-bottom:2px solid #111827;padding-bottom:10px;margin-bottom:14px}
.akey .ak-title{font-size:19px;font-weight:700;letter-spacing:.02em}
.akey .ak-sub{font-size:13px;color:#374151;margin-top:2px}
.akey .ak-src{font-size:12px;color:#92400e;margin-top:6px;font-style:italic}
.akey .ak-section{font-weight:700;text-transform:uppercase;font-size:13px;margin:18px 0 6px;color:#1f2937;font-style:italic}
.akey .ak-q{margin-top:16px;break-inside:avoid-page}
.akey .ak-qn{font-weight:700;font-size:16px;border-bottom:1px solid #d1d5db;margin-bottom:6px}
.akey .ak-part{display:grid;grid-template-columns:4.2em minmax(0,1fr);gap:6px;margin:6px 0;break-inside:avoid}
.akey .ak-part>div{min-width:0;overflow-wrap:anywhere}
.akey .ak-label{font-weight:700}
.akey .ak-step{display:flex;justify-content:space-between;gap:16px}
.akey .ak-step b{white-space:nowrap;font-family:Arial,sans-serif;font-size:13px}
.akey .ak-total{font-family:Arial,sans-serif;font-size:12px;color:#4b5563}
.akey .ak-note{font-size:12.5px;color:#4b5563;font-style:italic}
.akey mjx-container{color:#111827}
/* Long formulas scroll sideways inside their own line on a phone instead of running off the page. */
.akey mjx-container:not([display]){display:inline-block;max-width:100%;overflow-x:auto;overflow-y:hidden;vertical-align:middle}
.akey mjx-container[display]{max-width:100%;overflow-x:auto;overflow-y:hidden}
.akey .ak-pen{margin-top:6px;border-left:3px solid #dc2626;background:#fef2f2;padding:5px 9px;border-radius:0 6px 6px 0;font-family:Arial,sans-serif;font-size:12.5px;color:#991b1b;line-height:1.45}
.akey .ak-pen b{color:#b91c1c}
.akey .ak-pen ul{margin:2px 0 0 16px;padding:0}
.akey .ak-credit{font-size:11.5px;color:#991b1b;margin-top:6px;font-family:Arial,sans-serif}
.akey .ak-flag{margin-top:6px;border-left:3px solid #d97706;background:#fffbeb;padding:5px 9px;border-radius:0 6px 6px 0;font-family:Arial,sans-serif;font-size:12.5px;color:#92400e}
.akey .ak-report{margin-top:4px;font-family:Arial,sans-serif;font-size:11.5px;color:#6b7280;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline}
.akey .ak-report:disabled{cursor:default;text-decoration:none;color:#92400e}
@media print{.akey .ak-report{display:none}}
.akey .ak-general{margin-top:22px;border:1.5px solid #fca5a5;border-radius:8px;padding:10px 14px;background:#fff7f7;font-family:Arial,sans-serif;font-size:13px;color:#7f1d1d;break-inside:avoid}
.akey .ak-general h4{margin:0 0 4px;font-size:14px;color:#b91c1c}
.akey .ak-general ul{margin:4px 0 0 18px;padding:0}
@media (max-width:600px){.akey{padding:16px 12px;font-size:14px}.akey .ak-part{grid-template-columns:3.4em minmax(0,1fr)}.akey .ak-step{gap:8px}}
@media print{.akey{padding:0}.akey mjx-container{overflow:visible!important;max-width:none!important}}`;
    function escHtml(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function keyHtml(key, p) {
        const out = [];
        const ex = key.examiner && (key.examiner.tips || key.examiner.paper_notes) ? key.examiner : null;
        out.push(`<div class="ak-head"><div class="ak-title">ANSWER KEY &amp; MARKING SCHEME</div>
            <div class="ak-sub">${escHtml(p.title)}</div><div class="ak-sub">Maximum Marks: ${escHtml(key.max_marks || p.max_marks)}</div>
            ${key.source === 'official' ? '' : '<div class="ak-src">Written by AI from the question paper. If an answer looks wrong, check with your teacher.</div>'}
            ${ex ? `<div class="ak-credit">✎ Red-pen notes show where most students lost marks on this paper. They are our short summaries of the examiners' comments in CISCE's ${escHtml(ex.report || 'Analysis of Pupil Performance')}${ex.url ? ` (<a href="${escHtml(ex.url)}" target="_blank" rel="noopener" style="color:#991b1b">source</a>)` : ''}. StudyFlow is not linked to CISCE.</div>` : ''}</div>`);
        let lastNum = null, lastChoice = '';
        const shownPen = new Set();
        // The examiner note for a part: exact label first, then its parent ("2(ii)(b)" -> "2(ii)" -> "2"), each shown once.
        const penFor = label => {
            if (!ex || !ex.tips) return '';
            let k = String(label || '').toLowerCase().replace(/^\s*q(uestion)?\s*/, '').replace(/\s+/g, '');
            while (k) {
                if (ex.tips[k] !== undefined) {
                    if (shownPen.has(k)) return '';
                    shownPen.add(k);
                    const t = ex.tips[k];
                    const list = Array.isArray(t) ? t : [t];
                    const body = list.length > 1 ? `<ul>${list.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>` : escHtml(list[0]);
                    return `<div class="ak-pen"><b>✎ Where students lost marks${ex.year ? ` (${escHtml(ex.year)})` : ''}:</b> ${body}</div>`;
                }
                const cut = k.replace(/\([^()]*\)$/, '');
                if (cut === k) break;
                k = cut;
            }
            return '';
        };
        (key.questions || []).forEach(item => {
            const label = String(item.q || '').replace(/^\s*Q(uestion)?\s*/i, '');
            const m = label.match(/^(\d+)\s*(.*)$/);
            const num = m ? m[1] : label, part = m ? m[2] : '';
            if (item.choice && item.choice !== lastChoice) out.push(`<div class="ak-section">${escHtml(item.choice)}</div>`);
            lastChoice = item.choice || lastChoice;
            if (num !== lastNum) {
                if (lastNum !== null) out.push('</div>');
                out.push(`<div class="ak-q"><div class="ak-qn">Question ${escHtml(num)}</div>`);
                lastNum = num;
            }
            const lines = String(item.answer || '').split('\n').map(l => l.trim()).filter(Boolean);
            let stepMarks = false;
            const body = lines.map(l => {
                const sm = l.match(/^(.*?)\s*\[\s*([\d½.]+(?:\s*\+\s*[\d½.]+)*)\s*(?:marks?)?\s*\]\s*$/i);
                if (sm) { stepMarks = true; return `<div class="ak-step"><span>${escHtml(sm[1])}</span><b>[${escHtml(sm[2])}]</b></div>`; }
                return `<div>${escHtml(l)}</div>`;
            }).join('');
            const total = `<div class="ak-total">${item.marks} mark${item.marks === 1 ? '' : 's'}</div>`;
            const note = !stepMarks && item.marking ? `<div class="ak-note">Marking: ${escHtml(item.marking)}</div>` : '';
            let flag = '';
            if (key.source !== 'official') {
                const f = (key.flags || {})[item.q];
                flag = (f ? `<div class="ak-flag">⚠ ${f.count === 1 ? 'A student has' : `${f.count} students have`} flagged this answer as possibly wrong. Check it with your textbook or teacher.</div>` : '')
                    + `<button type="button" class="ak-report" data-q="${escHtml(item.q)}"${f && f.mine ? ' disabled' : ''}>${f && f.mine ? '⚑ You flagged this answer' : '⚑ This answer looks wrong'}</button>`;
            }
            out.push(`<div class="ak-part"><div class="ak-label">${escHtml(part || '')}</div><div>${body}${note}${total}${penFor(label)}${flag}</div></div>`);
        });
        if (lastNum !== null) out.push('</div>');
        if (ex && ((ex.hard || []).length || (ex.advice || []).length || (ex.paper_notes || []).length)) {
            out.push('<div class="ak-general">');
            if ((ex.paper_notes || []).length) out.push(`<h4>✎ Where students lost marks on this paper${ex.year ? ` (${escHtml(ex.year)})` : ''}</h4><ul>${ex.paper_notes.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`);
            if ((ex.hard || []).length) out.push(`<h4${(ex.paper_notes || []).length ? ' style="margin-top:10px"' : ''}>✎ Topics most students found hard${ex.year ? ` in ${escHtml(ex.year)}` : ''}</h4><ul>${ex.hard.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`);
            if ((ex.advice || []).length) out.push(`<h4 style="margin-top:10px">✎ Examiners' advice for the exam</h4><ul>${ex.advice.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`);
            out.push('</div>');
        }
        return out.join('');
    }
    function ensureKeyCss() {
        if (document.getElementById('akey-css')) return;
        const st = document.createElement('style');
        st.id = 'akey-css'; st.textContent = KEY_CSS;
        document.head.append(st);
    }
    // Typesets the maths; a formula MathJax still cannot read is shown as plain text instead of "Math input error".
    function typesetSafe(node) {
        ensureKeyCss();
        if (!(window.MathJax && MathJax.typesetPromise)) return;
        MathJax.typesetPromise([node]).then(() => {
            (MathJax.startup.document.getMathItemsWithin(node) || []).forEach(it => {
                const r = it.typesetRoot;
                if (r && r.querySelector && r.querySelector('mjx-merror')) r.replaceWith(document.createTextNode(it.math));
            });
        }).catch(() => {});
    }
    // Prints the key as it is shown (maths already drawn): "Save as PDF" in the print dialog gives a PDF.
    function printKey(sheet) {
        ensureKeyCss();
        if (!document.getElementById('akey-print-css')) {
            const st = document.createElement('style');
            st.id = 'akey-print-css';
            st.textContent = '#ak-print{display:none}@media print{body.ak-printing>*:not(#ak-print){display:none!important}' +
                'body.ak-printing{background:#fff!important;height:auto!important;overflow:visible!important}' +
                '#ak-print{display:block;position:static!important}#ak-print,#ak-print *{visibility:visible!important}@page{margin:14mm}}';
            document.head.append(st);
        }
        const old = document.getElementById('ak-print');
        if (old) old.remove();
        const holder = el('div', 'akey');
        holder.id = 'ak-print';
        holder.innerHTML = sheet.innerHTML;
        document.body.append(holder);
        document.body.classList.add('ak-printing');
        // The copy stays in the page (hidden on screen) and is replaced next time, so a slow print dialog still has it.
        const done = () => { document.body.classList.remove('ak-printing'); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        window.print();
    }

    function markForm(p) {
        clearInterval(runTick);
        const now = Date.now();
        const used = Math.max(0, Math.round((now - run.writingFrom) / 60000));
        const inTime = now <= run.writingFrom + p.minutes * 60000 + 60000;
        const o = overlay();
        o.innerHTML = '';
        const scroll = el('div', 'flex-1 overflow-y-auto p-4');
        const box = el('div', 'mx-auto my-6 max-w-3xl glass-card rounded-2xl border border-border p-5 md:p-8 space-y-5');
        box.append(el('h2', 'text-2xl font-bold text-white', 'Check your answers'),
            el('p', 'text-sm text-gray-400', `You wrote for ${hm(used) || 'less than a minute'}${inTime ? ', within the time limit.' : `, which is over the ${hm(p.minutes)} limit.`} Mark your answer sheet with the answer key below, like a teacher would: give the marks shown for each step, add them up, and type your total at the bottom.`));
        if (pdfUrl) {
            const open = el('a', 'inline-block text-xs font-bold rounded-lg px-3 py-2 bg-surface border border-border text-gray-200 hover:text-white', 'Open the question paper in a new tab');
            open.href = pdfUrl; open.target = '_blank'; open.rel = 'noopener';
            box.append(open);
        }

        // --- answer key ---
        const keyBox = el('div', 'space-y-3');
        box.append(keyBox);

        // --- total + chapters + save ---
        const marksRow = el('label', 'block space-y-1');
        const marks = el('input', 'w-40 bg-surfaceHighlight border border-border rounded-xl px-4 py-3 text-white text-xl font-bold focus:border-accent outline-none');
        marks.type = 'number'; marks.min = '0'; marks.max = String(p.max_marks); marks.step = '0.5'; marks.id = 'paper-marks';
        const mline = el('div', 'flex items-center gap-3');
        mline.append(marks, el('span', 'text-gray-300 font-bold', `out of ${p.max_marks}`));
        const totalHint = el('p', 'text-xs text-gray-500', 'Add up the marks you gave yourself and type the total.');
        marksRow.append(el('span', 'text-xs font-semibold text-gray-400 uppercase tracking-wider', 'Your total marks'), mline, totalHint);
        box.append(marksRow);
        const weakGroup = el('div', 'space-y-2');
        weakGroup.setAttribute('data-check-group', '');
        const weakHead = el('div', 'flex items-center justify-between gap-3');
        const allBtns = el('span', 'flex items-center gap-2 text-xs font-bold whitespace-nowrap shrink-0');
        const selAll = el('button', 'text-accent hover:underline', 'Select all'); selAll.type = 'button'; selAll.dataset.checkAll = '1';
        const clrAll = el('button', 'text-gray-400 hover:text-white', 'Clear all'); clrAll.type = 'button'; clrAll.dataset.checkAll = '0';
        allBtns.append(selAll, el('span', 'text-gray-600', '\u00b7'), clrAll);
        weakHead.append(el('div', 'text-xs font-semibold text-gray-400 uppercase tracking-wider', 'Chapters where you lost marks (optional)'), allBtns);
        weakGroup.append(weakHead);
        const chips = el('div', 'flex flex-wrap gap-2');
        (p.chapters || []).forEach(ch => {
            const lab = el('label', 'cursor-pointer');
            const cb = el('input', 'peer sr-only paper-weak');
            cb.type = 'checkbox'; cb.value = ch;
            const span = el('span', 'inline-block text-xs font-bold rounded-full px-3 py-1.5 border border-border text-gray-300 peer-checked:bg-red-500/20 peer-checked:border-red-400/60 peer-checked:text-red-200', ch);
            lab.append(cb, span);
            chips.append(lab);
        });
        weakGroup.append(chips);
        box.append(weakGroup);

        function renderKey(key) {
            keyBox.innerHTML = '';
            const head = el('div', 'flex flex-wrap items-center justify-between gap-2');
            const printBtn = el('button', 'text-xs font-bold rounded-lg px-3 py-2 bg-accent text-white hover:bg-blue-600', 'Print or save as PDF');
            printBtn.type = 'button';
            printBtn.addEventListener('click', () => printKey(sheet));
            const sheet = el('div', 'akey rounded-2xl overflow-x-auto');
            head.append(el('h3', 'text-lg font-bold text-white', 'Answer key'), printBtn);
            keyBox.append(head);
            sheet.innerHTML = keyHtml(key, p);
            keyBox.append(sheet);
            sheet.addEventListener('click', async e => {
                const b = e.target.closest('.ak-report');
                if (!b || b.disabled) return;
                b.disabled = true;
                try {
                    const res = await api(`/past_papers/${encodeURIComponent(p.id)}/answer_key/report`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: b.dataset.q })
                    });
                    b.textContent = res.ok ? '⚑ Thanks - every student now sees a warning on this answer' : 'Could not send. Try again.';
                    if (!res.ok) b.disabled = false;
                } catch (err) { b.textContent = 'Could not send. Try again.'; b.disabled = false; }
            });
            typesetSafe(sheet);
        }

        function keyMessage(text, retry) {
            keyBox.innerHTML = '';
            const m = el('div', 'rounded-2xl border border-border bg-surface/40 p-4 text-sm text-gray-300 space-y-3');
            m.append(el('p', '', text));
            if (retry) {
                const b = el('button', 'bg-accent text-white font-bold rounded-xl px-4 py-2 text-sm hover:bg-blue-600', 'Try again');
                b.type = 'button';
                b.addEventListener('click', loadKey);
                m.append(b);
            }
            keyBox.append(m);
        }

        // Specimen papers: CISCE's own marking scheme, shown as it was published.
        async function loadOfficialKey() {
            keyMessage('Loading the official answer key...');
            try {
                const res = await api(`/past_papers/${encodeURIComponent(p.id)}/key_file`);
                if (!res.ok) { keyMessage(await errorText(res, 'Could not load the answer key.') + ' You can still enter your total below.', true); return; }
                const url = URL.createObjectURL(await res.blob());
                keyBox.innerHTML = '';
                const head = el('div', 'flex flex-wrap items-center justify-between gap-2');
                const open = el('a', 'text-xs font-bold rounded-lg px-3 py-2 bg-accent text-white hover:bg-blue-600', 'Open, print or save the answer key');
                open.href = url; open.target = '_blank'; open.rel = 'noopener';
                head.append(el('h3', 'text-lg font-bold text-white', 'Official answer key'), open);
                const note = el('p', 'text-xs text-emerald-300', 'This is CISCE\'s own marking scheme for this specimen paper. The marks for each step are in [ ] on the right.');
                const frame = el('iframe', 'w-full h-[75vh] rounded-2xl border border-border bg-white');
                frame.title = 'Official answer key';
                frame.style.height = '75vh';
                frame.src = url;
                keyBox.append(head, note, frame);
            } catch (e) {
                keyMessage('Could not reach the StudyFlow server. You can still enter your total below.', true);
            }
        }

        async function loadKey() {
            if (p.key_possible === false) {
                keyMessage('This is a practical paper, so there is no written answer key. Ask your art teacher to mark it, then enter the marks below.');
                return;
            }
            if (p.official_key) { loadOfficialKey(); return; }
            keyMessage('Loading the answer key...');
            const url = `/past_papers/${encodeURIComponent(p.id)}/answer_key`;
            try {
                let res = await api(url);
                if (res.status === 404) res = await api(url, { method: 'POST' });
                // The key is being written in the background (it starts when the paper starts): wait for it.
                const t0 = Date.now();
                while (res.status === 202 && Date.now() - t0 < 8 * 60000) {
                    const info = await res.json().catch(() => ({}));
                    const sec = (info.seconds || 0);
                    keyMessage(`The AI is writing the answer key for this paper (${sec}s so far). This happens only once, then every student gets it straight away.`);
                    await new Promise(r => setTimeout(r, 3000));
                    if (!document.body.contains(keyBox)) return;
                    res = await api(url);
                }
                if (res.status === 202) { keyMessage('The answer key is still being written. Press Try again in a minute, or enter your total below.', true); return; }
                if (res.status === 409) {
                    keyMessage('The answer key needs the AI, and it is not connected yet. Add your Gemini key in Settings and press Try again, or mark the paper with your teacher and enter your total below.', true);
                    return;
                }
                if (!res.ok) { keyMessage(await errorText(res, 'Could not load the answer key.') + ' You can still enter your total below.', true); return; }
                renderKey(await res.json());
            } catch (e) {
                keyMessage('Could not reach the StudyFlow server. You can still enter your total below.', true);
            }
        }

        const err = el('p', 'text-red-400 text-sm font-bold min-h-[1.25rem]');
        const row = el('div', 'flex flex-wrap gap-3');
        const save = el('button', 'bg-accent text-white font-bold rounded-xl px-5 py-3 hover:bg-blue-600 disabled:opacity-60', 'Save marks and update my plan');
        save.type = 'button';
        const back = el('button', 'bg-surface border border-border text-gray-300 font-bold rounded-xl px-5 py-3 hover:text-white', 'Back to the paper');
        back.type = 'button';
        back.addEventListener('click', () => openRoom(p));
        save.addEventListener('click', async () => {
            const value = Number(marks.value);
            if (marks.value === '' || isNaN(value) || value < 0 || value > p.max_marks) {
                err.textContent = `Enter your marks, from 0 to ${p.max_marks}.`;
                return;
            }
            save.disabled = true;
            save.textContent = 'Saving...';
            try {
                const weak = [...box.querySelectorAll('.paper-weak:checked')].map(c => c.value);
                const res = await api(`/past_papers/${encodeURIComponent(p.id)}/attempts`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ marks: value, minutes_used: used, finished_in_time: inTime, weak_chapters: weak })
                });
                if (!res.ok) throw new Error(await errorText(res, 'Could not save your marks.'));
                const out = await res.json();
                const gen = await api('/calendar/generate', { method: 'POST' });
                const genData = gen.ok ? await gen.json().catch(() => ({})) : {};
                const long = window.studyflowTooLongText ? window.studyflowTooLongText(genData) : '';
                run = null; saveRun(); closeRoom();
                pendingNotice = `Saved: ${out.attempt.marks}/${out.attempt.max_marks} (${out.attempt.pct}%). ` +
                    (gen.ok ? `Your study plan is updated: ${out.effect}` : `${out.effect} Set up your free times in Study Calendar so the plan can follow it.`) + (long ? ' ' + long : '');
                if (isPageOpen()) {
                    await Promise.all([load(), loadPapers()]);
                    renderPage();
                } else {
                    openPage();   // its menu handler reloads and renders the page
                }
            } catch (e) {
                err.textContent = e.message || 'Could not save your marks.';
                save.disabled = false;
                save.textContent = 'Save marks and update my plan';
            }
        });
        row.append(save, back);
        box.append(err, row);
        scroll.append(box);
        o.append(scroll);
        loadKey();
    }

    // A paper that was running when the page was closed or reloaded carries on where it was.
    async function resumeRun() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(RUN_KEY) || 'null'); } catch (e) {}
        if (!saved || !saved.paperId || document.getElementById('paper-room')) return;
        if (!papers.length) await loadPapers();
        const p = papers.find(x => x.id === saved.paperId);
        if (!p || Date.now() - saved.startedAt > (p.reading_minutes + p.minutes) * 60000 + 6 * 3600000) { run = null; saveRun(); return; }
        run = saved;
        openRoom(p);
    }
    window.addEventListener('beforeunload', e => {
        if (run && document.getElementById('paper-clock')) { e.preventDefault(); e.returnValue = ''; }
    });

    // The Study Calendar's "Sit this paper now" button opens the named paper here.
    window.StudyExams = {
        async sitPaper(id) {
            openPage();
            await loadPapers();
            const p = papers.find(x => x.id === id);
            if (!p) { notice('That paper could not be found. Pick one from the list below.', 'error'); return; }
            if (run && run.paperId !== id && document.getElementById('paper-clock')) return;
            confirmStart(p);
        }
    };

    // ---------------- wiring ----------------
    document.querySelectorAll('.nav-btn[data-target="exams"]').forEach(btn =>
        btn.addEventListener('click', async () => {
            if (root && !data) root.innerHTML = '<p class="text-gray-400 p-2">Loading your exams...</p>';
            await Promise.all([load(), loadPapers()]);
            renderPage();
        }));
    // The calendar can change readiness numbers: refresh when the dashboard is opened.
    document.querySelectorAll('.nav-btn[data-target="dashboard"]').forEach(btn => btn.addEventListener('click', () => { stepsLater = false; load(); }));

    // Show the dashboard card once the student is signed in (the main app becomes visible).
    const mainApp = document.getElementById('main-app');
    const tryLoad = () => { if (!data && localStorage.getItem(TOKEN_KEY) && (!mainApp || !mainApp.classList.contains('hidden'))) load().then(d => { if (d) resumeRun(); }); };
    if (mainApp) new MutationObserver(tryLoad).observe(mainApp, { attributes: true, attributeFilter: ['class', 'style'] });
    setTimeout(tryLoad, 800);
    tick = setInterval(updateClocks, 1000);
    setInterval(() => { if (localStorage.getItem(TOKEN_KEY)) load(); }, 10 * 60 * 1000);
});
