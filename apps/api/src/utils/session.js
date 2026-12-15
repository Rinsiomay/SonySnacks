import { createHash, randomBytes } from 'node:crypto';

export const SESSION_COOKIE = 'sonysnacks_session';
export const SESSION_MAX_AGE_SECONDS = 24 * 60 * 60;

export function newSessionToken() {
    return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token) {
    return createHash('sha256').update(token).digest('hex');
}

export function parseCookies(header = '') {
    const result = {};
    for (const part of header.split(';')) {
        const index = part.indexOf('=');
        if (index === -1) continue;
        const name = part.slice(0, index).trim();
        const raw = part.slice(index + 1).trim();
        if (!name) continue;
        try { result[name]  = decodeURIComponent(raw); } catch { result[name] = raw; }
    }
    return result;
}

export function readSessionToken(req) {
    return parseCookies(req.headers.cookie)[SESSION_COOKIE] || null;
}

function sameSite() {
    const v = String(process.env.SESSION_COOKIE_SAMESITE || '').toLowerCase();
    return v === 'strict' ? 'Strict' : v === 'none' ? 'None' : 'Lax';
}
function secureFlag() {
    if (sameSite() === 'None') return true;
    return process.env.NODE_ENV === 'production' || process.env.SESSION_COOKIE_SECURE === 'true';
}

export function sessionCookie(token) {
    const parts = [
        `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
        'Path=/',
        `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
        'HttpOnly',
        `SameSite=${sameSite()}`,
    ];
    if (secureFlag()) parts.push('Secure');
    return parts.join(';');
}

export function clearedSessionCookie() {
    const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'Max-Age=0', 'HttpOnly', `SameSite=${sameSite()}`];
    if (secureFlag()) parts.push('Secure');
    return parts.join(';');
}