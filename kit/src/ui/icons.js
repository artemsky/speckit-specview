// Interface icons: inline SVG in an outline style (no emoji).
const PATHS = {
    comment: '<path d="M4 5h16v11H9l-5 4z"/>',
    question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
    replace: '<path d="M4 8h12l-3-3M20 16H8l3 3"/>',
    insert: '<path d="M12 5v14M5 12h14"/>',
    delete: '<path d="M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12"/>',
    check: '<path d="M5 12l4 4 10-10"/>',
    flag: '<path d="M5 21V4h11l-1.5 4L16 12H5"/>',
    send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    focus: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    diff: '<path d="M8 4v12M4 8h8M16 20V8M12 16h8"/>',
    doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    width: '<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    spark: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
};

export const icon = (name, label = '') =>
    `<svg class="sv-icon" viewBox="0 0 24 24"${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'}>${PATHS[name] || ''}</svg>`;
