// Where the viewer sends a batch: to the session that opened it (`?session=` from `specview.mjs url`) while that
// session is alive and works in the feature's checkout; otherwise to the first live session of that checkout.
// The other sessions of the checkout are offered as alternatives.
const inside = (cwd, base) => !!base && (cwd === base || cwd.startsWith(`${base}/`));

export function pickSessions(sessions, { base, preferred }) {
    const here = sessions.filter((s) => inside(s.cwd, base));
    const target = here.find((s) => s.id === preferred) ?? here[0] ?? null;
    return { target, others: here.filter((s) => s !== target) };
}
