// The specview bridge: the session registers with the viewer's server, collects its batches from the outbox and
// starts a turn with each.
import { expect, mock, test } from 'claude-code/testing'

const SESSION = 'sess-1'
const CWD = '/repo/.claude/worktrees/feature-x'

type Call = { url: string; method: string; body: unknown }

function server(on: any, outbox: unknown[]) {
    const calls: Call[] = []
    on('http.fetch', (_$: unknown, e: { url: string; init?: { method?: string; body?: string } }) => {
        const call = { url: e.url, method: e.init?.method ?? 'GET', body: e.init?.body ? JSON.parse(e.init.body) : null }
        calls.push(call)
        const text = e.url.includes('/api/outbox?') ? JSON.stringify(outbox.splice(0)) : '{"ok":true}'
        return { value: { status: 200, ok: true, headers: {}, text } }
    })
    return calls
}

test('registers the session and turns a queued batch into a prompt of this session', async ($, on) => {
    const clock = mock.clock(on)
    const submitted: string[] = []
    on('session.start', (_$: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
    on('session.id', () => ({ value: SESSION }) as never)
    on('session.cwd', () => ({ value: CWD }) as never)
    on('ui.toast', () => ({ value: undefined }) as never)
    on('command.run', (_$, e) => {
        submitted.push(`/${e.command} ${e.args}`)
        return { value: { text: '' } } as never
    })
    const calls = server(on, [{ feature: '001-team-invites', batch: 'B-1', text: '/speckit-specview-apply 001-team-invites B-1 — 2 notes, 0 decisions on findings' }])
    await $.session.start({ cwd: CWD, surface: 'terminal', isInteractive: true } as never)
    await clock.advance(3000)
    expect(calls[0]).toEqual({ url: 'http://127.0.0.1:8767/api/sessions', method: 'POST', body: { id: SESSION, cwd: CWD, title: 'feature-x' } })
    expect(calls.some((c) => c.url === 'http://127.0.0.1:8767/api/outbox?session=sess-1')).toBe(true)
    expect(calls.find((c) => c.url.endsWith('/api/outbox/ack'))?.body).toEqual({ feature: '001-team-invites', batch: 'B-1', session: SESSION })
    expect(submitted).toEqual(['/speckit-specview-apply 001-team-invites B-1 — 2 notes, 0 decisions on findings'])
})

test('registers in a session the desktop app hosts, which the engine reports as not interactive', async ($, on) => {
    const clock = mock.clock(on)
    const calls = server(on, [])
    on('session.start', (_$: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
    on('session.id', () => ({ value: SESSION }) as never)
    on('session.cwd', () => ({ value: CWD }) as never)
    await $.session.start({ cwd: CWD, surface: null, isInteractive: false } as never)
    await clock.advance(3000)
    expect(calls[0]?.url).toBe('http://127.0.0.1:8767/api/sessions')
})
