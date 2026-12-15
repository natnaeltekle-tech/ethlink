/** Only same-site paths, so a `next` parameter can't send users to another site. */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
    if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback
    // Browsers treat "\" like "/" and drop tabs/newlines, so "/\evil.com" or "/\t/evil.com" become "//evil.com".
    if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback
    return next.slice(0, 500)
}
