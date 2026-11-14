// The specview → Claude Code session bridge. The feature page (the local server on 127.0.0.1) puts a batch of
// notes into an outbox addressed to a chosen session; that session checks in with the server every few seconds
// and collects its batches. Each one becomes the apply command, which runs as soon as the session is idle.
// When the server is not running the bridge stays silent.
import type { Register } from 'claude-code'

// The port is the specview default; change it here if the project sets another one in specview-config.yml.
const BASE = 'http://127.0.0.1:8767'
const EVERY_MS = 3000
const json = { 'content-type': 'application/json' }

type OutboxItem = { feature: string; batch: string; text: string }

export const register: Register = (on) => {
    on('session.start', async ($, e, next) => {
        const result = await next(e)
        // No isInteractive check: a session hosted by the desktop app is reported as non-interactive. A headless
        // run registers too, but the server forgets it 20 seconds after it ends.
        const id = await $.session.id()
        const cwd = await $.session.cwd()
        const title = cwd.split('/').filter(Boolean).pop() ?? cwd
        let busy = false
        $.clock.every(EVERY_MS, async () => {
            if (busy) return
            busy = true
            try {
                await $.http.fetch(`${BASE}/api/sessions`, { method: 'POST', headers: json, body: JSON.stringify({ id, cwd, title }) })
                const res = await $.http.fetch(`${BASE}/api/outbox?session=${encodeURIComponent(id)}`)
                if (!res.ok) return
                const items = JSON.parse(res.text) as OutboxItem[]
                for (const item of items) {
                    // Acknowledge first: the batch is not delivered twice if the session reloads the bridge mid-way.
                    await $.http.fetch(`${BASE}/api/outbox/ack`, { method: 'POST', headers: json, body: JSON.stringify({ feature: item.feature, batch: item.batch, session: id }) })
                    // The batch text is `/speckit-specview-apply <feature> <batch> — …`: a slash command, so it
                    // goes through command.run rather than being submitted as a prompt.
                    const [name, ...rest] = item.text.replace(/^\//, '').split(' ')
                    void $.command.run({ command: name, args: rest.join(' ') }).catch(() => $.ui.toast(`specview: this session has no /${name} command — use "Copy prompt" in the viewer instead`))
                    void $.ui.toast(`specview: batch ${item.batch} starts as soon as the session is idle`)
                }
            } catch {
                // The viewer's server is not running or is restarting — try again on the next tick.
            } finally {
                busy = false
            }
        })
        return result
    })
}
