import bcrypt from 'bcryptjs';
import { HttpException } from '../exceptions/http-exception.js';
import {
    newSessionToken, hashSessionToken, sessionCookie,
    clearedSessionCookie, readSessionToken,
} from '../utils/session.js';

// Pembatas percobaan login berulang (dalam proses). Satu proses server per deployment.
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();

function prune(key) {
    const now = Date.now();
    const times = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS);
    if (times.length) failures.set(key, times);
    else failures.delete(key);
    return times;
}
function isBlocked(key) { return prune(key).length >= MAX_ATTEMPTS; }
function registerFailure(key) {
    const times = prune(key);
    times.push(Date.now());
    failures.set(key, times);
    if (failures.size > 1000) for (const k of failures.keys()) prune(k);
}
const rateKey = (req, username) => `${req.ip}::${username}`;

function identity(user) {
    return { id: user.id, username: user.username, name: user.name, role: user.role };
}

export function createAuthController({ prisma }) {
    return {
        async login(req, res, next) {
            try {
                const { username, password } = req.validatedBody;
                const key = rateKey(req, username);
                if (isBlocked(key)) {
                    throw new HttpException({
                        status: 429, title: 'Too Many Requests',
                        code: 'RATE_LIMITED',
                        detail: 'Terlalu banyak percobaan login. Coba lagi beberapa saat.',
                    });
                }
                const user = await prisma.user.findUnique({ where: { username } });
                const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
                if (!user || !valid) {
                    registerFailure(key);
                    throw new HttpException({
                        status: 401, title: 'Unauthorized',
                        code: 'INVALID_CREDENTIALS',
                        detail: 'Username atau kata sandi salah.',
                    });
                }
                failures.delete(key);
                const token = newSessionToken();
                await prisma.authSession.create({
                    data: {
                        userId: user.id,
                        tokenHash: hashSessionToken(token),
                        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                    },
                });
                res.set('Set-Cookie', sessionCookie(token));
                return res.status(200).json(identity(user));
            } catch (err) {
                return next(err);
            }
        },

        async me(req, res) {
            return res.status(200).json(identity(req.user));
        },

        async logout(req, res, next) {
            try {
                const token = readSessionToken(req);
                if (token) {
                    // Sesi yang sudah kedaluwarsa tetap boleh dibersihkan dari browser.
                    await prisma.authSession.updateMany({
                        where: { tokenHash: hashSessionToken(token), revokedAt: null },
                        data: { revokedAt: new Date() },
                    });
                }
                res.set('Set-Cookie', clearedSessionCookie());
                return res.status(204).end();
            } catch (err) {
                return next(err);
            }
        },
    };
}