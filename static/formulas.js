/* StudyFlow - Formula Sheets.
   Fixed, hand-checked formula sheet PDFs (no AI, works offline once opened).
   The list comes from /formula-sheets/index.json, so sheets for other boards and classes
   can be added later just by building more PDFs (see formula_sheets/build_formula_sheets.py). */
(function () {
    'use strict';
    const BASE = '/formula-sheets/';
    const ICONS = { Physics: '⚛️', Chemistry: '🧪', Mathematics: '📐' };
    const TINTS = { Physics: '#4f7cff', Chemistry: '#10b981', Mathematics: '#a855f7' };
    let sheets = null;
    let current = null;

    const css = `
    #fs-grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
    .fs-card { text-align: left; cursor: pointer; border-radius: 1.25rem; padding: 1.25rem; border: 1px solid #252a36; background: #0f1118; transition: transform .15s, border-color .15s; }
    .fs-card:hover, .fs-card.active { transform: translateY(-2px); border-color: var(--fs-tint); }
    .fs-card .fs-ico { width: 3rem; height: 3rem; border-radius: .9rem; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; background: color-mix(in srgb, var(--fs-tint) 18%, transparent); }
    .fs-viewer-frame { width: 100%; height: 78vh; min-height: 520px; border: 0; border-radius: 1rem; background: #fff; }
    .fs-btn { display: inline-flex; align-items: center; gap: .4rem; padding: .6rem 1rem; border-radius: .8rem; font-weight: 700; font-size: .85rem; border: 1px solid #252a36; background: #161a24; color: #e5e7eb; }
    .fs-btn:hover { border-color: #4f7cff; color: #fff; }
    .fs-btn.primary { background: #4f7cff; border-color: #4f7cff; color: #fff; }
    .fs-chips { display: flex; flex-wrap: wrap; gap: .4rem; }
    .fs-chips span { font-size: .72rem; padding: .2rem .55rem; border-radius: 999px; background: #161a24; border: 1px solid #252a36; color: #9ca3af; }
    @media (max-width: 767px) { .fs-viewer-frame { height: 70vh; min-height: 420px; } }`;

    function esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    async function load() {
        const root = document.getElementById('formula-sheets-root');
        if (!root) return;
        if (!document.getElementById('fs-style')) {
            const st = document.createElement('style');
            st.id = 'fs-style';
            st.textContent = css;
            document.head.appendChild(st);
        }
        if (sheets) { render(); return; }
        root.innerHTML = '<p class="text-gray-500 text-sm">Loading formula sheets…</p>';
        try {
            const res = await fetch(BASE + 'index.json', { cache: 'no-cache' });
            if (!res.ok) throw new Error(res.status);
            sheets = (await res.json()).sheets || [];
        } catch (e) {
            root.innerHTML = '<p class="text-red-400 text-sm">Could not load the formula sheets. Restart StudyFlow and try again.</p>';
            return;
        }
        render();
    }

    function render() {
        const root = document.getElementById('formula-sheets-root');
        if (!sheets.length) { root.innerHTML = '<p class="text-gray-500 text-sm">No formula sheets yet.</p>'; return; }
        const cards = sheets.map((s, i) => `
            <button type="button" class="fs-card${current === i ? ' active' : ''}" data-fs="${i}" style="--fs-tint:${TINTS[s.subject] || '#4f7cff'}">
                <div class="flex items-center gap-3 mb-3">
                    <div class="fs-ico">${ICONS[s.subject] || '📄'}</div>
                    <div>
                        <div class="text-lg font-bold text-white">${esc(s.subject)}</div>
                        <div class="text-xs text-gray-500">${esc(s.board)} · Class ${esc(s.class)}</div>
                    </div>
                </div>
                <div class="text-sm text-gray-400">${s.chapters.length} chapters · ${s.formulas} formulas · <span style="color:#facc15">★ ${s.highlighted} most-asked</span></div>
            </button>`).join('');
        let viewer = '';
        if (current !== null && sheets[current]) {
            const s = sheets[current];
            const url = BASE + encodeURIComponent(s.file);
            viewer = `
            <div class="glass-card rounded-2xl p-4 md:p-6 border border-border space-y-4" id="fs-viewer">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 class="text-xl font-bold text-white">${esc(s.title)}</h2>
                        <p class="text-xs text-gray-500">Yellow rows with ★ are the formulas asked most often in ICSE papers. Learn those first.</p>
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <a class="fs-btn primary" href="${url}" download="${esc(s.file)}">⬇ Download PDF</a>
                        <a class="fs-btn" href="${url}" target="_blank" rel="noopener">↗ Open / print</a>
                    </div>
                </div>
                <div class="fs-chips">${s.chapters.map((c, i) => `<span>${i + 1}. ${esc(c)}</span>`).join('')}</div>
                ${navigator.pdfViewerEnabled === false
                    ? '<p class="text-sm text-gray-400">Your browser cannot show the sheet inside the page. Tap "Open / print" or "Download PDF" above.</p>'
                    : `<iframe class="fs-viewer-frame" src="${url}#view=FitH" title="${esc(s.title)}"></iframe>
                <p class="text-xs text-gray-500 md:hidden">If the sheet does not show on your phone, tap "Open / print".</p>`}
            </div>`;
        }
        root.innerHTML = `<div id="fs-grid">${cards}</div>${viewer ? '<div class="mt-6">' + viewer + '</div>' : ''}`;
        root.querySelectorAll('[data-fs]').forEach(btn => btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-fs'));
            current = current === i ? null : i;
            render();
            const v = document.getElementById('fs-viewer');
            if (v) v.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }));
    }

    document.querySelectorAll('.nav-btn[data-target="formula-sheets"]').forEach(btn => btn.addEventListener('click', load));
})();
