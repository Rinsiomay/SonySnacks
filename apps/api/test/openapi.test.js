// Dokumentasi OpenAPI dibangkitkan dari router yang dipasang; tes ini menjaga supaya tetap lengkap.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import Joi from 'joi';
import { createApp } from '../src/app.js';
import { createApiRouter } from '../src/routes/api.js';
import { buildOpenApi, joiToJsonSchema } from '../src/docs/openapi.js';

// Tidak menyentuh database: pembangkit hanya membaca struktur router.
const router = createApiRouter({ prisma: {}, bot: undefined, salePreviews: undefined });
const { spec, undocumented } = buildOpenApi(router);

let server;
let base;
before(async () => {
    server = createApp({ prisma: {} }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(() => server.close());

test('setiap route yang terpasang ada di spesifikasi dan punya ringkasan', () => {
    const mounted = router.stack.filter((l) => l.route)
        .flatMap((l) => Object.keys(l.route.methods).map((m) => `${m.toUpperCase()} ${l.route.path.replace(/:([A-Za-z_]+)/g, '{$1}')}`));
    const documented = Object.entries(spec.paths).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${p}`));
    assert.deepEqual(documented.sort(), mounted.sort());
    assert.deepEqual(undocumented, [], `route baru tanpa ringkasan di ROUTE_META: ${undocumented.join(', ')}`);
});

test('body, parameter, auth, dan Idempotency-Key diambil dari middleware sebenarnya', () => {
    const login = spec.paths['/auth/login'].post;
    assert.deepEqual(login.requestBody.content['application/json'].schema.required.sort(), ['password', 'username']);
    assert.equal(login.security, undefined);

    const sales = spec.paths['/sales'].post;
    assert.deepEqual(sales.security, [{ session: [] }]);
    assert.ok(sales.parameters.some((p) => p.in === 'header' && p.name === 'Idempotency-Key' && p.required));

    // Barang masuk batch (kontrak §5): items[] wajib, bentuk singular lama tidak terdokumentasi lagi.
    const stockIn = spec.paths['/stock-in'].post.requestBody.content['application/json'].schema;
    assert.deepEqual(Object.keys(stockIn.properties).sort(), ['items', 'note', 'transaction_date']);
    assert.deepEqual(stockIn.required.sort(), ['items', 'transaction_date']);
    assert.equal(stockIn.properties.items.minItems, 1);
    assert.deepEqual(stockIn.properties.items.items.required.sort(), ['product_id', 'quantity']);

    const product = spec.paths['/products/{id}'].get;
    assert.ok(product.parameters.some((p) => p.in === 'path' && p.name === 'id' && p.required));

    const status = spec.paths['/products'].get.parameters.find((p) => p.name === 'status');
    assert.deepEqual(status, {
        name: 'status', in: 'query', required: false,
        schema: { type: 'string', enum: ['active', 'archived'], default: 'active' },
    });
    for (const action of ['archive', 'restore']) {
        const op = spec.paths[`/products/{id}/${action}`].post;
        assert.deepEqual(op.security, [{ session: [] }]);
        assert.deepEqual(op.parameters.map((p) => p.name), ['id']);
        assert.equal(op.requestBody, undefined);
    }
    assert.equal(spec.paths['/products/{id}'].delete, undefined);

    const trends = spec.paths['/analytics/trends-forecast'].get.parameters.map((p) => p.name);
    for (const name of ['from', 'to', 'group_by']) assert.ok(trends.includes(name), name);

    const telegram = spec.paths['/webhooks/telegram'].post;
    assert.ok(telegram.parameters.some((p) => p.name === 'X-Telegram-Bot-Api-Secret-Token'));
    const waha = spec.paths['/webhooks/waha'].post;
    assert.ok(waha.parameters.some((p) => p.name === 'X-Webhook-Hmac'));
});

test('konversi Joi ke JSON Schema', () => {
    const s = joiToJsonSchema(Joi.object({
        a: Joi.string().trim().min(1).max(10).required(),
        b: Joi.number().integer().min(0).allow(null),
        c: Joi.string().valid('day', 'week').default('day'),
        d: Joi.array().items(Joi.string().guid()).min(1),
    }).describe());
    assert.deepEqual(s.required, ['a']);
    assert.deepEqual(s.properties.a, { type: 'string', minLength: 1, maxLength: 10 });
    assert.deepEqual(s.properties.b, { type: ['integer', 'null'], minimum: 0 });
    assert.deepEqual(s.properties.c, { type: 'string', enum: ['day', 'week'], default: 'day' });
    assert.deepEqual(s.properties.d, { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1 });
});

test('Swagger UI dan openapi.json tersaji', async () => {
    const json = await fetch(`${base}/openapi.json`);
    assert.equal(json.status, 200);
    assert.equal((await json.json()).openapi, '3.1.0');
    const ui = await fetch(`${base}/docs/`);
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /swagger-ui/i);
});
