// Fills in how to reach whoever runs StudyFlow (set PRIVACY_CONTACT on the server).
fetch('/api/site-info').then(r => r.ok ? r.json() : {}).then(info => {
    const c = (info && info.privacy_contact) || '';
    if (!c) return;
    const line = document.getElementById('contact-line');
    const a = document.createElement('a');
    a.href = c.includes('@') ? 'mailto:' + c : c;
    a.textContent = c;
    line.append(' ', 'Contact: ', a, '.');
}).catch(() => {});
