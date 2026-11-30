import { createSession } from './session.js';

const frame = document.querySelector('#viewer');
const status = document.querySelector('#status');
const log = document.querySelector('#messages');
const conversation = document.querySelector('.conversation');
const form = document.querySelector('.composer');
const prompt = document.querySelector('#prompt');

function show(pane) {
    document.body.dataset.pane = pane;
    for (const button of document.querySelectorAll('[data-open]')) {
        button.setAttribute('aria-pressed', button.dataset.open === pane);
    }
}
for (const button of document.querySelectorAll('[data-open]')) {
    button.addEventListener('click', () => show(button.dataset.open));
}
conversation.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    show('viewer');
    if (link.hash === location.hash) window.dispatchEvent(new Event('hashchange'));
});

function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
}

function appendMessage(message) {
    const article = element('article');
    article.className = 'message' + (message.by === 'agent' ? ' assistant' : '');
    article.append(element('h2', message.by === 'agent' ? 'Claude' : 'You'), element('p', message.text));
    if (message.prompt) {
        const details = element('details');
        details.className = 'batch';
        details.append(element('summary', message.batch + ' · Full prompt'), element('pre', message.prompt));
        article.append(details);
    }
    for (const [label, href] of message.links || []) {
        const link = element('a', label + ' ↗');
        link.href = href;
        link.className = 'action-link';
        article.append(link);
    }
    log.append(article);
}

async function openWorkspace() {
    const response = await fetch('./feature.json');
    if (!response.ok) throw new Error('Could not load the demo documents.');
    const seed = await response.json();
    const storageKey = 'specview:pages:v1:' + location.pathname + ':' + seed.docs.map((d) => d.hash).join('.');
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(storageKey)); } catch { /* start a fresh session */ }
    const session = createSession(seed, saved, (data) => {
        try { sessionStorage.setItem(storageKey, JSON.stringify(data)); } catch { /* keep working in memory */ }
    });
    function renderChat(scroll) {
        for (const message of session.messages.slice(log.childElementCount)) appendMessage(message);
        if (scroll) conversation.scrollTop = conversation.scrollHeight;
    }
    function delivered() {
        if (matchMedia('(max-width: 760px)').matches) show('chat');
        renderChat(true);
    }
    window.demoWorkspace = { session, delivered };
    renderChat(!!session.messages.length);
    frame.addEventListener('load', () => { status.hidden = true; });
    frame.src = './viewer.html';

    document.querySelector('#restart').addEventListener('click', () => {
        try { sessionStorage.removeItem(storageKey); } catch { /* memory-only session */ }
        history.replaceState(null, '', location.pathname + location.search);
        location.reload();
    });
    const submit = form.querySelector('button');
    prompt.addEventListener('input', () => { submit.disabled = !prompt.value.trim(); });
    prompt.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (prompt.value.trim()) form.requestSubmit();
        }
    });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = prompt.value.trim();
        if (!text) return;
        session.chat(text);
        prompt.value = '';
        submit.disabled = true;
        renderChat(true);
        window.dispatchEvent(new Event('demo-refresh'));
    });
}

openWorkspace().catch((error) => { status.textContent = error.message; frame.hidden = true; });
