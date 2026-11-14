// A short synchronous hash for change detection (not for security): the same in the browser and in Node.
// cyrb53 is 53-bit; it runs twice with different seeds and yields 12 hex characters.

function cyrb53(text, seed) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function digest(text) {
    const a = cyrb53(text, 0).toString(16).padStart(14, '0');
    const b = cyrb53(text, 7).toString(16).padStart(14, '0');
    return (a.slice(-6) + b.slice(-6));
}

// Typographic apostrophes and non-breaking spaces (NBSP, narrow NBSP) with their plain counterparts.
const PLAIN = { '\u2019': "'", '\u02bc': "'", '\u2018': "'", '\u00a0': ' ', '\u202f': ' ' };

// The text a hash is taken from: wrapping, line endings, apostrophe variants and NBSP do not count.
export function norm(text) {
    return text
        .normalize('NFC')
        .replace(/[\u2019\u02bc\u2018\u00a0\u202f]/g, (ch) => PLAIN[ch])
        .split(/\s+/)
        .filter(Boolean)
        .join(' ');
}
