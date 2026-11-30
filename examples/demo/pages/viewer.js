import { startViewer } from '../../../kit/src/ui/app.js';

if (!window.parent.demoWorkspace) {
    location.replace('./' + location.hash);
} else {
    const { session, delivered } = window.parent.demoWorkspace;
    startViewer({
        feature: session.feature,
        navigation: window.parent,
        featureData: () => session.payload(),
        // Alpine wraps note anchors in reactive proxies. Pass the same plain JSON as the HTTP client.
        update: (_, ops) => session.update(JSON.parse(JSON.stringify(ops))),
        send: (_, target) => {
            const receipt = session.send(!!target);
            if (target) delivered();
            return receipt;
        },
        subscribe: (_, reload, setSessions) => {
            setSessions([{ id: 'demo-session', cwd: '/demo', title: 'Claude Code demo' }]);
            window.parent.addEventListener('demo-refresh', () => reload());
        },
    });
}
