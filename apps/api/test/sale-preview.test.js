// Membuktikan token pratinjau penjualan FS-06 (kontrak §6): terikat admin, berlaku 10 menit, bisa dihapus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSalePreviewStore, PREVIEW_TTL_MS } from '../src/utils/sale-preview.js';

test('token terikat admin, kedaluwarsa setelah 10 menit, dan bisa dihapus', () => {
    let clock = 1_000_000;
    const store = createSalePreviewStore({ now: () => clock });
    const { token, expiresAt } = store.issue({ adminId: 'a', draftHash: 'd', impactHash: 'i' });
    assert.match(token, /^[0-9a-f-]{36}$/);
    assert.equal(expiresAt.getTime(), clock + PREVIEW_TTL_MS);
    assert.equal(store.find(token, 'a').draftHash, 'd');
    assert.equal(store.find(token, 'b'), null);
    clock += PREVIEW_TTL_MS - 1;
    assert.ok(store.find(token, 'a'));
    clock += 1;
    assert.equal(store.find(token, 'a'), null);
    const second = store.issue({ adminId: 'a', draftHash: 'd', impactHash: 'i' });
    assert.ok(store.find(second.token, 'a'));
    store.remove(second.token);
    assert.equal(store.find(second.token, 'a'), null);
});
