// Dokumentasi OpenAPI 3.1 yang dibangkitkan dari router Express yang benar-benar dipasang.
// Path, method, parameter, dan body diambil dari middleware validasi Joi (validate.js menempelkan skemanya),
// jadi dokumentasi tidak bisa tertinggal dari kode. Yang ditulis tangan hanya ringkasan dan kelompok tiap route.
// Disajikan di GET /api/v1/openapi.json dan Swagger UI di /api/v1/docs (src/app.js).
import { SESSION_COOKIE } from '../utils/session.js';

// Ringkasan per route. Route yang terpasang tetapi tidak ada di sini tetap terdokumentasi (tanpa ringkasan),
// dan test/openapi.test.js gagal supaya penambah route ikut menulis ringkasannya.
export const ROUTE_META = {
    'GET /public/business-profile': ['Katalog publik', 'Profil usaha dan kontak WhatsApp publik dari konfigurasi server (§2)'],
    'GET /public/products': ['Katalog publik', 'Daftar produk yang tampil di katalog (§2)'],
    'GET /public/products/{id}': ['Katalog publik', 'Detail produk katalog (§2)'],
    'POST /auth/login': ['Autentikasi', 'Login pengelola; sesi disimpan di cookie (§2)'],
    'GET /auth/me': ['Autentikasi', 'Pengguna yang sedang login'],
    'POST /auth/logout': ['Autentikasi', 'Akhiri sesi'],
    'GET /dashboard/overview': ['Dashboard', 'Ringkasan dashboard: stok, penjualan, laba (§3)'],
    'GET /product-categories': ['Produk', 'Daftar kategori produk'],
    'POST /product-categories': ['Produk', 'Tambah kategori'],
    'PATCH /product-categories/{name}': ['Produk', 'Ubah nama kategori'],
    'DELETE /product-categories/{name}': ['Produk', 'Hapus kategori yang tidak dipakai'],
    'GET /product-units': ['Produk', 'Daftar satuan'],
    'POST /product-units': ['Produk', 'Tambah satuan'],
    'PATCH /product-units/{name}': ['Produk', 'Ubah nama satuan'],
    'DELETE /product-units/{name}': ['Produk', 'Hapus satuan yang tidak dipakai'],
    'POST /products/{id}/stock-adjustments': ['Stok', 'Penyesuaian stok hasil hitung fisik (§3)'],
    'GET /products': ['Produk', 'Daftar produk dengan stok, aktif atau arsip lewat status (§3)'],
    'POST /products/photo-uploads': ['Produk', 'Unggah foto produk (multipart/form-data, field "photo")'],
    'POST /products': ['Produk', 'Tambah produk (§3)'],
    'GET /products/{id}': ['Produk', 'Detail produk'],
    'PATCH /products/{id}': ['Produk', 'Ubah produk'],
    'POST /products/{id}/archive': ['Produk', 'Arsipkan produk tanpa menghapus riwayat; aman diulang (§3)'],
    'POST /products/{id}/restore': ['Produk', 'Aktifkan kembali produk arsip; aman diulang (§3)'],
    'GET /products/{id}/stock-movements': ['Stok', 'Riwayat pergerakan stok produk'],
    'POST /stock-in': ['Stok', 'Catat satu penerimaan dari pabrik berisi satu atau beberapa produk, atomik (§5)'],
    'GET /uploads/products/{file}': ['Produk', 'Berkas foto produk'],
    'GET /partners': ['Mitra', 'Daftar mitra (§4)'],
    'POST /partners': ['Mitra', 'Tambah mitra'],
    'GET /partners/{id}': ['Mitra', 'Detail mitra'],
    'PATCH /partners/{id}': ['Mitra', 'Ubah mitra'],
    'GET /partners/{id}/price-references': ['Mitra', 'Harga acuan per produk untuk mitra'],
    'PATCH /partners/{id}/price-references': ['Mitra', 'Ubah harga acuan mitra'],
    'POST /sales/calculate-preview': ['Penjualan', 'Hitung pratinjau penjualan sebelum disimpan (§6)'],
    'POST /sales': ['Penjualan', 'Simpan penjualan dari pratinjau (§6)'],
    'GET /transactions': ['Riwayat & Koreksi', 'Daftar riwayat transaksi dengan filter & paginasi (§7)'],
    'GET /transactions/{id}': ['Riwayat & Koreksi', 'Detail transaksi (§7)'],
    'POST /transactions/{id}/corrections/dry-run': ['Riwayat & Koreksi', 'Pratinjau koreksi jumlah transaksi (§8)'],
    'POST /transactions/{id}/corrections/commit': ['Riwayat & Koreksi', 'Simpan koreksi jumlah transaksi (§8)'],
    'GET /reports/sales-summary': ['Rekap', 'Rekap penjualan dan laba per periode (§9)'],
    'GET /analytics/trends-forecast': ['Analitik', 'Tren omzet dan perkiraan minggu/bulan berikutnya (§9)'],
    'POST /webhooks/whatsapp': ['Bot', 'Webhook WhatsApp (Kapso); bertanda tangan, whitelist nomor pemilik (§12)'],
    'POST /webhooks/waha': ['Bot', 'Webhook WAHA (jalur produksi); header X-Webhook-Hmac (HMAC-SHA512) dan whitelist nomor pemilik (§12)'],
    'POST /webhooks/telegram': ['Bot', 'Webhook Telegram; header X-Telegram-Bot-Api-Secret-Token dan whitelist chat (§12)'],
};

const PROBLEM = {
    type: 'object',
    description: 'application/problem+json (RFC 9457), kontrak §1',
    properties: {
        type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' },
        detail: { type: 'string' }, code: { type: 'string' },
        errors: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, message: { type: 'string' } } } },
    },
};

// Joi describe() -> JSON Schema (subset yang dipakai skema route: string, number, boolean, array, object, any).
export function joiToJsonSchema(desc) {
    if (!desc) return {};
    const flags = desc.flags ?? {};
    const rules = desc.rules ?? [];
    const rule = (name) => rules.find((r) => r.name === name);
    let schema;
    switch (desc.type) {
        case 'string': {
            schema = { type: 'string' };
            if (rule('min')) schema.minLength = rule('min').args.limit;
            if (rule('max')) schema.maxLength = rule('max').args.limit;
            if (rule('guid')) schema.format = 'uuid';
            if (rule('pattern')) schema.pattern = String(rule('pattern').args.regex).replace(/^\/(.*)\/[a-z]*$/, '$1');
            break;
        }
        case 'number': {
            schema = { type: rule('integer') ? 'integer' : 'number' };
            if (rule('min')) schema.minimum = rule('min').args.limit;
            if (rule('max')) schema.maximum = rule('max').args.limit;
            break;
        }
        case 'boolean': schema = { type: 'boolean' }; break;
        case 'date': schema = { type: 'string', format: 'date' }; break;
        case 'array': {
            schema = { type: 'array', items: joiToJsonSchema(desc.items?.[0]) };
            if (rule('min')) schema.minItems = rule('min').args.limit;
            if (rule('max')) schema.maxItems = rule('max').args.limit;
            break;
        }
        case 'object': {
            schema = { type: 'object', properties: {} };
            const required = [];
            for (const [key, child] of Object.entries(desc.keys ?? {})) {
                schema.properties[key] = joiToJsonSchema(child);
                if (child.flags?.presence === 'required') required.push(key);
            }
            if (required.length) schema.required = required;
            break;
        }
        default: {
            // Field bersyarat (.when): tampilkan cabang yang mungkin, lengkap dengan syaratnya.
            const branches = [];
            const notes = [];
            for (const w of desc.whens ?? []) {
                const field = w.ref?.path?.join('.');
                const value = (w.is?.allow ?? []).filter((v) => typeof v !== 'object').join('/');
                for (const [branch, label] of [[w.then, `bila ${field} = ${value}`], [w.otherwise, 'selain itu']]) {
                    if (!branch) continue;
                    const presence = branch.flags?.presence;
                    if (presence === 'forbidden') { notes.push(`${label}: tidak boleh diisi`); continue; }
                    branches.push(joiToJsonSchema(branch));
                    notes.push(`${label}: ${presence === 'required' ? 'wajib' : 'opsional'}`);
                }
            }
            schema = branches.length === 1 ? branches[0] : branches.length ? { anyOf: branches } : {};
            if (notes.length) schema.description = notes.join('; ');
        }
    }
    const allowed = (desc.allow ?? []).filter((v) => typeof v !== 'object' || v === null);
    if (flags.only && allowed.length) {
        schema.enum = allowed;
    } else if (allowed.includes(null)) {
        schema.type = [schema.type ?? 'string', 'null'].flat();
    }
    if (flags.default !== undefined && typeof flags.default !== 'function') schema.default = flags.default;
    if (flags.description) schema.description = flags.description;
    return schema;
}

const toOpenApiPath = (path) => path.replace(/:([A-Za-z_]+)/g, '{$1}');

function parametersFrom(where, joiSchema) {
    const desc = joiSchema.describe();
    return Object.entries(desc.keys ?? {}).map(([name, child]) => ({
        name,
        in: where,
        required: where === 'path' || child.flags?.presence === 'required',
        schema: joiToJsonSchema(child),
    }));
}

export function buildOpenApi(router, { serverUrl = '/api/v1' } = {}) {
    const paths = {};
    const undocumented = [];
    for (const layer of router.stack) {
        if (!layer.route) continue;
        const path = toOpenApiPath(layer.route.path);
        for (const method of Object.keys(layer.route.methods)) {
            const key = `${method.toUpperCase()} ${path}`;
            const [tag, summary] = ROUTE_META[key] ?? ['Lainnya', undefined];
            if (!ROUTE_META[key]) undocumented.push(key);
            const op = { tags: [tag], summary, parameters: [], responses: {} };
            let auth = false;
            for (const handler of layer.route.stack.map((s) => s.handle)) {
                const meta = handler.openapi;
                if (!meta) continue;
                if (meta.auth) auth = true;
                if (meta.idempotency) {
                    op.parameters.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', format: 'uuid' },
                        description: 'UUID baru per aksi simpan; kirim ulang key yang sama bila koneksi putus (§1).' });
                }
                if (meta.in === 'query' || meta.in === 'path') op.parameters.push(...parametersFrom(meta.in, meta.schema));
                if (meta.in === 'body') {
                    op.requestBody = { required: true, content: { 'application/json': { schema: joiToJsonSchema(meta.schema.describe()) } } };
                }
            }
            // Parameter path yang tidak divalidasi Joi tetap harus tercantum.
            for (const [, name] of path.matchAll(/\{([^}]+)\}/g)) {
                if (!op.parameters.some((p) => p.in === 'path' && p.name === name)) {
                    op.parameters.push({ name, in: 'path', required: true, schema: { type: 'string' } });
                }
            }
            if (path === '/webhooks/telegram') {
                op.parameters.push({ name: 'X-Telegram-Bot-Api-Secret-Token', in: 'header', required: true, schema: { type: 'string' } });
            }
            if (path === '/webhooks/waha') {
                op.parameters.push({ name: 'X-Webhook-Hmac', in: 'header', required: true, schema: { type: 'string' } });
            }
            if (auth) op.security = [{ session: [] }];
            op.responses['200'] = { description: 'Berhasil (201 untuk pembuatan data). Bentuk data lengkap: docs/kontrak-api.md.' };
            const problem = (description) => ({ description, content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } });
            if (auth) op.responses['401'] = problem('AUTH_REQUIRED: belum login atau sesi kedaluwarsa');
            if (op.parameters.length || op.requestBody) op.responses['422'] = problem('VALIDATION_ERROR: isian tidak valid');
            if (!op.parameters.length) delete op.parameters;
            (paths[path] ??= {})[method] = op;
        }
    }
    return {
        spec: {
            openapi: '3.1.0',
            info: {
                title: 'Sony Snack API',
                version: '1.0.0',
                description: 'REST API dashboard pengelola, katalog publik, dan gerbang bot Sony Snack. '
                    + 'Kontrak lengkap: docs/kontrak-api.md. Untuk mencoba route privat: jalankan POST /auth/login '
                    + 'dulu dari halaman ini, cookie sesi dipakai otomatis untuk permintaan berikutnya. '
                    + 'Layanan AI (FastAPI, model peramalan) punya Swagger sendiri di /docs milik apps/ai-service.',
            },
            servers: [{ url: serverUrl }],
            components: {
                schemas: { Problem: PROBLEM },
                securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE, description: 'Cookie sesi dari POST /auth/login' } },
            },
            paths,
        },
        undocumented,
    };
}
