// StudyFlow boost features: daily goal + study streak, spaced revision list, flashcards, weekly parent report.
// Kept in its own file (like exams.js) so it does not clash with changes to app.js. Talks to study_boost.py.
// All text from the server or the AI is put on the page with textContent, never as HTML.
(function () {
    if (location.protocol === 'file:') return;
    const TOKEN_KEY = 'studyflow_token';
    let streakTimer = null;

    // ---------------------------------------------------------------- helpers
    function api(path, options = {}) {
        const headers = { ...(options.headers || {}) };
        const token = localStorage.getItem(TOKEN_KEY);
        if (token) headers['Authorization'] = `Bearer ${token}`;
        return fetch(`/api${path}`, { ...options, headers });
    }
    function send(path, method, body) {
        return api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    }
    async function errorText(res, fallback) {
        try {
            const d = await res.json();
            if (d.detail === 'AI_KEY_REQUIRED' || d.detail === 'AI_KEY_INVALID') return 'Connect your Gemini key first (Settings, or any AI feature asks for it).';
            if (typeof d.detail === 'string') return d.detail;
            if (Array.isArray(d.detail) && d.detail[0]) return d.detail[0].msg;
        } catch (e) {}
        return `${fallback} (error ${res.status})`;
    }
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }
    function btn(text, cls, onClick) {
        const b = el('button', cls, text);
        b.type = 'button';
        if (onClick) b.addEventListener('click', onClick);
        return b;
    }
    const BTN = 'px-4 py-2 rounded-xl text-sm font-bold transition-colors border ';
    const BTN_MAIN = BTN + 'bg-accent text-white border-accent hover:bg-blue-500';
    const BTN_SOFT = BTN + 'bg-surfaceHighlight text-gray-200 border-border hover:bg-white/10';
    const INPUT = 'bg-surfaceHighlight border border-border rounded-xl px-3 py-2 text-white text-sm focus:border-accent outline-none';
    function niceDate(iso, opts) {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString(undefined, opts || { weekday: 'short', day: 'numeric', month: 'short' });
    }
    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function typeset(node) {
        if (window.MathJax && typeof MathJax.typesetPromise === 'function') MathJax.typesetPromise(node ? [node] : undefined).catch(() => {});
    }
    function goTo(target) {
        const b = document.querySelector(`#main-nav .nav-btn[data-target="${target}"]`) || document.querySelector(`.nav-btn[data-target="${target}"]`);
        if (b) b.click();
    }
    function signedIn() {
        const app = document.getElementById('main-app');
        return !!localStorage.getItem(TOKEN_KEY) && app && !app.classList.contains('hidden');
    }
    async function mySubjects() {
        const subjects = new Set();
        try {
            const res = await api('/state');
            if (res.ok) {
                const st = (await res.json()).state || {};
                Object.keys(st.auditData || {}).forEach(s => subjects.add(s));
                (st.selectedSubjects || []).forEach(s => subjects.add(typeof s === 'string' ? s : (s && s.name) || ''));
            }
        } catch (e) {}
        try {
            const res = await api('/exams');
            if (res.ok) ((await res.json()).exams || []).forEach(x => x.subject && subjects.add(x.subject));
        } catch (e) {}
        subjects.delete('');
        return [...subjects];
    }

    // One-time styles: flip cards and the printable report.
    const css = document.createElement('style');
    css.textContent = `
      .fc-card { perspective: 1200px; }
      .fc-inner { position: relative; width: 100%; min-height: 240px; transition: transform .5s cubic-bezier(.2,.8,.2,1); transform-style: preserve-3d; }
      .fc-card.flipped .fc-inner { transform: rotateY(180deg); }
      .fc-face { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; display: flex; flex-direction: column;
                 align-items: center; justify-content: center; text-align: center; padding: 2rem; border-radius: 1.5rem; }
      .fc-back { transform: rotateY(180deg); }
      @media (prefers-reduced-motion: reduce) { .fc-inner { transition: none; } }
      .goal-ring { --p: 0; width: 112px; height: 112px; border-radius: 50%;
                   background: conic-gradient(#f97316 calc(var(--p) * 1%), rgba(255,255,255,.07) 0); display: grid; place-items: center; }
      .goal-ring > div { width: 92px; height: 92px; border-radius: 50%; background: #0f1118; display: grid; place-items: center; text-align: center; }
      #report-sheet, #report-sheet-print { background: #fff; color: #111827; }
      #report-sheet h3, #report-sheet-print h3 { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #4b5563; margin: 0 0 8px; }
      #report-sheet table, #report-sheet-print table { width: 100%; border-collapse: collapse; font-size: 13px; }
      #report-sheet th, #report-sheet td, #report-sheet-print th, #report-sheet-print td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
      #report-sheet th, #report-sheet-print th { color: #6b7280; font-weight: 700; }
      #rp-print-host { display: none; }
      @media print {
        body.rp-printing { background: #fff !important; overflow: visible !important; height: auto !important; }
        body.rp-printing > *:not(#rp-print-host) { display: none !important; }
        body.rp-printing #rp-print-host { display: block; }
        body.rp-printing #rp-print-host, body.rp-printing #rp-print-host * { visibility: visible !important; }
        body.rp-printing #rp-print-host > div { box-shadow: none !important; border-radius: 0 !important; padding: 0 !important; }
        #rp-print-host * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }`;
    document.head.appendChild(css);

    // ---------------------------------------------------------------- streak + daily goal (dashboard)
    let streak = null;

    async function refreshStreak() {
        if (!localStorage.getItem(TOKEN_KEY)) return;
        try {
            const res = await api('/streak');
            if (!res.ok) return;
            streak = await res.json();
            const badge = document.getElementById('ui-streak-count');
            if (badge) {
                badge.textContent = streak.streak;
                badge.parentElement.title = `Study streak: ${streak.streak} day${streak.streak === 1 ? '' : 's'} meeting your ${streak.goal}-minute goal (best ${streak.best})`;
            }
            renderGoalCard();
        } catch (e) {}
    }

    function renderGoalCard() {
        const host = document.getElementById('boost-goal');
        if (!host || !streak) return;
        host.innerHTML = '';
        const s = streak;
        const pct = Math.min(100, Math.round(s.today_minutes / s.goal * 100));

        const top = el('div', 'flex items-center gap-6');
        const ring = el('div', 'goal-ring shrink-0');
        ring.style.setProperty('--p', pct);
        const inner = el('div');
        inner.append(el('div', 'text-2xl font-black text-white leading-none', String(s.today_minutes)),
                     el('div', 'text-[11px] text-gray-400 mt-1', `of ${s.goal} min`));
        ring.appendChild(inner);
        const words = el('div', 'min-w-0');
        words.append(el('div', 'text-3xl font-black text-white', `🔥 ${s.streak} day${s.streak === 1 ? '' : 's'}`));
        let line;
        if (s.met_today) line = 'Goal done for today.';
        else if (s.streak > 0) line = `${s.left_today} more minutes today to keep your streak.`;
        else line = `Study ${s.left_today} minutes today to start a streak.`;
        words.append(el('div', 'text-sm ' + (s.met_today ? 'text-emerald-400' : 'text-orange-300'), line),
                     el('div', 'text-xs text-gray-500 mt-1', `Best streak: ${s.best} day${s.best === 1 ? '' : 's'}`));
        top.append(ring, words);

        const week = el('div', 'grid grid-cols-7 gap-2 mt-6');
        s.week.forEach(d => {
            const cell = el('div', 'flex flex-col items-center gap-1');
            const dot = el('div', 'w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold border ' +
                (d.met ? 'bg-orange-500/20 border-orange-500/40 text-orange-300' : d.minutes > 0 ? 'bg-white/5 border-border text-gray-300' : 'bg-transparent border-border/60 text-gray-600'),
                d.met ? '🔥' : String(d.minutes));
            dot.title = `${niceDate(d.date)}: ${d.minutes} min`;
            cell.append(dot, el('div', 'text-[10px] text-gray-500', niceDate(d.date, { weekday: 'narrow' })));
            week.appendChild(cell);
        });

        const actions = el('div', 'flex flex-wrap items-center gap-2 mt-6');
        const logBox = el('div', 'hidden flex items-center gap-2');
        const logIn = el('input', INPUT + ' w-24');
        logIn.type = 'number'; logIn.min = 5; logIn.max = 240; logIn.value = 30; logIn.setAttribute('aria-label', 'Minutes studied');
        const logMsg = el('span', 'text-xs text-red-400');
        logBox.append(logIn, el('span', 'text-xs text-gray-400', 'min'), btn('Add', BTN_MAIN, async () => {
            const minutes = parseInt(logIn.value, 10);
            if (!(minutes >= 5 && minutes <= 240)) { logMsg.textContent = 'Use 5 to 240 minutes.'; return; }
            const res = await send('/streak/log', 'POST', { minutes });
            if (!res.ok) { logMsg.textContent = await errorText(res, 'Could not add it'); return; }
            streak = await res.json();
            refreshStreak();
        }), logMsg);
        const logBtn = btn('+ Log study time', BTN_SOFT, () => { logBox.classList.toggle('hidden'); logBox.classList.add('flex'); logIn.focus(); });
        logBtn.title = 'Studied from books or at tuition? Add the minutes here.';

        const goalSel = el('select', INPUT);
        goalSel.setAttribute('aria-label', 'Daily goal');
        [15, 20, 30, 45, 60, 90, 120, 180].forEach(m => {
            const o = el('option', '', `Goal: ${m} min a day`);
            o.value = m;
            if (m === s.goal) o.selected = true;
            goalSel.appendChild(o);
        });
        if (![15, 20, 30, 45, 60, 90, 120, 180].includes(s.goal)) {
            const o = el('option', '', `Goal: ${s.goal} min a day`); o.value = s.goal; o.selected = true; goalSel.prepend(o);
        }
        goalSel.addEventListener('change', async () => {
            const res = await send('/streak/goal', 'PUT', { minutes: parseInt(goalSel.value, 10) });
            if (res.ok) { streak = await res.json(); refreshStreak(); }
        });
        actions.append(logBtn, goalSel, logBox);

        const help = el('p', 'text-[11px] text-gray-500 mt-4',
            'Counts the focus timer, Zen mode, calendar tasks, past papers, quizzes and flashcards.');
        host.append(top, week, actions, help);
    }

    // ---------------------------------------------------------------- spaced revision (dashboard)
    async function refreshRevision() {
        const host = document.getElementById('boost-revision');
        if (!host) return;
        let data;
        try {
            const res = await api('/revision/due');
            if (!res.ok) return;
            data = await res.json();
        } catch (e) { return; }
        host.innerHTML = '';
        const items = data.items;
        if (!items.length) {
            host.append(el('p', 'text-gray-400 text-sm', 'Nothing to revise yet.'),
                el('p', 'text-gray-500 text-xs mt-2',
                   `When you finish a "Study" task in the calendar, that chapter comes back for revision ${data.gaps[0]}, then ${data.gaps.slice(1).join(', ')} days later.`));
            return;
        }
        const head = el('div', 'flex items-center justify-between gap-3 mb-4');
        head.append(el('p', 'text-sm ' + (data.due_now ? 'text-amber-300' : 'text-gray-400'),
            data.due_now ? `${data.due_now} chapter${data.due_now === 1 ? ' is' : 's are'} due for revision now.` : 'Nothing due today. Coming up:'));
        const unplanned = items.filter(x => x.days <= 0 && !x.planned_on).length;
        if (unplanned) {
            const plan = btn('Put them in my calendar', BTN_MAIN + ' shrink-0', async () => {
                plan.disabled = true; plan.textContent = 'Planning…';
                const res = await send('/calendar/generate', 'POST', {});
                if (!res.ok) { plan.textContent = await errorText(res, 'Could not plan'); plan.disabled = false; return; }
                refreshRevision();
            });
            head.appendChild(plan);
        }
        host.appendChild(head);
        const list = el('div', 'space-y-2');
        items.slice(0, 6).forEach(x => {
            // Wraps on narrow phones (iPhone SE squeezed the chapter name down to "T...").
            const row = el('div', 'flex flex-wrap items-center gap-x-3 gap-y-2 p-3 rounded-xl bg-white/[0.03] border border-border/70');
            const left = el('div', 'min-w-[9rem] flex-1');
            left.append(el('div', 'text-sm font-bold text-white break-words', x.chapter),
                        el('div', 'text-xs text-gray-500', `${x.subject} · revision ${x.revision} of ${x.of}`));
            let when, cls;
            if (x.days < 0) { when = `${-x.days} day${x.days === -1 ? '' : 's'} late`; cls = 'text-red-300 bg-red-500/10 border-red-500/30'; }
            else if (x.days === 0) { when = 'Today'; cls = 'text-amber-300 bg-amber-500/10 border-amber-500/30'; }
            else { when = `In ${x.days} day${x.days === 1 ? '' : 's'}`; cls = 'text-gray-300 bg-white/5 border-border'; }
            const right = el('div', 'flex flex-col items-end gap-1 shrink-0');
            right.append(el('span', 'text-[11px] font-bold px-2 py-0.5 rounded-full border ' + cls, when),
                         el('span', 'text-[10px] text-gray-500', x.planned_on ? `In calendar: ${niceDate(x.planned_on)}` : ''));
            const cards = btn('🃏', 'w-8 h-8 rounded-lg text-sm bg-surfaceHighlight border border-border hover:bg-white/10 shrink-0', () => {
                flash.preset = { subject: x.subject, chapter: x.chapter };
                goTo('flashcards');
            });
            cards.title = 'Revise with flashcards';
            cards.setAttribute('aria-label', `Flashcards for ${x.chapter}`);
            row.append(left, right, cards);
            list.appendChild(row);
        });
        host.appendChild(list);
    }

    function buildDashboard() {
        const root = document.getElementById('boost-dash');
        if (!root || root.dataset.ready) return;
        root.dataset.ready = '1';
        // The streak shows on the badge at the top left; study time is counted automatically (no manual logging).
        const rev = el('div', 'glass-card rounded-2xl p-6 md:p-8');
        rev.append(el('h2', 'text-sm font-bold text-gray-400 uppercase tracking-wider mb-4', 'Due for revision'));
        const r = el('div'); r.id = 'boost-revision'; r.append(el('p', 'text-gray-500 text-sm', 'Loading…'));
        rev.appendChild(r);
        root.append(rev);
    }

    async function refreshCardBadge() {
        try {
            const res = await api('/flashcards/decks');
            if (!res.ok) return;
            const d = await res.json();
            const b = document.getElementById('nav-cards-due');
            if (b) { b.textContent = d.due; b.classList.toggle('hidden', !d.due); }
        } catch (e) {}
    }

    function refreshDashboard() {
        if (!signedIn()) return;
        buildDashboard();
        refreshStreak();
        refreshRevision();
        refreshCardBadge();
    }

    // ---------------------------------------------------------------- flashcards
    const flash = { preset: null, session: null };

    async function openFlashcards() {
        const root = document.getElementById('flashcards-root');
        if (!root) return;
        if (flash.session) return renderReview();
        root.innerHTML = '';
        root.append(el('p', 'text-gray-500 text-sm', 'Loading…'));
        let decks = { decks: [], due: 0, total: 0 };
        try {
            const res = await api('/flashcards/decks');
            if (res.ok) decks = await res.json();
        } catch (e) {}
        root.innerHTML = '';
        const wrap = el('div', 'space-y-8');

        // Review all due
        const dueCard = el('div', 'glass-card rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4');
        const words = el('div');
        words.append(el('div', 'text-2xl font-black text-white', decks.due ? `${decks.due} card${decks.due === 1 ? '' : 's'} due today` : 'No cards due right now'),
                     el('div', 'text-sm text-gray-400 mt-1', decks.total ? `${decks.total} cards in total. Cards you know move up a box and come back after 1, 3, 7, 14, then 30 days.` : 'Make your first cards below.'));
        dueCard.appendChild(words);
        if (decks.due) dueCard.appendChild(btn('Review due cards', BTN_MAIN + ' shrink-0', () => startReview({})));
        wrap.appendChild(dueCard);

        wrap.appendChild(await makerCard());

        if (decks.decks.length) {
            const box = el('div', 'glass-card rounded-2xl p-6 md:p-8');
            box.append(el('h2', 'text-sm font-bold text-gray-400 uppercase tracking-wider mb-4', 'Your decks'));
            let subject = null;
            decks.decks.forEach(d => {
                if (d.subject !== subject) {
                    subject = d.subject;
                    box.append(el('div', 'text-xs font-bold text-accent uppercase tracking-wider mt-4 mb-2', subject));
                }
                const row = el('div', 'flex flex-wrap items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-border/70 mb-2');
                const left = el('div', 'min-w-0 flex-1');
                left.append(el('div', 'text-sm font-bold text-white', d.chapter),
                            el('div', 'text-xs text-gray-500', `${d.total} cards · ${d.learnt} learnt · ${d.due} due`));
                const bar = el('div', 'w-24 h-1.5 rounded-full bg-white/10 overflow-hidden');
                const fill = el('div', 'h-full bg-emerald-500'); fill.style.width = `${Math.round(d.learnt / d.total * 100)}%`;
                bar.appendChild(fill);
                row.append(left, bar);
                if (d.due) row.appendChild(btn(`Review ${d.due}`, BTN_MAIN, () => startReview({ subject: d.subject, chapter: d.chapter })));
                row.appendChild(btn('Practise all', BTN_SOFT, () => startReview({ subject: d.subject, chapter: d.chapter, all: true })));
                box.appendChild(row);
            });
            wrap.appendChild(box);
        }
        root.appendChild(wrap);
    }

    async function makerCard() {
        const card = el('div', 'glass-card rounded-2xl p-6 md:p-8');
        card.append(el('h2', 'text-sm font-bold text-gray-400 uppercase tracking-wider mb-4', 'Make new cards'));
        const subjects = await mySubjects();
        if (!subjects.length) {
            card.append(el('p', 'text-gray-400 text-sm', 'Finish the subject audit first so StudyFlow knows your subjects.'));
            return card;
        }
        const row = el('div', 'flex flex-wrap gap-3 items-center mb-4');
        const subSel = el('select', INPUT);
        subSel.setAttribute('aria-label', 'Subject');
        subjects.forEach(s => { const o = el('option', '', s); o.value = s; subSel.appendChild(o); });
        const countSel = el('select', INPUT);
        countSel.setAttribute('aria-label', 'How many cards');
        [8, 12, 20, 30].forEach(n => { const o = el('option', '', `${n} cards`); o.value = n; if (n === 12) o.selected = true; countSel.appendChild(o); });
        row.append(subSel, countSel);
        const chapBox = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-2 mb-4 max-h-72 overflow-y-auto custom-scrollbar pr-1');
        const msg = el('p', 'text-sm min-h-[1.25rem]');
        const make = btn('Make flashcards', BTN_MAIN);

        async function loadChapters(pick) {
            chapBox.innerHTML = '';
            chapBox.append(el('p', 'text-gray-500 text-sm', 'Loading chapters…'));
            let chapters = [];
            try {
                const res = await fetch(`/api/subjects/${encodeURIComponent(subSel.value)}/chapters`);
                if (res.ok) { const d = await res.json(); chapters = Array.isArray(d) ? d : (d.chapters || []); }
            } catch (e) {}
            chapBox.innerHTML = '';
            chapters.forEach(ch => {
                const name = typeof ch === 'string' ? ch : (ch.name || ch.chapter || '');
                if (!name) return;
                const lab = el('label', 'flex items-center gap-2 p-2 rounded-lg bg-white/[0.03] border border-border/60 text-sm text-gray-200 cursor-pointer hover:bg-white/5');
                const cb = el('input'); cb.type = 'checkbox'; cb.value = name; cb.className = 'accent-blue-500';
                if (pick && pick === name) cb.checked = true;
                cb.addEventListener('change', () => {
                    const n = chapBox.querySelectorAll('input:checked').length;
                    if (n > 6) { cb.checked = false; msg.className = 'text-sm text-amber-300'; msg.textContent = 'Pick up to 6 chapters at a time.'; }
                });
                lab.append(cb, el('span', '', name));
                chapBox.appendChild(lab);
            });
            if (!chapBox.children.length) chapBox.append(el('p', 'text-gray-500 text-sm', 'No chapters found for this subject.'));
        }
        subSel.addEventListener('change', () => loadChapters());

        make.addEventListener('click', async () => {
            const chapters = [...chapBox.querySelectorAll('input:checked')].map(c => c.value);
            if (!chapters.length) { msg.className = 'text-sm text-amber-300'; msg.textContent = 'Tick at least one chapter.'; return; }
            make.disabled = true; make.textContent = 'Making cards…';
            msg.className = 'text-sm text-gray-400'; msg.textContent = 'Gemini is writing your cards. This takes about 10 seconds.';
            try {
                const res = await send('/flashcards/generate', 'POST', { subject: subSel.value, chapters, count: parseInt(countSel.value, 10) });
                if (!res.ok) throw new Error(await errorText(res, 'Could not make cards'));
                const d = await res.json();
                msg.className = 'text-sm text-emerald-400'; msg.textContent = `${d.created} new cards made.`;
                refreshCardBadge();
                setTimeout(() => startReview({ subject: subSel.value, all: false }), 600);
            } catch (e) {
                msg.className = 'text-sm text-red-400'; msg.textContent = e.message;
            } finally {
                make.disabled = false; make.textContent = 'Make flashcards';
            }
        });

        const preset = flash.preset;
        flash.preset = null;
        if (preset && subjects.includes(preset.subject)) subSel.value = preset.subject;
        await loadChapters(preset && preset.chapter);
        const foot = el('div', 'flex items-center gap-4 flex-wrap');
        foot.append(make, msg);
        card.append(row, el('p', 'text-xs text-gray-500 mb-2', 'Pick up to 6 chapters:'), chapBox, foot);
        return card;
    }

    async function startReview({ subject, chapter, all }) {
        const q = new URLSearchParams();
        if (subject) q.set('subject', subject);
        if (chapter) q.set('chapter', chapter);
        if (all) q.set('all_cards', 'true');
        const res = await api(`/flashcards/due?${q}`);
        if (!res.ok) return;
        const cards = (await res.json()).cards;
        if (!cards.length) { openFlashcards(); return; }
        flash.session = { cards, i: 0, knew: 0, missed: [], practice: !!all, flipped: false };
        renderReview();
    }

    function renderReview() {
        const root = document.getElementById('flashcards-root');
        const s = flash.session;
        root.innerHTML = '';
        if (s.i >= s.cards.length) {
            const done = el('div', 'glass-card rounded-2xl p-8 text-center space-y-4');
            done.append(el('div', 'text-2xl font-bold text-white', `You knew ${s.knew} of ${s.cards.length}`),
                el('p', 'text-gray-400 text-sm', s.missed.length ? `${s.missed.length} card${s.missed.length === 1 ? '' : 's'} will come back today. The rest come back later.` : 'Every card moved up a box.'));
            const row = el('div', 'flex justify-center gap-3 flex-wrap');
            if (s.missed.length) row.appendChild(btn('Go through the missed ones again', BTN_MAIN, () => {
                flash.session = { cards: s.missed, i: 0, knew: 0, missed: [], practice: s.practice, flipped: false };
                renderReview();
            }));
            row.appendChild(btn('Back to decks', BTN_SOFT, () => { flash.session = null; openFlashcards(); }));
            done.appendChild(row);
            root.appendChild(done);
            refreshCardBadge();
            refreshStreak();
            return;
        }
        const c = s.cards[s.i];
        const top = el('div', 'flex items-center justify-between gap-3 mb-4');
        top.append(el('div', 'text-sm text-gray-400', `${c.subject} · ${c.chapter}`),
                   el('div', 'text-sm font-bold text-gray-300', `${s.i + 1} / ${s.cards.length}`));
        const bar = el('div', 'w-full h-1.5 rounded-full bg-white/10 overflow-hidden mb-6');
        const fill = el('div', 'h-full bg-accent transition-all'); fill.style.width = `${s.i / s.cards.length * 100}%`;
        bar.appendChild(fill);

        const card = el('div', 'fc-card cursor-pointer select-none' + (s.flipped ? ' flipped' : ''));
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', 'Flip the card');
        const inner = el('div', 'fc-inner');
        const front = el('div', 'fc-face glass-card border border-border');
        front.append(el('div', 'text-[11px] font-bold text-accent uppercase tracking-wider mb-3', 'Question'),
                     el('div', 'text-xl md:text-2xl font-bold text-white leading-snug whitespace-pre-wrap', c.front),
                     el('div', 'text-xs text-gray-500 mt-6', 'Tap or press Space to see the answer'));
        const back = el('div', 'fc-face fc-back glass-card border border-emerald-500/30');
        back.append(el('div', 'text-[11px] font-bold text-emerald-400 uppercase tracking-wider mb-3', 'Answer'),
                    el('div', 'text-lg md:text-xl text-white leading-snug whitespace-pre-wrap', c.back));
        inner.append(front, back);
        card.appendChild(inner);
        const flip = () => { s.flipped = !s.flipped; card.classList.toggle('flipped', s.flipped); answers.classList.toggle('invisible', !s.flipped); };
        card.addEventListener('click', flip);

        const answers = el('div', 'grid grid-cols-2 gap-3 mt-6' + (s.flipped ? '' : ' invisible'));
        const grade = async (knew) => {
            const res = await send(`/flashcards/${c.id}/review`, 'POST', { knew });
            if (!res.ok) return;
            if (knew) s.knew += 1; else s.missed.push(c);
            s.i += 1; s.flipped = false;
            renderReview();
        };
        answers.append(btn("✗  Didn't know", BTN + 'py-3 bg-red-500/15 text-red-300 border-red-500/30 hover:bg-red-500/25', () => grade(false)),
                       btn('✓  Knew it', BTN + 'py-3 bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25', () => grade(true)));

        const foot = el('div', 'flex items-center justify-between mt-6 text-xs');
        foot.append(btn('← Back to decks', 'text-gray-500 hover:text-white', () => { flash.session = null; openFlashcards(); }),
                    btn('Delete this card', 'text-gray-600 hover:text-red-400', async () => {
                        if (!await window.sfConfirm('Delete this card?', { okText: 'Delete', danger: true })) return;
                        await api(`/flashcards/${c.id}`, { method: 'DELETE' });
                        s.cards.splice(s.i, 1); s.flipped = false;
                        renderReview();
                    }));
        const shell = el('div', 'max-w-2xl mx-auto');
        shell.append(top, bar, card, answers, foot,
                     el('p', 'text-center text-[11px] text-gray-600 mt-4', 'Keys: Space flips · 1 didn\'t know · 2 knew it'));
        root.appendChild(shell);
        typeset(shell);
        flash.keys = (e) => {
            if (!document.getElementById('flashcards') || document.getElementById('flashcards').classList.contains('hidden')) return;
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target.tagName || ''))) return;
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
            else if (s.flipped && (e.key === '1' || e.key === 'ArrowLeft')) grade(false);
            else if (s.flipped && (e.key === '2' || e.key === 'ArrowRight')) grade(true);
        };
    }
    document.addEventListener('keydown', (e) => { if (flash.session && flash.keys) flash.keys(e); });

    // ---------------------------------------------------------------- weekly parent report
    let report = null;

    // The parent report opens one week after the account was made.
    async function checkReportLock() {
        const openBtn = document.getElementById('open-parent-report');
        const note = document.getElementById('report-lock-note');
        const label = document.getElementById('open-parent-report-label');
        if (!openBtn) return;
        try {
            const res = await api('/report/status');
            if (!res.ok) return;
            const s = await res.json();
            openBtn.disabled = !s.unlocked;
            if (s.unlocked) {
                label.textContent = 'Open parent report';
                note.textContent = 'A one-page summary of the week to print or share with your parents.';
            } else {
                label.textContent = 'Locked';
                note.textContent = `Opens on ${niceDate(s.unlocks_on, { day: 'numeric', month: 'long' })}, once you have a full week of studying to show.`;
            }
        } catch (e) { /* leave it as it is */ }
    }

    function showView(id) {
        document.querySelectorAll('.app-view').forEach(v => { v.classList.add('hidden'); v.classList.remove('block', 'flex'); });
        const view = document.getElementById(id);
        if (view) { view.classList.remove('hidden'); view.classList.add('block'); }
        const main = document.getElementById('main-content-area');
        if (main) main.scrollTo({ top: 0 });
    }

    async function openReport() {
        const root = document.getElementById('report-root');
        if (!root) return;
        root.innerHTML = '';
        const bar = el('div', 'flex flex-wrap items-center gap-3');
        const endIn = el('input', INPUT);
        endIn.type = 'date'; endIn.value = todayIso(); endIn.max = todayIso();
        endIn.setAttribute('aria-label', 'Week ending on');
        const label = el('label', 'text-sm text-gray-400 flex items-center gap-2', 'Week ending');
        label.appendChild(endIn);
        const print = btn('Print', BTN_SOFT, () => {
            const sheet = document.getElementById('report-sheet');
            if (!sheet) return;
            // Print a copy placed straight on <body>, so the page's scrolling layout can't cut it off.
            const host = el('div');
            host.id = 'rp-print-host';
            const copy = sheet.cloneNode(true);
            copy.removeAttribute('id');
            copy.id = 'report-sheet-print';
            host.appendChild(copy);
            document.body.appendChild(host);
            document.body.classList.add('rp-printing');
            const done = () => { document.body.classList.remove('rp-printing'); host.remove(); window.removeEventListener('afterprint', done); };
            window.addEventListener('afterprint', done);
            window.print();
            if (!('onafterprint' in window)) setTimeout(done, 1500);
        });
        const pdf = btn('⬇ Save as PDF', BTN_SOFT, () => {
            const sheet = document.getElementById('report-sheet');
            if (!sheet || !window.html2pdf) { print.click(); return; }
            html2pdf().set({ margin: 8, filename: `StudyFlow-report-${report.to}.pdf`, image: { type: 'jpeg', quality: 0.95 },
                             html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4' } }).from(sheet).save();
        });
        const wa = btn('Share on WhatsApp', BTN + 'bg-emerald-600/20 text-emerald-300 border-emerald-500/30 hover:bg-emerald-600/30', () => {
            const waUrl = 'https://wa.me/?text=' + encodeURIComponent(summaryText());
            if (window.openOutside) window.openOutside(waUrl); else window.open(waUrl, '_blank', 'noopener');
        });
        const copy = btn('Copy text', BTN_SOFT, async () => {
            try { await navigator.clipboard.writeText(summaryText()); copy.textContent = 'Copied'; }
            catch (e) { copy.textContent = 'Could not copy'; }
            setTimeout(() => { copy.textContent = 'Copy text'; }, 2000);
        });
        bar.append(label, print, pdf, wa, copy);
        const sheetHost = el('div', 'mt-6');
        root.append(bar, sheetHost);
        const load = async () => {
            sheetHost.innerHTML = '';
            sheetHost.append(el('p', 'text-gray-500 text-sm', 'Building the report…'));
            const res = await api(`/report/weekly?end=${encodeURIComponent(endIn.value || todayIso())}`);
            sheetHost.innerHTML = '';
            if (!res.ok) { sheetHost.append(el('p', 'text-red-400 text-sm', await errorText(res, 'Could not build the report'))); return; }
            report = await res.json();
            sheetHost.appendChild(renderSheet(report));
        };
        endIn.addEventListener('change', load);
        load();
    }

    function hm(min) {
        const h = Math.floor(min / 60), m = Math.round(min % 60);
        return h ? `${h} h ${m} min` : `${m} min`;
    }

    function renderSheet(r) {
        const sheet = el('div', 'rounded-2xl p-6 md:p-10 shadow-2xl space-y-7');
        sheet.id = 'report-sheet';
        const head = el('div', 'flex flex-wrap items-end justify-between gap-4 pb-5');
        head.style.borderBottom = '3px solid #4f7cff';
        const l = el('div');
        l.append(el('div', 'text-xs font-bold uppercase tracking-widest', 'StudyFlow · Weekly Report'),
                 el('div', 'text-3xl font-black mt-1', r.student.name),
                 el('div', 'text-sm', r.student.class));
        l.firstChild.style.color = '#4f7cff';
        l.lastChild.style.color = '#6b7280';
        const rgt = el('div', 'text-right text-sm');
        rgt.append(el('div', 'font-bold', `${niceDate(r.from, { day: 'numeric', month: 'short' })} – ${niceDate(r.to, { day: 'numeric', month: 'short', year: 'numeric' })}`),
                   el('div', '', `Daily goal: ${r.goal} min`));
        rgt.lastChild.style.color = '#6b7280';
        head.append(l, rgt);
        sheet.appendChild(head);

        const tiles = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
        [[hm(r.total_minutes), 'Time studied'], [`${r.days_studied} / 7`, 'Days studied'],
         [`${r.goal_days} / 7`, 'Days goal met'], [`🔥 ${r.streak}`, `Streak (best ${r.best_streak})`],
         [r.quiz_avg === null ? '–' : `${r.quiz_avg}%`, `Quiz average (${r.quizzes})`],
         [r.tasks.rate === null ? '–' : `${r.tasks.rate}%`, `Plan done (${r.tasks.done} sessions)`],
         [r.cards_reviewed ? `${r.cards_known}%` : '–', `Flashcards known (${r.cards_reviewed})`],
         [String(r.revision_due), 'Chapters due to revise']].forEach(([v, k]) => {
            const t = el('div', 'rounded-xl p-3');
            t.style.background = '#f3f4f6';
            t.append(el('div', 'text-xl font-black', v), el('div', 'text-[11px] font-semibold', k));
            t.lastChild.style.color = '#6b7280';
            tiles.appendChild(t);
        });
        sheet.appendChild(tiles);

        // minutes per day
        const daysBox = el('div');
        daysBox.append(el('h3', '', 'Study time each day'));
        const chart = el('div', 'flex items-end gap-2 h-32');
        const max = Math.max(r.goal, ...r.days.map(d => d.minutes), 1);
        r.days.forEach(d => {
            const col = el('div', 'flex-1 flex flex-col items-center justify-end gap-1 h-full');
            const b = el('div', 'w-full rounded-t-md');
            b.style.height = `${Math.max(2, d.minutes / max * 100)}%`;
            b.style.background = d.met ? '#f97316' : d.minutes ? '#93c5fd' : '#e5e7eb';
            col.append(el('div', 'text-[10px] font-bold', String(d.minutes)), b,
                       el('div', 'text-[10px]', niceDate(d.date, { weekday: 'short' })));
            chart.appendChild(col);
        });
        daysBox.append(chart, el('div', 'text-[11px] mt-1', `Orange = goal of ${r.goal} min met.`));
        daysBox.lastChild.style.color = '#6b7280';
        sheet.appendChild(daysBox);

        const two = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-6');
        const list = (title, items, mark, color, empty) => {
            const box = el('div');
            box.append(el('h3', '', title));
            if (!items.length) { const p = el('p', 'text-sm', empty); p.style.color = '#9ca3af'; box.appendChild(p); return box; }
            const ul = el('ul', 'space-y-1.5 text-sm');
            items.forEach(t => {
                const li = el('li', 'flex gap-2');
                const m = el('span', 'font-black', mark); m.style.color = color;
                li.append(m, el('span', '', t));
                ul.appendChild(li);
            });
            box.appendChild(ul);
            return box;
        };
        two.append(list('Going well', r.highlights, '✓', '#059669', 'Nothing to show yet this week.'),
                   list('Needs attention', r.concerns, '!', '#d97706', 'Nothing worrying this week.'));
        sheet.appendChild(two);

        if (r.subjects.length) {
            const box = el('div');
            box.append(el('h3', '', 'Quiz scores by subject'));
            const tbl = el('table');
            const tr = el('tr'); ['Subject', 'Quizzes', 'Average'].forEach(h => tr.appendChild(el('th', '', h)));
            tbl.appendChild(tr);
            r.subjects.forEach(s => {
                const row = el('tr');
                row.append(el('td', '', s.subject), el('td', '', String(s.quizzes)), el('td', 'font-bold', `${s.avg}%`));
                row.lastChild.style.color = s.avg >= 75 ? '#059669' : s.avg < 55 ? '#dc2626' : '#111827';
                tbl.appendChild(row);
            });
            box.appendChild(tbl);
            sheet.appendChild(box);
        }
        if (r.papers.length) {
            const box = el('div');
            box.append(el('h3', '', 'Timed papers'));
            const tbl = el('table');
            const tr = el('tr'); ['Date', 'Subject', 'Marks'].forEach(h => tr.appendChild(el('th', '', h)));
            tbl.appendChild(tr);
            r.papers.forEach(p => {
                const row = el('tr');
                row.append(el('td', '', niceDate(p.date)), el('td', '', p.kind === 'maker' ? `${p.subject} (Paper Maker)` : p.subject), el('td', 'font-bold', `${p.marks}/${p.max} (${p.pct}%)`));
                tbl.appendChild(row);
            });
            box.appendChild(tbl);
            sheet.appendChild(box);
        }
        const foot = el('div', 'text-[10px] text-center', `Made by StudyFlow on ${niceDate(todayIso(), { day: 'numeric', month: 'short', year: 'numeric' })}. All numbers come from what was done in the app.`);
        foot.style.color = '#9ca3af';
        sheet.appendChild(foot);
        return sheet;
    }

    function summaryText() {
        const r = report;
        if (!r) return '';
        const lines = [
            `📚 *StudyFlow weekly report: ${r.student.name}*`,
            `${niceDate(r.from, { day: 'numeric', month: 'short' })} – ${niceDate(r.to, { day: 'numeric', month: 'short' })}`,
            '',
            `⏱ Studied ${hm(r.total_minutes)} on ${r.days_studied} of 7 days (goal met on ${r.goal_days} days)`,
            `🔥 Streak: ${r.streak} day${r.streak === 1 ? '' : 's'}`,
        ];
        if (r.quiz_avg !== null) lines.push(`📝 Quiz average: ${r.quiz_avg}% (${r.quizzes} quizzes)`);
        if (r.tasks.rate !== null) lines.push(`📅 Study plan done: ${r.tasks.rate}% (${r.tasks.done} sessions)`);
        if (r.cards_reviewed) lines.push(`🃏 Flashcards: ${r.cards_reviewed} reviewed, ${r.cards_known}% known`);
        if (r.highlights.length) { lines.push('', '*Going well*'); r.highlights.forEach(h => lines.push(`✅ ${h}`)); }
        if (r.concerns.length) { lines.push('', '*Needs attention*'); r.concerns.forEach(h => lines.push(`⚠️ ${h}`)); }
        return lines.join('\n');
    }

    // ---------------------------------------------------------------- wiring
    window.StudyBoost = { refreshStreak, refreshDashboard };

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.nav-btn').forEach(b => {
            b.addEventListener('click', () => {
                const t = b.getAttribute('data-target');
                if (t === 'dashboard') refreshDashboard();
                else if (t === 'flashcards') { flash.session = flash.preset ? null : flash.session; openFlashcards(); }
                else if (t === 'progress') checkReportLock();
            });
        });
        const openBtn = document.getElementById('open-parent-report');
        if (openBtn) openBtn.addEventListener('click', () => {
            if (openBtn.disabled) return;
            showView('parent-report');
            openReport();
        });
        const back = document.getElementById('report-back');
        if (back) back.addEventListener('click', () => {
            const nav = document.querySelector('.nav-btn[data-target="progress"]');
            if (nav) nav.click();
        });
        // Show the dashboard cards as soon as the app opens after signing in.
        const app = document.getElementById('main-app');
        if (app) {
            new MutationObserver(() => { if (signedIn()) refreshDashboard(); })
                .observe(app, { attributes: true, attributeFilter: ['class'] });
        }
        if (signedIn()) refreshDashboard();
        // Keep the streak current while the app is open (the focus timer and calendar add minutes).
        clearInterval(streakTimer);
        streakTimer = setInterval(() => { if (signedIn() && !document.hidden) refreshStreak(); }, 60000);
        window.addEventListener('focus', () => { if (signedIn()) { refreshStreak(); refreshCardBadge(); } });
    });
})();
