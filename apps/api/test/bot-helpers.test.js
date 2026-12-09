// Tes murni (tanpa database) untuk pembantu bot FS-08: UUIDv5 kunci idempotensi dari message_id,
// deteksi tanggal selain business_date, dan pembacaan WHATSAPP_OWNER_NUMBERS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Joi from 'joi';
import { messageIdempotencyKey, uuidv5 } from '../src/bot/idempotency-key.js';
import { mentionsOtherDate } from '../src/bot/date-mention.js';
import { loadBotConfig } from '../src/bot/config.js';
test('uuidv5 sama dengan vektor uuid5 Python dan kunci pesan deterministik serta sah', () => {
    assert.equal(uuidv5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'python.org'), '886313e1-3b8a-5372-9b90-0c9aee199e5d');
    const a = messageIdempotencyKey('wamid.satu');
    assert.equal(a, messageIdempotencyKey('wamid.satu'));
    assert.notEqual(a, messageIdempotencyKey('wamid.dua'));
    assert.equal(a[14], '5');
    assert.equal(Joi.string().guid().validate(a).error, undefined);
});
test('mentionsOtherDate menandai tanggal selain business_date', () => {
    const today = '2026-12-10';
    for (const text of ['kemarin masuk 20 bal basreng', 'masuk 20 bal tgl 3', '1/1/2020 masuk 5 bal', 'masuk 5 mei',
        'masuk 20 bal 2026-12-09', '31/2 masuk 3 bal']) {
        assert.equal(mentionsOtherDate(text, today), true, text);
    }
    for (const text of ['masuk 20 bal basreng dari pabrik', 'hari ini masuk 20 bal', 'masuk 20 bal 2026-12-10',
        'masuk 20 bal 10/12', 'tgl 10 masuk 20 bal', '10 desember 2026 masuk 5 bal']) {
        assert.equal(mentionsOtherDate(text, today), false, text);
    }
});
test('loadBotConfig membaca nomor dengan pemetaan username opsional dan kunci internal', () => {
    const config = loadBotConfig({ WHATSAPP_OWNER_NUMBERS: '+62 800-0000-0001:admin, 6280000000002' });
    assert.deepEqual([...config.ownerNumbers], ['6280000000001', '6280000000002']);
    assert.deepEqual([...config.ownerUsers], [['6280000000001', 'admin']]);
    const empty = loadBotConfig({});
    assert.equal(empty.ownerNumbers.size, 0);
    assert.equal(empty.ownerUsers.size, 0);
    assert.equal(empty.aiInternalKey, '');
    assert.equal(loadBotConfig({ AI_SERVICE_INTERNAL_KEY: 'x' }).aiInternalKey, 'x');
});
