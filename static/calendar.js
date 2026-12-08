/* StudyFlow study calendar: day / week / month / schedule views in the style of Google Calendar.
 * Study sessions come from the planner; the student's own events (school, tuition, sport...) are kept here too
 * and the planner works around them. app.js calls StudyCalendar.init() and passes in the helpers it needs. */
(function () {
    'use strict';

    const HOUR_PX = 64;          // height of one hour in the day and week views
    const SNAP = 15;             // minutes: drag, resize and click-to-create snap to this
    const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const VIEW_KEY = 'studyflow_cal_view';
    const HIDDEN_KEY = 'studyflow_cal_hidden';
    const TASK_QUIZ_SIZE = 5;
    const MY_EVENTS = '__events';
    const EXAMS = '__exams';

    const COLORS = {
        blue: '#4f7cff', green: '#10b981', red: '#ef4444', yellow: '#eab308', purple: '#8b5cf6',
        pink: '#ec4899', orange: '#f97316', teal: '#14b8a6', gray: '#6b7280'
    };
    const SUBJECT_COLORS = {
        'Mathematics': '#4f7cff', 'Physics': '#8b5cf6', 'Chemistry': '#14b8a6', 'Biology': '#22c55e',
        'English Literature': '#ec4899', 'English Language': '#f472b6', 'History & Civics': '#f97316',
        'Geography': '#84cc16', 'Computer Applications': '#06b6d4', 'Second Language (Hindi)': '#eab308',
        'Second Language (Tamil)': '#f59e0b', 'Second Language (French)': '#a78bfa', 'Art (Group III)': '#fb7185'
    };
    const EXTRA = ['#38bdf8', '#c084fc', '#fb923c', '#4ade80', '#facc15', '#f87171'];
    const KIND_LABEL = { study: 'Study', revise: 'Revise', revisit: 'Revisit weak chapter', paper: 'Past paper', fullpaper: 'Solve full paper' };
    const REPEAT_LABEL = { none: 'Does not repeat', daily: 'Every day', weekdays: 'Every weekday (Mon to Fri)', weekly: 'Every week' };

    // ---- small date and time helpers --------------------------------------------------------
    const pad = n => String(n).padStart(2, '0');
    const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    function parseIso(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
    function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
    const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
    const dayDiff = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 86400000);
    const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
    const toHm = min => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
    function fmtMin(min, short) {
        const h = Math.floor(min / 60) % 24, m = min % 60;
        const ap = h >= 12 ? 'pm' : 'am';
        const hh = ((h + 11) % 12) + 1;
        if (short && m === 0) return `${hh}${ap}`;
        return `${hh}:${pad(m)}${short ? '' : ' '}${ap}`;
    }
    const fmtRange = (s, e) => `${fmtMin(s)} – ${fmtMin(e)}`;
    function fmtShortRange(s, e) {   // "5 – 6pm", "5:30 – 6:15pm", "11am – 12:30pm" (Google Calendar style)
        const ap = m => (Math.floor(m / 60) % 24 >= 12 ? 'pm' : 'am');
        const part = m => { const h = ((Math.floor(m / 60) % 24) + 11) % 12 + 1; return m % 60 ? `${h}:${pad(m % 60)}` : `${h}`; };
        return ap(s) === ap(e) ? `${part(s)} – ${part(e)}${ap(e)}` : `${part(s)}${ap(s)} – ${part(e)}${ap(e)}`;
    }
    const snap = min => Math.round(min / SNAP) * SNAP;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function hashColor(name) {
        let h = 0;
        for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        return EXTRA[h % EXTRA.length];
    }
    const subjectColor = sub => SUBJECT_COLORS[sub] || hashColor(sub || '');
    function el(tag, cls, text) {
        const x = document.createElement(tag);
        if (cls) x.className = cls;
        if (text !== undefined) x.textContent = text;
        return x;
    }
    function storeGet(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
    function storeSet(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }

    function init(h) {
        const root = document.getElementById('gcal');
        const section = document.getElementById('calendar');
        const S = {
            view: storeGet(VIEW_KEY, null) || (window.innerWidth < 768 ? 'day' : 'week'),
            cursor: new Date(),
            settings: null, today: isoDate(new Date()), hasSlots: false,
            tasks: [], events: [], exams: [], todayTasks: [],
            hidden: new Set(storeGet(HIDDEN_KEY, [])),
            scrollTop: null, loading: 0
        };
        const chapterCache = {};

        // =============================================================================
        // Server calls
        // =============================================================================
        async function call(path, options, fallback) {
            const res = await h.apiFetch(path, options);
            if (res.status === 401) { h.endSession('Your session expired. Please sign in again.'); throw new Error('session'); }
            if (!res.ok) throw new Error(await h.apiError(res, fallback));
            return res.json();
        }
        const jsonBody = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

        function notice(text, kind) {
            const box = document.getElementById('cal-notice');
            if (!box) return;
            if (!text) { box.classList.add('hidden'); return; }
            box.textContent = text;
            box.className = 'text-sm rounded-xl px-4 py-3 border ' + (kind === 'error'
                ? 'font-bold text-red-300 border-red-500/30 bg-red-500/10'
                : 'text-gray-300 border-border bg-surface');
        }

        // The server could not fit a full past paper: no free window is long enough. Say so instead of silently
        // leaving the paper out.
        function tooLongText(data) {
            const list = (data && data.papers_too_long) || [];
            if (!list.length) return '';
            const parts = list.map(p => `${p.subject} (needs ${p.minutes} min, your longest free time is ${p.longest_free} min)`);
            return `No free time is long enough for a full past paper in ${parts.join(', ')}. Add a longer free time on a weekend`
                + (data.exam_extra ? '.' : ', or tick "Extra time in exam month".');
        }
        window.studyflowTooLongText = tooLongText;

        async function generate(quiet) {
            try {
                const data = await call('/calendar/generate', { method: 'POST' }, 'Could not build your plan.');
                const long = tooLongText(data);
                if (!quiet) {
                    notice((data.created
                        ? `Plan ready: ${data.created} study sessions scheduled around your free times and events.`
                        : 'Nothing could be scheduled. Add more free time, or check your dates.') + (long ? ' ' + long : ''),
                        data.created ? 'ok' : 'error');
                } else if (long) {
                    notice(long, 'error');
                }
                return true;
            } catch (e) {
                if (!quiet && e.message !== 'session') notice(e.message, 'error');
                return false;
            }
        }

        function visibleRange() {
            const c = S.cursor;
            if (S.view === 'day') return [c, c];
            if (S.view === 'week') { const m = mondayOf(c); return [m, addDays(m, 6)]; }
            if (S.view === 'agenda') return [c, addDays(c, 29)];
            const first = mondayOf(new Date(c.getFullYear(), c.getMonth(), 1));
            return [first, addDays(first, 41)];
        }

        async function fetchRange(start, end) {
            const [t, e] = await Promise.all([
                call(`/calendar/tasks?start=${start}&end=${end}`, {}, 'Could not load your calendar.'),
                call(`/calendar/events?start=${start}&end=${end}`, {}, 'Could not load your events.').catch(err => {
                    if (err.message === 'session') throw err;
                    return { events: [] };
                })
            ]);
            return { ...t, events: e.events || [] };
        }

        async function loadExams() {
            try {
                const res = await h.apiFetch('/exams');
                if (!res.ok) return [];
                const data = await res.json();
                return (data.exams || []).filter(x => x.date);
            } catch (e) { return []; }
        }

        async function loadSettings() {
            try {
                S.settings = await call('/calendar/settings', {}, 'Could not load your free times.');
                renderSlotsEditor(S.settings.slots);
                setSelectValue(document.getElementById('cal-session'), S.settings.session_minutes);
                setSelectValue(document.getElementById('cal-break'), S.settings.break_minutes);
                const extra = document.getElementById('cal-exam-extra');
                if (extra) extra.checked = S.settings.exam_extra !== false;
                const exam = document.getElementById('cal-exam');
                if (exam) exam.value = S.settings.exam_date || '';
            } catch (e) {}
        }

        async function load(allowReplan = true) {
            const ticket = ++S.loading;
            try {
                if (!S.settings) await loadSettings();
                const [a, b] = visibleRange();
                const startIso = isoDate(a), endIso = isoDate(b);
                root.classList.add('gcal-loading');
                const examsP = loadExams();   // in parallel with the tasks, not after them
                let data = await fetchRange(startIso, endIso);
                if (allowReplan && data.needs_replan && data.has_slots) {
                    if (await generate(true)) data = await fetchRange(startIso, endIso);
                }
                const exams = await examsP;
                let todayTasks = data.tasks.filter(t => t.date === data.today);
                if (!(startIso <= data.today && data.today <= endIso)) {
                    todayTasks = (await call(`/calendar/tasks?start=${data.today}&end=${data.today}`, {}, 'Could not load today.')).tasks;
                }
                if (ticket !== S.loading) return;   // a newer load started while this one was waiting
                S.tasks = data.tasks; S.events = data.events; S.exams = exams;
                if (window.StudyBoost && window.StudyBoost.refreshStreak) window.StudyBoost.refreshStreak();  // a finished task can start the streak
                S.today = data.today; S.hasSlots = data.has_slots; S.todayTasks = todayTasks;
                render();
                if (!data.has_slots) {
                    document.getElementById('cal-setup').classList.remove('hidden');
                    notice('Start by choosing the times you are free to study, then press "Save and build my plan". You can add your own events (school, tuition, sport) by clicking the calendar.', 'ok');
                }
            } catch (e) {
                if (e.message !== 'session') notice(e.message, 'error');
            } finally {
                if (ticket === S.loading) root.classList.remove('gcal-loading');
            }
        }

        // =============================================================================
        // Turning tasks, events and exams into one list of calendar items
        // =============================================================================
        function items() {
            const out = [];
            for (const t of S.tasks) {
                if (S.hidden.has(t.subject)) continue;
                const s = toMin(t.start);
                out.push({
                    key: 't' + t.id, type: 'task', raw: t, date: t.date, s, e: Math.min(1440, s + t.minutes), allDay: false,
                    title: t.title, sub: t.subject, color: subjectColor(t.subject), status: t.status,
                    movable: t.status === 'planned' || t.status === 'missed'
                });
            }
            if (!S.hidden.has(MY_EVENTS)) {
                for (const ev of S.events) {
                    const s = ev.all_day ? 0 : toMin(ev.start), e = ev.all_day ? 1440 : toMin(ev.end);
                    out.push({
                        key: 'e' + ev.id + ev.date, type: 'event', raw: ev, date: ev.date, s, e, allDay: ev.all_day,
                        title: ev.title, sub: ev.repeat !== 'none' ? '↻ ' + REPEAT_LABEL[ev.repeat] : '', color: COLORS[ev.color] || COLORS.blue,
                        status: 'event', movable: true
                    });
                }
            }
            if (!S.hidden.has(EXAMS)) {
                const [a, b] = visibleRange();
                const lo = isoDate(a), hi = isoDate(b);
                const legacy = S.settings && S.settings.exam_date;
                const list = S.exams.length ? S.exams : (legacy ? [{ subject: 'First exam', date: legacy, start: null }] : []);
                for (const x of list) {
                    if (x.date < lo || x.date > hi) continue;
                    // an exam with a start time sits in the day grid at that time, so it is clear why no study is planned then
                    const xs = x.start ? toMin(x.start) : 0, xe = x.start ? Math.min(1440, xs + (x.minutes || 120)) : 1440;
                    out.push({
                        key: 'x' + x.subject + x.date, type: 'exam', raw: x, date: x.date, s: xs, e: xe, allDay: !x.start,
                        title: `📝 ${x.subject}${x.subject === 'First exam' ? '' : ' exam'}`,
                        sub: 'Board exam', color: '#f43f5e', status: 'exam', movable: false
                    });
                }
            }
            return out;
        }

        // =============================================================================
        // Rendering
        // =============================================================================
        function render() {
            const grid = root.querySelector('.gcal-body');
            const oldScroll = grid && grid.querySelector('.gcal-scroll');
            if (oldScroll && S.scrollTop !== null && oldScroll.clientHeight > 0) S.scrollTop = oldScroll.scrollTop;
            root.innerHTML = '';
            const shell = el('div', 'gcal-shell');
            S.afterRender = null;
            shell.append(renderSide(), renderMain());
            root.appendChild(shell);
            if (S.afterRender) S.afterRender();   // set the scroll position now, before any later re-render reads it
        }

        function renderSide() {
            const side = el('aside', 'gcal-side');
            const create = el('button', 'gcal-create');
            create.type = 'button';
            create.innerHTML = '<span class="gcal-plus">+</span> Create';
            create.onclick = () => openForm({ mode: 'create', date: isoDate(S.cursor), s: defaultStart(isoDate(S.cursor)), anchor: create });
            side.append(create, renderMini(), renderUpNext(), renderFilters(), renderLegend());
            return side;
        }

        function defaultStart(iso) {
            if (iso === S.today) {
                const now = new Date();
                return clamp(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 0, 1380);
            }
            return 17 * 60;
        }

        function renderMini() {
            const box = el('div', 'gcal-mini');
            const month = S.miniMonth || new Date(S.cursor.getFullYear(), S.cursor.getMonth(), 1);
            const head = el('div', 'gcal-mini-head');
            const title = el('span', '', month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
            const prev = el('button', 'gcal-icon-btn', '‹'); prev.type = 'button'; prev.title = 'Previous month';
            const next = el('button', 'gcal-icon-btn', '›'); next.type = 'button'; next.title = 'Next month';
            prev.onclick = () => { S.miniMonth = new Date(month.getFullYear(), month.getMonth() - 1, 1); render(); };
            next.onclick = () => { S.miniMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1); render(); };
            const nav = el('div', 'gcal-mini-nav'); nav.append(prev, next);
            head.append(title, nav);
            const grid = el('div', 'gcal-mini-grid');
            ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(d => grid.appendChild(el('span', 'gcal-mini-dow', d)));
            const [ra, rb] = visibleRange();
            const lo = isoDate(ra), hi = isoDate(rb);
            const first = mondayOf(month);
            for (let i = 0; i < 42; i++) {
                const d = addDays(first, i), iso = isoDate(d);
                const b = el('button', 'gcal-mini-day', String(d.getDate()));
                b.type = 'button';
                if (d.getMonth() !== month.getMonth()) b.classList.add('other');
                if (iso === S.today) b.classList.add('today');
                if (iso === isoDate(S.cursor)) b.classList.add('selected');
                else if (S.view !== 'month' && iso >= lo && iso <= hi) b.classList.add('in-range');
                b.onclick = () => { S.cursor = d; S.miniMonth = null; go(); };
                grid.appendChild(b);
            }
            box.append(head, grid);
            return box;
        }

        function renderUpNext() {
            const box = el('div', 'gcal-upnext');
            box.appendChild(el('div', 'gcal-side-title', 'Today'));
            const list = S.todayTasks.filter(t => !S.hidden.has(t.subject));
            if (!list.length) {
                box.appendChild(el('p', 'gcal-muted', S.hasSlots ? 'Nothing planned today. Enjoy the break.' : 'Add your free times to get a plan.'));
                return box;
            }
            for (const t of list) {
                const row = el('button', 'gcal-upnext-row');
                row.type = 'button';
                row.style.setProperty('--c', subjectColor(t.subject));
                const top = el('div', 'gcal-upnext-time', fmtRange(toMin(t.start), toMin(t.end)));
                const name = el('div', 'gcal-upnext-title', t.title);
                const st = statusInfo(t);
                row.append(top, name);
                if (st.text) row.appendChild(el('div', 'gcal-upnext-status ' + st.cls, st.text));
                row.onclick = () => openDetails(taskItem(t), row);
                box.appendChild(row);
            }
            return box;
        }

        function taskItem(t) {
            const s = toMin(t.start);
            return { key: 't' + t.id, type: 'task', raw: t, date: t.date, s, e: s + t.minutes, title: t.title, sub: t.subject,
                color: subjectColor(t.subject), status: t.status, movable: t.status === 'planned' || t.status === 'missed' };
        }

        function renderFilters() {
            const box = el('div', 'gcal-filters');
            box.appendChild(el('div', 'gcal-side-title', 'My calendars'));
            const subjects = Object.keys((h.state && h.state.auditData) || {});
            const seen = new Set(subjects);
            S.tasks.forEach(t => { if (!seen.has(t.subject)) { seen.add(t.subject); subjects.push(t.subject); } });
            const rows = subjects.map(s => [s, s, subjectColor(s)]);
            rows.push([MY_EVENTS, 'My events', COLORS.blue], [EXAMS, 'Exams', '#f43f5e']);
            for (const [key, label, color] of rows) {
                const lab = el('label', 'gcal-filter');
                const box2 = document.createElement('input');
                box2.type = 'checkbox';
                box2.checked = !S.hidden.has(key);
                box2.style.setProperty('--c', color);
                box2.onchange = () => {
                    if (box2.checked) S.hidden.delete(key); else S.hidden.add(key);
                    storeSet(HIDDEN_KEY, [...S.hidden]);
                    render();
                };
                lab.append(box2, el('span', '', label));
                box.appendChild(lab);
            }
            return box;
        }

        function renderLegend() {
            const box = el('div', 'gcal-legend');
            box.innerHTML = '<div class="gcal-side-title">Key</div>' +
                '<div><span class="gcal-key key-free"></span>Your free time (the planner fills it)</div>' +
                '<div>✅ verified: quiz passed (60%+)</div><div>🟡 done, not verified</div>' +
                '<div>🔴 missed: moves to your next free slot</div><div>📌 moved by you, kept on rebuild</div>' +
                '<div class="gcal-muted">Shortcuts: T today, D/W/M/A views, ← → move, C create</div>';
            return box;
        }

        function titleText() {
            const c = S.cursor;
            if (S.view === 'day') return c.toLocaleDateString(undefined, window.innerWidth < 640
                ? { weekday: 'short', day: 'numeric', month: 'short' }
                : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            if (S.view === 'month') return c.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
            const [a, b] = visibleRange();
            if (a.getMonth() === b.getMonth()) return a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
            const fa = a.toLocaleDateString(undefined, { month: 'short' }), fb = b.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
            return `${fa} – ${fb}`;
        }

        function renderMain() {
            const main = el('div', 'gcal-main');
            const bar = el('div', 'gcal-toolbar');
            const today = el('button', 'gcal-btn', 'Today'); today.type = 'button';
            today.onclick = () => { S.cursor = new Date(); go(); };
            const prev = el('button', 'gcal-icon-btn big', '‹'); prev.type = 'button'; prev.title = 'Previous';
            const next = el('button', 'gcal-icon-btn big', '›'); next.type = 'button'; next.title = 'Next';
            prev.onclick = () => step(-1); next.onclick = () => step(1);
            const title = el('h2', 'gcal-title', titleText());
            const views = el('div', 'gcal-views');
            [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['agenda', 'Schedule']].forEach(([v, label]) => {
                const b = el('button', 'gcal-view-btn' + (S.view === v ? ' active' : ''), label);
                b.type = 'button';
                b.onclick = () => setView(v);
                views.appendChild(b);
            });
            const create = el('button', 'gcal-btn gcal-create-mini', '+ Create'); create.type = 'button';
            create.onclick = () => openForm({ mode: 'create', date: isoDate(S.cursor), s: defaultStart(isoDate(S.cursor)), anchor: create });
            const left = el('div', 'gcal-toolbar-left'); left.append(create, today, prev, next, title);
            bar.append(left, views);
            const body = el('div', 'gcal-body view-' + S.view);
            const list = items();
            if (S.view === 'month') body.appendChild(renderMonth(list));
            else if (S.view === 'agenda') body.appendChild(renderAgenda(list));
            else body.appendChild(renderTimeGrid(list));
            main.append(bar, body);
            return main;
        }

        function step(dir) {
            const c = S.cursor;
            if (S.view === 'day') S.cursor = addDays(c, dir);
            else if (S.view === 'week') S.cursor = addDays(c, 7 * dir);
            else if (S.view === 'agenda') S.cursor = addDays(c, 30 * dir);
            else S.cursor = new Date(c.getFullYear(), c.getMonth() + dir, 1);
            S.miniMonth = null;
            go();
        }
        function setView(v) {
            S.view = v; storeSet(VIEW_KEY, v); S.scrollTop = null; S.miniMonth = null;
            go();
        }
        // Show the new view or date straight away with what is already loaded, then fill in from the
        // server. On a slow connection the buttons used to do nothing until both requests came back.
        function go() {
            render();
            load(false);
        }

        // ---- day and week: the time grid -------------------------------------------------
        function layoutColumns(dayItems) {
            dayItems.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));
            let group = [], groupEnd = -1;
            const flush = () => {
                const cols = [];
                for (const it of group) {
                    let i = cols.findIndex(end => end <= it.s);
                    if (i === -1) { i = cols.length; cols.push(0); }
                    cols[i] = it.e; it.col = i;
                }
                group.forEach(it => { it.ncol = cols.length; });
                group = []; groupEnd = -1;
            };
            for (const it of dayItems) {
                if (group.length && it.s >= groupEnd) flush();
                group.push(it);
                groupEnd = Math.max(groupEnd, Math.max(it.e, it.s + 20));   // tiny items still need room for text
            }
            if (group.length) flush();
        }

        function renderTimeGrid(list) {
            const [a] = visibleRange();
            const days = S.view === 'day' ? [a] : Array.from({ length: 7 }, (_, i) => addDays(a, i));
            const wrap = el('div', 'gcal-grid-wrap');
            wrap.style.setProperty('--days', days.length);

            // header with day names
            const head = el('div', 'gcal-grid-head');
            head.appendChild(el('div', 'gcal-gutter'));
            for (const d of days) {
                const iso = isoDate(d);
                const cell = el('button', 'gcal-dayhead' + (iso === S.today ? ' today' : '') + (iso < S.today ? ' past' : ''));
                cell.type = 'button';
                cell.title = 'Open this day';
                cell.append(el('span', 'gcal-dow', DAY_NAMES[(d.getDay() + 6) % 7].slice(0, 3).toUpperCase()), el('span', 'gcal-dnum', String(d.getDate())));
                cell.onclick = () => { S.cursor = d; setView('day'); };
                head.appendChild(cell);
            }
            // all-day row
            const allDay = el('div', 'gcal-allday');
            allDay.appendChild(el('div', 'gcal-gutter gcal-allday-label', 'all day'));
            for (const d of days) {
                const iso = isoDate(d);
                const cell = el('div', 'gcal-allday-cell');
                cell.dataset.date = iso;
                list.filter(it => it.allDay && it.date === iso).forEach(it => cell.appendChild(chip(it, true)));
                cell.addEventListener('click', e => {
                    if (e.target === cell) openForm({ mode: 'create', date: iso, s: 0, e: 1440, allDay: true, anchor: cell });
                });
                allDay.appendChild(cell);
            }

            const scroll = el('div', 'gcal-scroll');
            const inner = el('div', 'gcal-grid');
            const gutter = el('div', 'gcal-gutter gcal-hours');
            for (let hr = 1; hr < 24; hr++) {
                const lab = el('span', 'gcal-hour', fmtMin(hr * 60, true));
                lab.style.top = (hr * HOUR_PX) + 'px';
                gutter.appendChild(lab);
            }
            inner.appendChild(gutter);
            const nowDate = new Date();
            const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
            for (const d of days) {
                const iso = isoDate(d);
                const col = el('div', 'gcal-col' + (iso === S.today ? ' today' : ''));
                col.dataset.date = iso;
                col.style.height = (24 * HOUR_PX) + 'px';
                // free time windows the planner can use
                const wd = (d.getDay() + 6) % 7;
                ((S.settings && S.settings.slots) || []).filter(sl => sl.day === wd).forEach(sl => {
                    const f = el('div', 'gcal-free');
                    f.style.top = (toMin(sl.start) / 60 * HOUR_PX) + 'px';
                    f.style.height = ((toMin(sl.end) - toMin(sl.start)) / 60 * HOUR_PX) + 'px';
                    col.appendChild(f);
                });
                if (iso === S.today) {
                    const line = el('div', 'gcal-now');
                    line.style.top = (nowMin / 60 * HOUR_PX) + 'px';
                    col.appendChild(line);
                }
                const dayItems = list.filter(it => !it.allDay && it.date === iso);
                layoutColumns(dayItems);
                dayItems.forEach(it => col.appendChild(block(it)));
                attachCreate(col);
                inner.appendChild(col);
            }
            scroll.appendChild(inner);
            wrap.append(head, allDay, scroll);
            S.afterRender = () => {
                if (S.scrollTop !== null) { scroll.scrollTop = S.scrollTop; return; }
                // open at the student's study hours (their free times and sessions), not at midnight
                const visibleIsos = days.map(isoDate);
                const wds = days.map(d => (d.getDay() + 6) % 7);
                const starts = list.filter(it => it.type === 'task' && visibleIsos.includes(it.date)).map(it => it.s)
                    .concat(((S.settings && S.settings.slots) || []).filter(sl => wds.includes(sl.day)).map(sl => toMin(sl.start)));
                const first = starts.length ? Math.min(...starts) - 60 : 8 * 60;
                scroll.scrollTop = Math.max(0, first / 60 * HOUR_PX);
                if (scroll.clientHeight > 0) S.scrollTop = scroll.scrollTop;   // only remember it once the page is visible
            };
            return wrap;
        }

        function statusInfo(t) {
            if (t.status === 'done') return t.verified ? { text: '✅ verified', cls: 'ok' } : { text: '🟡 done', cls: 'warn' };
            if (t.status === 'missed') return { text: '🔴 missed', cls: 'bad' };
            if (t.status === 'skipped') return { text: '⏭ skipped', cls: 'muted' };
            return { text: '', cls: '' };
        }

        function block(it) {
            const b = el('div', `gcal-event type-${it.type} status-${it.status}`);
            b.style.top = (it.s / 60 * HOUR_PX) + 'px';
            b.style.height = Math.max(18, (it.e - it.s) / 60 * HOUR_PX - 2) + 'px';
            const w = 100 / it.ncol;
            b.style.left = `calc(${it.col * w}% + 1px)`;
            b.style.width = `calc(${it.col === it.ncol - 1 ? w : w * 1.6}% - 3px)`;   // Google-style overlap
            b.style.zIndex = 2 + it.col;
            b.style.setProperty('--c', it.color);
            b.tabIndex = 0;
            b.setAttribute('role', 'button');
            const short = it.e - it.s < 35;
            const title = el('div', 'gcal-ev-title', (it.raw.pinned && it.movable ? '📌 ' : '') + it.title);
            const time = el('div', 'gcal-ev-time', fmtShortRange(it.s, it.e));
            if (short) {
                b.classList.add('short');
                title.textContent = fmtMin(it.s, true) + ' · ' + title.textContent;
                b.append(title);
            } else {
                b.append(time, title);   // time first, so it is always visible
                if (it.type === 'task') {
                    const st = statusInfo(it.raw);
                    b.appendChild(el('div', 'gcal-ev-sub', st.text || it.sub));
                } else if (it.sub && it.e - it.s >= 75) b.appendChild(el('div', 'gcal-ev-sub', it.sub));
            }
            if (it.movable) {
                const grip = el('div', 'gcal-resize');
                grip.title = 'Drag to change the length';
                b.appendChild(grip);
                b.classList.add('movable');
            }
            b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetails(it, b); } });
            b.addEventListener('pointerdown', e => startItemDrag(e, it, b));
            return b;
        }

        function chip(it, allDay) {
            const c = el('div', `gcal-chip type-${it.type} status-${it.status}` + (allDay || it.allDay ? ' solid' : ''));
            c.style.setProperty('--c', it.color);
            c.tabIndex = 0;
            c.setAttribute('role', 'button');
            if (!(allDay || it.allDay)) c.appendChild(el('span', 'gcal-dot'));
            if (!it.allDay) c.appendChild(el('span', 'gcal-chip-time', fmtMin(it.s, true)));
            c.appendChild(el('span', 'gcal-chip-title', it.title));
            c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetails(it, c); } });
            c.addEventListener('pointerdown', e => startChipDrag(e, it, c));
            return c;
        }

        // ---- month view ------------------------------------------------------------------------
        function renderMonth(list) {
            const [a] = visibleRange();
            const wrap = el('div', 'gcal-month');
            const head = el('div', 'gcal-month-head');
            DAY_NAMES.forEach(n => head.appendChild(el('div', '', n.slice(0, 3).toUpperCase())));
            const grid = el('div', 'gcal-month-grid');
            const month = S.cursor.getMonth();
            for (let i = 0; i < 42; i++) {
                const d = addDays(a, i), iso = isoDate(d);
                const cell = el('div', 'gcal-mcell' + (d.getMonth() !== month ? ' other' : '') + (iso === S.today ? ' today' : ''));
                cell.dataset.date = iso;
                const num = el('button', 'gcal-mnum', d.getDate() === 1 ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(d.getDate()));
                num.type = 'button';
                num.title = 'Open this day';
                num.onclick = e => { e.stopPropagation(); S.cursor = d; setView('day'); };
                cell.appendChild(num);
                const dayItems = list.filter(it => it.date === iso).sort((x, y) => (y.allDay - x.allDay) || x.s - y.s);
                const max = 3;
                dayItems.slice(0, dayItems.length > max ? max - 1 : max).forEach(it => cell.appendChild(chip(it, false)));
                if (dayItems.length > max) {
                    const more = el('button', 'gcal-more', `${dayItems.length - (max - 1)} more`);
                    more.type = 'button';
                    more.onclick = e => { e.stopPropagation(); openDayList(iso, dayItems, more); };
                    cell.appendChild(more);
                }
                cell.addEventListener('click', e => {
                    if (e.target === cell) openForm({ mode: 'create', date: iso, s: defaultStart(iso), anchor: cell });
                });
                grid.appendChild(cell);
            }
            wrap.append(head, grid);
            return wrap;
        }

        // ---- schedule (agenda) view ------------------------------------------------------
        function renderAgenda(list) {
            const wrap = el('div', 'gcal-agenda');
            const byDate = {};
            list.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
            const dates = Object.keys(byDate).sort();
            if (!dates.length) {
                wrap.appendChild(el('p', 'gcal-muted gcal-empty', 'Nothing in the next 30 days. Click "Create" to add an event, or set your free times to get a plan.'));
                return wrap;
            }
            for (const iso of dates) {
                const d = parseIso(iso);
                const row = el('div', 'gcal-agenda-day' + (iso === S.today ? ' today' : ''));
                const left = el('button', 'gcal-agenda-date');
                left.type = 'button';
                left.append(el('span', 'gcal-dnum', String(d.getDate())),
                    el('span', 'gcal-dow', d.toLocaleDateString(undefined, { month: 'short', weekday: 'short' }).toUpperCase()));
                left.onclick = () => { S.cursor = d; setView('day'); };
                const listBox = el('div', 'gcal-agenda-list');
                byDate[iso].sort((x, y) => (y.allDay - x.allDay) || x.s - y.s).forEach(it => {
                    const r = el('button', `gcal-agenda-item status-${it.status}`);
                    r.type = 'button';
                    r.style.setProperty('--c', it.color);
                    const st = it.type === 'task' ? statusInfo(it.raw).text : '';
                    r.append(el('span', 'gcal-dot'), el('span', 'gcal-agenda-time', it.allDay ? 'All day' : fmtRange(it.s, it.e)),
                        el('span', 'gcal-agenda-title', it.title), el('span', 'gcal-agenda-sub', [it.sub, st].filter(Boolean).join(' · ')));
                    r.onclick = () => openDetails(it, r);
                    listBox.appendChild(r);
                });
                row.append(left, listBox);
                wrap.appendChild(row);
            }
            return wrap;
        }

        // =============================================================================
        // Mouse interactions: drag to create, drag to move, drag the bottom edge to resize
        // =============================================================================
        function minuteAt(col, clientY) {
            const r = col.getBoundingClientRect();
            return (clientY - r.top) / HOUR_PX * 60;
        }
        function colAt(clientX, clientY) {
            const cols = [...root.querySelectorAll('.gcal-col')];
            return cols.find(c => { const r = c.getBoundingClientRect(); return clientX >= r.left && clientX < r.right; })
                || (cols.length === 1 ? cols[0] : null);
        }
        function autoScroll(clientY) {
            const sc = root.querySelector('.gcal-scroll');
            if (!sc) return;
            const r = sc.getBoundingClientRect();
            if (clientY > r.bottom - 30) sc.scrollTop += 12;
            else if (clientY < r.top + 30) sc.scrollTop -= 12;
        }

        // On a touch screen the browser sends a "click" right after the finger lifts. Opening a popup at once
        // would let that click land on a button inside it, so wait a moment first.
        const afterTap = (touch, fn) => (touch ? setTimeout(fn, 120) : fn());

        function attachCreate(col) {
            col.addEventListener('pointerdown', e => {
                if (e.button !== 0 || e.target.closest('.gcal-event')) return;
                closePop();
                const touch = e.pointerType === 'touch';
                const startMin = clamp(Math.floor(minuteAt(col, e.clientY) / SNAP) * SNAP, 0, 1440 - SNAP);
                const x0 = e.clientX, y0 = e.clientY, t0 = Date.now();
                let sel = null, endMin = startMin + SNAP, moved = false;
                const draw = () => {
                    if (!sel) { sel = el('div', 'gcal-selection'); col.appendChild(sel); }
                    const s = Math.min(startMin, endMin), en = Math.max(startMin + SNAP, endMin);
                    sel.style.top = (s / 60 * HOUR_PX) + 'px';
                    sel.style.height = ((en - s) / 60 * HOUR_PX) + 'px';
                    sel.textContent = fmtRange(s, en);
                };
                const move = ev => {
                    if (touch) { if (Math.abs(ev.clientY - y0) > 8 || Math.abs(ev.clientX - x0) > 8) moved = true; return; }
                    if (!moved && Math.abs(ev.clientY - y0) < 4) return;
                    moved = true;
                    autoScroll(ev.clientY);
                    const m = clamp(Math.ceil(minuteAt(col, ev.clientY) / SNAP) * SNAP, 0, 1440);
                    endMin = m <= startMin ? m - SNAP : m;
                    endMin = clamp(endMin, 0, 1440);
                    draw();
                };
                const up = () => {
                    document.removeEventListener('pointermove', move);
                    document.removeEventListener('pointerup', up);
                    document.removeEventListener('pointercancel', cancel);
                    if (touch && (moved || Date.now() - t0 > 600)) return;   // the student was scrolling
                    let s, en;
                    if (moved && !touch) { s = Math.min(startMin, endMin); en = Math.max(startMin + SNAP, endMin); }
                    else { s = Math.floor(startMin / 30) * 30; en = Math.min(1440, s + 60); }
                    endMin = en; draw();
                    sel.style.top = (s / 60 * HOUR_PX) + 'px';
                    sel.style.height = ((en - s) / 60 * HOUR_PX) + 'px';
                    sel.textContent = fmtRange(s, en);
                    afterTap(touch, () => openForm({ mode: 'create', date: col.dataset.date, s, e: en, anchor: sel, onClose: () => sel && sel.remove() }));
                };
                const cancel = () => { moved = true; if (sel) sel.remove(); up(); };
                document.addEventListener('pointermove', move);
                document.addEventListener('pointerup', up);
                document.addEventListener('pointercancel', cancel);
            });
        }

        function startItemDrag(e, it, b) {
            if (e.button !== 0) return;
            e.stopPropagation();
            const resizing = e.target.classList.contains('gcal-resize');
            const mouse = e.pointerType !== 'touch';
            const x0 = e.clientX, y0 = e.clientY;
            const col0 = b.parentElement;
            const grab = minuteAt(col0, e.clientY) - it.s;
            const dur = it.e - it.s;
            let dragging = false, target = { date: it.date, s: it.s, e: it.e };
            const label = b.querySelector('.gcal-ev-time') || b.querySelector('.gcal-ev-title');
            const move = ev => {
                if (!it.movable || !mouse) return;
                if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
                if (!dragging) { dragging = true; b.classList.add('dragging'); closePop(); }
                autoScroll(ev.clientY);
                if (resizing) {
                    const en = clamp(snap(minuteAt(col0, ev.clientY)), it.s + SNAP, Math.min(1440, it.s + 240));
                    target = { date: it.date, s: it.s, e: en };
                    b.style.height = ((en - it.s) / 60 * HOUR_PX - 2) + 'px';
                } else {
                    const col = colAt(ev.clientX, ev.clientY) || b.parentElement;
                    const s = clamp(snap(minuteAt(col, ev.clientY) - grab), 0, 1440 - dur);
                    target = { date: col.dataset.date, s, e: s + dur };
                    if (b.parentElement !== col) col.appendChild(b);
                    b.style.top = (s / 60 * HOUR_PX) + 'px';
                    b.style.left = '1px'; b.style.width = 'calc(100% - 4px)'; b.style.zIndex = 50;
                }
                if (label) label.textContent = fmtShortRange(target.s, target.e);
            };
            const up = () => {
                document.removeEventListener('pointermove', move);
                document.removeEventListener('pointerup', up);
                document.removeEventListener('pointercancel', cancel);
                if (!dragging) {
                    if (Math.hypot(lastX - x0, lastY - y0) < 10) afterTap(!mouse, () => openDetails(it, b));
                    return;
                }
                b.classList.remove('dragging');
                if (target.date === it.date && target.s === it.s && target.e === it.e) { render(); return; }
                commitMove(it, target);
            };
            let lastX = x0, lastY = y0;
            const track = ev => { lastX = ev.clientX; lastY = ev.clientY; };
            const cancel = () => { document.removeEventListener('pointermove', track); dragging = false; lastX = 1e9; up(); };
            document.addEventListener('pointermove', track);
            document.addEventListener('pointermove', move);
            document.addEventListener('pointerup', () => document.removeEventListener('pointermove', track), { once: true });
            document.addEventListener('pointerup', up);
            document.addEventListener('pointercancel', cancel);
            if (mouse && it.movable) e.preventDefault();
        }

        function startChipDrag(e, it, c) {
            if (e.button !== 0) return;
            e.stopPropagation();
            const mouse = e.pointerType !== 'touch';
            const x0 = e.clientX, y0 = e.clientY;
            let dragging = false, ghost = null, overCell = null, lastX = x0, lastY = y0;
            const canDrag = mouse && it.movable;
            const cellAt = (x, y) => {
                const under = document.elementFromPoint(x, y);
                return under && under.closest('.gcal-mcell, .gcal-allday-cell');
            };
            const move = ev => {
                lastX = ev.clientX; lastY = ev.clientY;
                if (!canDrag) return;
                if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
                if (!dragging) {
                    dragging = true; closePop();
                    ghost = c.cloneNode(true); ghost.classList.add('gcal-ghost');
                    document.body.appendChild(ghost);
                    c.classList.add('dragging');
                }
                ghost.style.left = (ev.clientX + 6) + 'px'; ghost.style.top = (ev.clientY + 6) + 'px';
                ghost.style.display = 'none';
                const cell = cellAt(ev.clientX, ev.clientY);
                ghost.style.display = '';
                if (overCell && overCell !== cell) overCell.classList.remove('drop-target');
                overCell = cell; if (cell) cell.classList.add('drop-target');
            };
            const up = () => {
                document.removeEventListener('pointermove', move);
                document.removeEventListener('pointerup', up);
                document.removeEventListener('pointercancel', cancel);
                if (ghost) ghost.remove();
                if (overCell) overCell.classList.remove('drop-target');
                c.classList.remove('dragging');
                if (!dragging) {
                    if (Math.hypot(lastX - x0, lastY - y0) < 10) afterTap(!mouse, () => openDetails(it, c));
                    return;
                }
                if (overCell && overCell.dataset.date && overCell.dataset.date !== it.date) {
                    commitMove(it, { date: overCell.dataset.date, s: it.s, e: it.e });
                }
            };
            const cancel = () => { dragging = false; lastX = 1e9; up(); };
            document.addEventListener('pointermove', move);
            document.addEventListener('pointerup', up);
            document.addEventListener('pointercancel', cancel);
            if (canDrag) e.preventDefault();
        }

        // =============================================================================
        // Saving changes
        // =============================================================================
        function eventPayload(ev, changes) {
            return {
                title: ev.title, date: ev.series_date, start: ev.start, end: ev.end, all_day: ev.all_day, color: ev.color,
                notes: ev.notes || '', repeat: ev.repeat, repeat_until: ev.repeat_until, ...changes
            };
        }

        async function afterEventSave(res) {
            if (res && res.clashes && S.hasSlots) {
                if (await generate(true)) h.showToast(`Saved. ${res.clashes} study session${res.clashes > 1 ? 's were' : ' was'} moved out of the way.`);
            }
        }

        async function commitMove(it, target) {
            try {
                if (it.type === 'task') {
                    // optimistic: show the new place at once, then confirm with the server
                    it.raw.date = target.date; it.raw.start = toHm(target.s); it.raw.minutes = target.e - target.s;
                    it.raw.end = toHm(target.e); it.raw.pinned = true;
                    render();
                    await call(`/calendar/tasks/${encodeURIComponent(it.raw.id)}/move`,
                        jsonBody('POST', { task_date: target.date, start: toHm(target.s), minutes: target.e - target.s }), 'Could not move the session.');
                    h.showToast('Moved. It stays here when the plan is rebuilt.');
                } else if (it.type === 'event') {
                    const ev = it.raw;
                    const shift = dayDiff(ev.date, target.date);
                    const changes = { date: isoDate(addDays(parseIso(ev.series_date), shift)) };
                    if (!ev.all_day) { changes.start = toHm(target.s); changes.end = target.e >= 1440 ? '24:00' : toHm(target.e); }
                    if (changes.date === ev.series_date && changes.start === ev.start && changes.end === ev.end) return;
                    const res = await call(`/calendar/events/${encodeURIComponent(ev.id)}`, jsonBody('PUT', eventPayload(ev, changes)), 'Could not move the event.');
                    h.showToast(ev.repeat !== 'none' ? 'Moved (every repeat of this event).' : 'Event moved.');
                    await afterEventSave(res);
                }
            } catch (e) {
                if (e.message !== 'session') h.showToast(e.message);
            }
            load(false);
        }

        // =============================================================================
        // Popovers: details, create and edit
        // =============================================================================
        let pop = null, popClose = null;
        function closePop() {
            if (pop) { pop.remove(); pop = null; }
            if (popClose) { const f = popClose; popClose = null; f(); }
        }
        function openPop(content, anchor, onClose) {
            closePop();
            pop = el('div', 'gcal-pop');
            pop.setAttribute('role', 'dialog');
            pop.appendChild(content);
            document.body.appendChild(pop);
            popClose = onClose || null;
            const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
            const vw = window.innerWidth;
            if (vw < 640 || !r) {
                pop.classList.add('sheet');
            } else {
                const place = () => {   // runs again when the form grows (e.g. "Repeat until" appears)
                    if (!pop) return;
                    const pw = pop.offsetWidth, ph = pop.offsetHeight, vh = window.innerHeight;
                    let left = r.right + 10;
                    if (left + pw > vw - 10) left = r.left - pw - 10;
                    if (left < 10) left = clamp(r.left, 10, vw - pw - 10);
                    pop.style.left = left + 'px';
                    pop.style.top = clamp(r.top, 10, Math.max(10, vh - ph - 10)) + 'px';
                };
                place();
                if (window.ResizeObserver) new ResizeObserver(place).observe(pop);
            }
            const focusable = pop.querySelector('input, select, textarea');
            if (focusable && vw >= 640) focusable.focus();
        }
        document.addEventListener('pointerdown', e => {
            if (pop && !pop.contains(e.target) && !e.target.closest('.gcal-event, .gcal-chip, .gcal-agenda-item, .gcal-upnext-row, .gcal-more, .gcal-create')) closePop();
        }, true);

        function popHeader(color, onEdit, onDelete) {
            const bar = el('div', 'gcal-pop-bar');
            if (onEdit) { const b = el('button', 'gcal-icon-btn', '✎'); b.type = 'button'; b.title = 'Edit'; b.onclick = onEdit; bar.appendChild(b); }
            if (onDelete) { const b = el('button', 'gcal-icon-btn', '🗑'); b.type = 'button'; b.title = 'Delete'; b.onclick = onDelete; bar.appendChild(b); }
            const x = el('button', 'gcal-icon-btn', '✕'); x.type = 'button'; x.title = 'Close'; x.onclick = closePop;
            bar.appendChild(x);
            return bar;
        }
        function whenText(it) {
            const d = parseIso(it.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
            return it.allDay ? d : `${d} · ${fmtRange(it.s, it.e)}`;
        }
        function actionBtn(label, primary, fn) {
            const b = el('button', 'gcal-action' + (primary ? ' primary' : ''), label);
            b.type = 'button';
            b.onclick = fn;
            return b;
        }

        function openDetails(it, anchor) {
            const box = el('div', 'gcal-details');
            const open = it.type === 'task' && (it.status === 'planned' || it.status === 'missed');
            let onEdit = null, onDelete = null;
            if (it.type === 'event') {
                onEdit = () => openForm({ mode: 'edit-event', item: it, anchor });
                onDelete = () => deleteEvent(it.raw);
            } else if (open) {
                onEdit = () => openForm({ mode: 'edit-task', item: it, anchor });
            }
            box.appendChild(popHeader(it.color, onEdit, onDelete));
            const head = el('div', 'gcal-details-head');
            const sw = el('span', 'gcal-swatch'); sw.style.setProperty('--c', it.color);
            const txt = el('div');
            txt.append(el('div', 'gcal-details-title', it.title), el('div', 'gcal-details-when', whenText(it)));
            head.append(sw, txt);
            box.appendChild(head);
            const lines = el('div', 'gcal-details-lines');
            if (it.type === 'task') {
                const t = it.raw;
                lines.appendChild(el('div', '', `${t.subject} · ${KIND_LABEL[t.kind] || t.kind} · ${t.minutes} min`));
                const st = statusInfo(t);
                if (st.text) lines.appendChild(el('div', 'st-' + st.cls, st.text + (t.status === 'missed' ? ' (it moves to your next free slot)' : '')
                    + (t.quiz_total ? ` · quiz ${t.quiz_score}/${t.quiz_total}` : '')));
                if (t.pinned && open) lines.appendChild(el('div', 'gcal-muted', '📌 Placed by you, so it stays put when the plan is rebuilt.'));
                if (open && it.movable) lines.appendChild(el('div', 'gcal-muted gcal-hint-mouse', 'Tip: drag it to move, or drag its bottom edge to change the length.'));
            } else if (it.type === 'event') {
                const ev = it.raw;
                if (ev.repeat !== 'none') lines.appendChild(el('div', '', '↻ ' + REPEAT_LABEL[ev.repeat] + (ev.repeat_until ? ` until ${parseIso(ev.repeat_until).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '')));
                if (ev.notes) lines.appendChild(el('div', 'gcal-notes', ev.notes));
                lines.appendChild(el('div', 'gcal-muted', ev.all_day ? 'No study sessions are planned on this day.' : 'Study sessions are never planned on top of this event.'));
            } else if (it.type === 'exam') {
                const x = it.raw;
                lines.appendChild(el('div', '', x.days_left !== undefined && x.days_left !== null ? `${x.days_left} day${x.days_left === 1 ? '' : 's'} to go` : 'Board exam'));
                if (x.phase_text) lines.appendChild(el('div', 'gcal-muted', x.phase_text));
                if (x.subject !== 'First exam') lines.appendChild(el('div', 'gcal-muted', 'From your exam timetable. Study sessions are never planned around exam time, and the plan builds up to this date.'));
            }
            box.appendChild(lines);
            if (open) {
                const acts = el('div', 'gcal-actions');
                if (it.raw.kind === 'fullpaper') {
                    // a whole timed paper: open it in the exam room; entering the marks there ticks it off here
                    acts.append(
                        actionBtn('Solve this paper now', true, () => {
                            closePop();
                            if (window.StudyExams && window.StudyExams.sitPaper) window.StudyExams.sitPaper(it.raw.chapter);
                            else h.showToast('Open Exam Countdown to sit this paper.');
                        }),
                        actionBtn('Skip', false, () => { closePop(); skipTask(it.raw); })
                    );
                    box.appendChild(el('div', 'gcal-muted', 'Sit it like the real exam, mark it with the answer key, and enter your total. It is ticked off here when you do.'));
                } else acts.append(
                    actionBtn('Done, then quick quiz', true, () => { closePop(); startTaskQuiz(it.raw); }),
                    actionBtn('Done, no quiz', false, () => { closePop(); completeWithoutQuiz(it.raw); }),
                    actionBtn('Skip', false, () => { closePop(); skipTask(it.raw); })
                );
                box.appendChild(acts);
            }
            openPop(box, anchor);
        }

        function openDayList(iso, dayItems, anchor) {
            const box = el('div', 'gcal-details');
            box.appendChild(popHeader(null));
            const d = parseIso(iso);
            box.appendChild(el('div', 'gcal-details-title center', d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })));
            const list = el('div', 'gcal-daylist');
            dayItems.forEach(it => list.appendChild(chip(it, false)));
            box.appendChild(list);
            openPop(box, anchor);
        }

        function timeOptions(select, value, from, to) {
            for (let m = from; m <= to; m += SNAP) {
                const o = new Option(fmtMin(m % 1440 === 0 && m > 0 ? 1440 : m), toHm(Math.min(m, 1440)).replace('24:00', '24:00'));
                if (m === 1440) { o.value = '24:00'; o.text = '12:00 am (midnight)'; }
                select.add(o);
            }
            select.value = value;
        }

        function field(label, input) {
            const f = el('label', 'gcal-field');
            f.append(el('span', '', label), input);
            return f;
        }

        function openForm(opts) {
            const editingEvent = opts.mode === 'edit-event' ? opts.item.raw : null;
            const editingTask = opts.mode === 'edit-task' ? opts.item.raw : null;
            const date0 = editingEvent ? opts.item.date : editingTask ? editingTask.date : opts.date;
            let s0 = opts.item ? opts.item.s : opts.s;
            let e0 = opts.item ? opts.item.e : (opts.e || Math.min(1440, s0 + 60));
            if (s0 >= 1440) s0 = 1380;
            let tab = editingTask ? 'study' : 'event';

            const box = el('form', 'gcal-form');
            box.noValidate = true;
            box.appendChild(popHeader(null));
            const title = el('input', 'gcal-title-input');
            title.placeholder = 'Add title, e.g. Tuition, School, Football';
            title.maxLength = 120;
            title.value = editingEvent ? editingEvent.title : '';

            const tabs = el('div', 'gcal-tabs');
            const tabEv = el('button', 'gcal-tab', 'Event'); tabEv.type = 'button';
            const tabSt = el('button', 'gcal-tab', 'Study session'); tabSt.type = 'button';
            tabs.append(tabEv, tabSt);

            const date = el('input', 'gcal-input'); date.type = 'date'; date.value = date0;
            const start = el('select', 'gcal-input'); timeOptions(start, toHm(snap(s0)), 0, 1440 - SNAP);
            const end = el('select', 'gcal-input'); timeOptions(end, e0 >= 1440 ? '24:00' : toHm(snap(e0)), SNAP, 1440);
            const allDay = el('input'); allDay.type = 'checkbox'; allDay.checked = !!(editingEvent ? editingEvent.all_day : opts.allDay);
            const allDayLab = el('label', 'gcal-check'); allDayLab.append(allDay, el('span', '', 'All day'));
            const repeat = el('select', 'gcal-input');
            Object.entries(REPEAT_LABEL).forEach(([v, l]) => repeat.add(new Option(l, v)));
            repeat.value = editingEvent ? editingEvent.repeat : 'none';
            const until = el('input', 'gcal-input'); until.type = 'date'; until.value = editingEvent && editingEvent.repeat_until || '';
            const untilField = field('Repeat until (optional)', until);
            const notes = el('textarea', 'gcal-input'); notes.rows = 2; notes.maxLength = 2000; notes.placeholder = 'Notes (optional)';
            notes.value = editingEvent ? editingEvent.notes : '';
            const colors = el('div', 'gcal-colors');
            let color = editingEvent ? editingEvent.color : 'blue';
            Object.entries(COLORS).forEach(([name, hex]) => {
                const c = el('button', 'gcal-color' + (name === color ? ' active' : ''));
                c.type = 'button'; c.title = name; c.style.setProperty('--c', hex);
                c.onclick = () => { color = name; colors.querySelectorAll('.gcal-color').forEach(x => x.classList.toggle('active', x === c)); };
                colors.appendChild(c);
            });

            // study session fields
            const subjects = Object.keys((h.state && h.state.auditData) || {});
            const subject = el('select', 'gcal-input');
            subjects.forEach(sub => subject.add(new Option(sub, sub)));
            const chapter = el('select', 'gcal-input');
            const kind = el('select', 'gcal-input');
            [['study', 'Study a new chapter'], ['revise', 'Revise'], ['revisit', 'Revisit a weak chapter']].forEach(([v, l]) => kind.add(new Option(l, v)));
            const length = el('select', 'gcal-input');
            [15, 30, 45, 60, 75, 90, 120, 150, 180, 240].forEach(m => length.add(new Option(`${m} minutes`, String(m))));
            const sessionLen = editingTask ? editingTask.minutes : (S.settings && S.settings.session_minutes) || 45;
            if (![...length.options].some(o => Number(o.value) === sessionLen)) length.add(new Option(`${sessionLen} minutes`, String(sessionLen)));
            length.value = String(sessionLen);
            async function fillChapters(sub, keep) {
                chapter.innerHTML = '';
                if (!sub) return;
                if (!chapterCache[sub]) {
                    try { chapterCache[sub] = (await call(`/subjects/${encodeURIComponent(sub)}/chapters`, {}, 'Could not load chapters.')).chapters || []; }
                    catch (e) { chapterCache[sub] = []; }
                }
                const done = new Set(((h.state.auditData || {})[sub] || {}).chapters || []);
                chapterCache[sub].forEach(ch => chapter.add(new Option((done.has(ch) ? '✓ ' : '') + ch, ch)));
                if (keep) chapter.value = keep;
                else { const firstTodo = chapterCache[sub].find(ch => !done.has(ch)); if (firstTodo) chapter.value = firstTodo; }
            }
            subject.onchange = () => fillChapters(subject.value);
            if (editingTask) {
                subject.value = editingTask.subject; subject.disabled = true;
                kind.value = editingTask.kind; kind.disabled = true;
                fillChapters(editingTask.subject, editingTask.chapter).then(() => { chapter.disabled = true; });
            } else if (subjects.length) {
                fillChapters(subjects[0]);
            }

            const err = el('p', 'gcal-error');
            const save = el('button', 'gcal-action primary', 'Save'); save.type = 'submit';
            const footer = el('div', 'gcal-form-footer'); footer.append(err, save);

            const timeRow = el('div', 'gcal-row');
            const evBox = el('div', 'gcal-form-body');
            const stBox = el('div', 'gcal-form-body');
            const evTimes = el('div', 'gcal-row');
            evTimes.append(field('Starts', start), field('Ends', end));

            function layout() {
                tabEv.classList.toggle('active', tab === 'event');
                tabSt.classList.toggle('active', tab === 'study');
                tabs.style.display = (editingEvent || editingTask) ? 'none' : '';
                title.style.display = tab === 'event' ? '' : 'none';
                evBox.style.display = tab === 'event' ? '' : 'none';
                stBox.style.display = tab === 'study' ? '' : 'none';
                evTimes.style.display = allDay.checked ? 'none' : '';
                untilField.style.display = repeat.value === 'none' ? 'none' : '';
                save.textContent = editingEvent || editingTask ? 'Save changes' : 'Save';
            }
            tabEv.onclick = () => { tab = 'event'; layout(); title.focus(); };
            tabSt.onclick = () => { tab = 'study'; layout(); };
            allDay.onchange = layout;
            repeat.onchange = layout;
            start.onchange = () => {   // keep the length when the start moves, like Google Calendar
                const len = Math.max(SNAP, toMin(end.value === '24:00' ? '24:00' : end.value) - s0);
                s0 = toMin(start.value);
                const ne = Math.min(1440, s0 + len);
                end.value = ne >= 1440 ? '24:00' : toHm(ne);
            };

            timeRow.append(field('Date', date));
            evBox.append(allDayLab, evTimes, field('Repeat', repeat), untilField, colors, notes);
            const stStart = el('select', 'gcal-input'); timeOptions(stStart, toHm(snap(s0)), 0, 1440 - SNAP);
            if (subjects.length) {
                stBox.append(field('Subject', subject), field('Chapter', chapter), field('Type', kind));
                const r = el('div', 'gcal-row'); r.append(field('Starts', stStart), field('Length', length));
                stBox.appendChild(r);
                stBox.appendChild(el('p', 'gcal-muted', 'Sessions you add yourself stay put when the plan is rebuilt.'));
            } else {
                stBox.appendChild(el('p', 'gcal-muted', 'Mark your finished chapters first, then you can add study sessions here.'));
            }

            box.append(title, tabs, timeRow, evBox, stBox, footer);
            layout();

            box.addEventListener('submit', async ev => {
                ev.preventDefault();
                err.textContent = '';
                save.disabled = true;
                try {
                    if (!date.value) throw new Error('Pick a date.');
                    if (tab === 'event') {
                        if (!title.value.trim()) { title.focus(); throw new Error('Give the event a title.'); }
                        const body = {
                            title: title.value.trim(), date: date.value, all_day: allDay.checked,
                            start: allDay.checked ? null : start.value, end: allDay.checked ? null : end.value,
                            color, notes: notes.value, repeat: repeat.value, repeat_until: repeat.value === 'none' ? null : (until.value || null)
                        };
                        let res;
                        if (editingEvent) {
                            // the date field shows this occurrence; shift the whole series by the same number of days
                            body.date = isoDate(addDays(parseIso(editingEvent.series_date), dayDiff(opts.item.date, date.value)));
                            res = await call(`/calendar/events/${encodeURIComponent(editingEvent.id)}`, jsonBody('PUT', body), 'Could not save the event.');
                        } else {
                            res = await call('/calendar/events', jsonBody('POST', body), 'Could not save the event.');
                        }
                        closePop();
                        h.showToast(editingEvent ? 'Event updated.' : 'Event added.');
                        await afterEventSave(res);
                    } else if (editingTask) {
                        await call(`/calendar/tasks/${encodeURIComponent(editingTask.id)}/move`,
                            jsonBody('POST', { task_date: date.value, start: stStart.value, minutes: Number(length.value) }), 'Could not move the session.');
                        closePop();
                        h.showToast('Session updated. It stays here when the plan is rebuilt.');
                    } else {
                        if (!subjects.length) throw new Error('Mark your finished chapters first.');
                        await call('/calendar/tasks', jsonBody('POST', {
                            subject: subject.value, chapter: chapter.value, kind: kind.value,
                            task_date: date.value, start: stStart.value, minutes: Number(length.value)
                        }), 'Could not add the session.');
                        closePop();
                        h.showToast('Study session added.');
                    }
                    S.cursor = parseIso(date.value);
                    load(false);
                } catch (e) {
                    if (e.message !== 'session') err.textContent = e.message;
                } finally {
                    save.disabled = false;
                }
            });
            if (editingTask) tab = 'study';
            layout();
            openPop(box, opts.anchor, opts.onClose);
            if (tab === 'event' && window.innerWidth >= 640) title.focus();
        }

        async function deleteEvent(ev) {
            const msg = ev.repeat !== 'none' ? `Delete "${ev.title}" and all its repeats?` : `Delete "${ev.title}"?`;
            if (!await window.sfConfirm(msg, { okText: 'Delete', danger: true })) return;
            try {
                await call(`/calendar/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' }, 'Could not delete the event.');
                closePop();
                h.showToast('Event deleted.');
                load(false);
            } catch (e) {
                if (e.message !== 'session') h.showToast(e.message);
            }
        }

        // ---- task actions (same as before the redesign) ----------------------------------
        function startTaskQuiz(t) {
            h.state.activeSubjectForQuiz = t.subject;
            h.startIntelligentQuiz(t.chapter, TASK_QUIZ_SIZE, ['mcq'], { taskId: t.id, subject: t.subject });
        }
        async function completeWithoutQuiz(t) {
            if (!await window.sfConfirm('Mark this task done without the check quiz? It will show as "not verified" in your report.', { okText: 'Mark done' })) return;
            try {
                const done = await call(`/calendar/tasks/${encodeURIComponent(t.id)}/complete`, jsonBody('POST', { quiz_skipped: true }), 'Could not update the task.');
                if (done && done.replan) await call('/calendar/generate', { method: 'POST' }, 'Could not build your plan.');
                h.showToast('Task marked done (not verified).');
            } catch (e) { if (e.message !== 'session') notice(e.message, 'error'); }
            load(false);
        }
        async function skipTask(t) {
            try {
                await call(`/calendar/tasks/${encodeURIComponent(t.id)}/skip`, { method: 'POST' }, 'Could not skip the task.');
                h.showToast('Skipped. Press "Rebuild plan" to fit it in later.');
            } catch (e) { if (e.message !== 'session') notice(e.message, 'error'); }
            load(false);
        }

        // =============================================================================
        // Free times editor (the "My free times" panel)
        // =============================================================================
        // Simple mode: one time for school days and one for the weekend. "Different times each day" opens the
        // per-day list. Saved settings are still a list of {day, start, end} windows.
        const TIME_CLS = 'bg-surfaceHighlight border border-border rounded-lg px-2.5 py-1.5 text-white text-sm outline-none focus:border-accent';
        function timeInput(cls, value) {
            const i = document.createElement('input');
            i.type = 'time'; i.className = `${cls} ${TIME_CLS}`; i.value = value || '';
            return i;
        }
        function addSlotRow(list, start, end) {
            const row = el('div', 'flex items-center gap-2');
            const del = el('button', 'slot-del text-red-400 text-sm font-bold px-1', '✕');
            del.type = 'button'; del.title = 'Remove';
            del.onclick = () => row.remove();
            row.append(timeInput('slot-start', start), el('span', 'text-gray-500 text-xs', 'to'), timeInput('slot-end', end), del);
            list.appendChild(row);
        }
        function simpleShape(slots) {
            const by = d => slots.filter(x => x.day === d);
            const same = days => {
                const first = by(days[0]);
                if (first.length > 1) return null;
                for (const d of days) {
                    const w = by(d);
                    if (w.length !== first.length || (w[0] && (w[0].start !== first[0].start || w[0].end !== first[0].end))) return null;
                }
                return { on: first.length === 1, start: first[0] ? first[0].start : null, end: first[0] ? first[0].end : null };
            };
            const wk = same([0, 1, 2, 3, 4]), we = same([5, 6]);
            return wk && we ? { wk, we } : null;
        }
        function simpleRow(key, label, info, defStart, defEnd) {
            const row = el('div', 'slot-simple flex flex-wrap items-center gap-3');
            row.dataset.group = key;
            const lab = el('label', 'flex items-center gap-2 w-48 text-sm font-semibold text-gray-200 cursor-pointer');
            const on = document.createElement('input');
            on.type = 'checkbox'; on.className = 'simple-on'; on.checked = info ? info.on : true;
            on.style.accentColor = 'var(--accent, #4f7cff)';
            lab.append(on, el('span', '', label));
            const a = timeInput('simple-start', (info && info.start) || defStart);
            const b = timeInput('simple-end', (info && info.end) || defEnd);
            const sync = () => { a.disabled = b.disabled = !on.checked; row.style.opacity = on.checked ? '' : '0.55'; };
            on.onchange = sync;
            row.append(lab, a, el('span', 'text-gray-500 text-xs', 'to'), b);
            sync();
            return row;
        }
        function renderSlotsEditor(slots) {
            const box = document.getElementById('slots-editor');
            if (!box) return;
            box.innerHTML = '';
            const shape = slots.length ? simpleShape(slots) : { wk: null, we: null };
            const simple = el('div', 'slots-simple space-y-2');
            simple.append(
                simpleRow('wk', 'School days (Mon to Fri)', shape && shape.wk, '17:00', '19:00'),
                simpleRow('we', 'Weekend (Sat, Sun)', shape && shape.we, '10:00', '12:00'));
            const custom = el('div', 'slots-custom grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1');
            DAY_NAMES.forEach((name, day) => {
                const row = el('div', 'flex items-start gap-2 py-1');
                const label = el('div', 'w-12 pt-1.5 text-sm font-bold text-gray-300', name.slice(0, 3));
                const list = el('div', 'flex-1 space-y-1');
                list.dataset.list = day;
                const add = el('button', 'text-xs font-bold text-accent hover:underline pt-2 whitespace-nowrap', '+ add');
                add.type = 'button';
                add.onclick = () => addSlotRow(list, '17:00', '19:00');
                row.append(label, list, add);
                custom.appendChild(row);
                const mine = slots.filter(x => x.day === day);
                if (mine.length) mine.forEach(x => addSlotRow(list, x.start, x.end));
                else if (!slots.length) addSlotRow(list, day < 5 ? '17:00' : '10:00', day < 5 ? '19:00' : '12:00');
            });
            const toggle = el('button', 'text-xs font-bold text-accent hover:underline');
            toggle.type = 'button';
            const setMode = isCustom => {
                box.dataset.mode = isCustom ? 'custom' : 'simple';
                simple.style.display = isCustom ? 'none' : '';
                custom.style.display = isCustom ? '' : 'none';
                toggle.textContent = isCustom ? 'Use the same time every school day' : 'Different times on some days?';
            };
            toggle.onclick = () => {
                if (box.dataset.mode === 'simple') {   // carry the simple times into the per-day list
                    const read = readSlots();
                    custom.querySelectorAll('[data-list]').forEach(list => {
                        list.innerHTML = '';
                        read.filter(x => x.day === Number(list.dataset.list)).forEach(x => addSlotRow(list, x.start, x.end));
                    });
                }
                setMode(box.dataset.mode === 'simple');
            };
            box.append(simple, custom, toggle);
            setMode(!shape);
        }
        function readSlots() {
            const box = document.getElementById('slots-editor');
            const slots = [];
            if (box && box.dataset.mode === 'simple') {
                box.querySelectorAll('.slot-simple').forEach(row => {
                    if (!row.querySelector('.simple-on').checked) return;
                    const start = row.querySelector('.simple-start').value, end = row.querySelector('.simple-end').value;
                    if (!start || !end) return;
                    (row.dataset.group === 'wk' ? [0, 1, 2, 3, 4] : [5, 6]).forEach(day => slots.push({ day, start, end }));
                });
                return slots;
            }
            document.querySelectorAll('#slots-editor [data-list]').forEach(list => {
                const day = Number(list.dataset.list);
                list.querySelectorAll('.slot-start').forEach(startInput => {
                    const endInput = startInput.parentElement.querySelector('.slot-end');
                    if (startInput.value && endInput.value) slots.push({ day, start: startInput.value, end: endInput.value });
                });
            });
            return slots;
        }
        function setSelectValue(select, value) {
            if (!select) return;
            const text = String(value);
            if (![...select.options].some(o => o.value === text)) select.add(new Option(`${text} minutes`, text));
            select.value = text;
        }
        async function saveSettings() {
            const err = document.getElementById('cal-setup-error');
            err.textContent = '';
            const examInput = document.getElementById('cal-exam');
            const body = {
                slots: readSlots(),
                session_minutes: Number(document.getElementById('cal-session').value),
                break_minutes: Number(document.getElementById('cal-break').value),
                exam_date: examInput ? (examInput.value || null) : ((S.settings && S.settings.exam_date) || null),
                exam_extra: document.getElementById('cal-exam-extra') ? document.getElementById('cal-exam-extra').checked : true
            };
            if (body.slots.length === 0) { err.textContent = 'Add at least one free time slot first.'; return false; }
            try {
                S.settings = await call('/calendar/settings', jsonBody('PUT', body), 'Could not save your free times.');
                return true;
            } catch (e) {
                if (e.message !== 'session') err.textContent = e.message;
                return false;
            }
        }

        const toggle = document.getElementById('cal-toggle-setup');
        if (toggle) toggle.addEventListener('click', async () => {
            const panel = document.getElementById('cal-setup');
            panel.classList.toggle('hidden');
            if (!panel.classList.contains('hidden') && !S.settings) await loadSettings();
        });
        const saveBtn = document.getElementById('cal-save');
        if (saveBtn) saveBtn.addEventListener('click', async () => {
            saveBtn.disabled = true;
            const old = saveBtn.textContent;
            saveBtn.textContent = 'Building your plan...';
            try {
                if (await saveSettings()) {
                    await generate(false);
                    document.getElementById('cal-setup').classList.add('hidden');
                    await load(false);
                }
            } finally {
                saveBtn.disabled = false;
                saveBtn.textContent = old;
            }
        });
        const rebuild = document.getElementById('cal-rebuild');
        if (rebuild) rebuild.addEventListener('click', async () => { if (await generate(false)) await load(false); });

        // keyboard shortcuts, like Google Calendar
        document.addEventListener('keydown', e => {
            if (!section || section.classList.contains('hidden')) return;
            if (e.key === 'Escape' && pop) { closePop(); return; }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const tag = (e.target.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable || pop) return;
            const k = e.key.toLowerCase();
            const map = { d: 'day', w: 'week', m: 'month', a: 'agenda' };
            if (map[k]) { setView(map[k]); }
            else if (k === 't') { S.cursor = new Date(); go(); }
            else if (k === 'arrowleft' || k === 'k' || k === 'p') step(-1);
            else if (k === 'arrowright' || k === 'j' || k === 'n') step(1);
            else if (k === 'c') { const b = root.querySelector('.gcal-create'); openForm({ mode: 'create', date: isoDate(S.cursor), s: defaultStart(isoDate(S.cursor)), anchor: b }); }
            else return;
            e.preventDefault();
        });

        // keep the red "now" line moving
        setInterval(() => {
            const line = root.querySelector('.gcal-now');
            if (!line) return;
            const n = new Date();
            line.style.top = ((n.getHours() * 60 + n.getMinutes()) / 60 * HOUR_PX) + 'px';
        }, 60000);

        h.viewHooks.calendar = () => { S.cursor = new Date(); S.scrollTop = null; S.miniMonth = null; load(true); };
        return { load, generate };
    }

    window.StudyCalendar = { init };
})();
