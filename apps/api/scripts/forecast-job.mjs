// Job perkiraan omzet. Sekali jalan:
//   node --env-file=.env scripts/forecast-job.mjs [--as-of YYYY-MM-DD] [--model hybrid|sarimax]
// Terus-menerus (dipakai service forecast-job di deploy/compose.yml dan deploy/compose.gcp.yml): jalan saat start lalu setiap hari
// pukul FORECAST_JOB_HOUR WIB (bawaan 02):
//   node scripts/forecast-job.mjs --daily
import { createPrisma } from '../src/db.js';
import { loadBotConfig } from '../src/bot/config.js';
import { createAiServiceClient } from '../src/clients/ai-service.js';
import { refreshForecasts } from '../src/forecast/refresh.js';

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const config = loadBotConfig();
const ai = createAiServiceClient({ baseURL: config.aiServiceUrl, timeout: config.aiTimeoutMs, internalKey: config.aiInternalKey });

async function runOnce() {
    const prisma = createPrisma();
    const started = Date.now();
    try {
        const r = await refreshForecasts(prisma, ai, { asOf: arg('--as-of'), model: arg('--model') ?? 'hybrid' });
        console.info(JSON.stringify({
            event: 'forecast_refresh', outcome: 'ok', as_of: r.asOf, observed_days: r.observedDays, ms: Date.now() - started,
            forecasts: r.written.map((w) => ({ horizon: w.horizon, status: w.status, revenue: w.revenue === null ? null : String(w.revenue) })),
        }));
        if (!args.includes('--daily')) console.log(r.guidance);
    } catch (err) {
        console.error(JSON.stringify({ event: 'forecast_refresh', outcome: 'error', error: err.message, ms: Date.now() - started }));
        if (!args.includes('--daily')) process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

// Milidetik sampai jam H berikutnya di Asia/Jakarta (UTC+7, tanpa musim panas).
function msUntilNextRun(hour) {
    const now = new Date();
    const next = new Date(now);
    next.setUTCHours((hour - 7 + 24) % 24, 0, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    return next - now;
}

await runOnce();
if (args.includes('--daily')) {
    // Kosong dianggap bawaan 2, bukan jam 0 (Number("") === 0).
    const hour = Number(process.env.FORECAST_JOB_HOUR || 2);
    for (;;) {
        await new Promise((r) => setTimeout(r, msUntilNextRun(hour)));
        await runOnce();
    }
}
