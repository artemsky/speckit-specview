// The loopback server and live agent sessions used by the installed extension.
async function request(url, body) {
    const response = await fetch(url, body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || response.statusText), { problems: result.problems });
    return result;
}

export const serverSource = {
    features: () => request('/api/features'),
    featureData: ({ feature, wt }) => request(`/api/feature/${encodeURIComponent(feature)}?wt=${encodeURIComponent(wt)}`),
    update: (feature, ops) => request(`/api/state/${encodeURIComponent(feature)}/ops`, { ops }),
    send: ({ feature, wt }, session) => request(`/api/send/${encodeURIComponent(feature)}`, { wt, session }),
    reset: (feature) => request(`/api/reset/${encodeURIComponent(feature)}`, {}),
    subscribe({ feature, wt }, reload, setSessions) {
        let timer;
        const events = new EventSource(`/api/events?feature=${encodeURIComponent(feature)}&wt=${encodeURIComponent(wt)}`);
        events.addEventListener('change', () => {
            clearTimeout(timer);
            timer = setTimeout(reload, 250);
        });
        async function poll() {
            if (document.visibilityState !== 'visible') return;
            try { setSessions(await request('/api/sessions')); } catch { /* retry next poll */ }
        }
        poll();
        setInterval(poll, 10_000);
    },
};
