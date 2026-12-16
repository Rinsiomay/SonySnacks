import { HttpException } from '../exceptions/http-exception.js';
import { toYmd, parseYmd } from '../utils/business-date.js';
import { findReplay, hashRequest, lockIdempotencyKey, saveResult } from '../utils/idempotency.js';
import { calculateSale, calculateSaleLine } from '../utils/sale-calculation.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';

// Riwayat, detail, dan koreksi jumlah transaksi (FS-07, kontrak §7 & §8 / PRD FR-11, FR-12).

function unprocessable(code, detail, errors) {
    return new HttpException({ status: 422, title: 'Unprocessable Entity', code, detail, errors });
}

function conflict(code, detail, errors) {
    return new HttpException({ status: 409, title: 'Conflict', code, detail, errors });
}

function notFound(detail) {
    return new HttpException({ status: 404, title: 'Not Found', code: 'NOT_FOUND', detail });
}

function toIntBigInt(value) {
    const digits = String(value ?? '0').split('.')[0];
    return BigInt(digits || '0');
}

function toDiscount(type, value) {
    if (!type || value === null || value === undefined) return null;
    const str = String(value);
    return { type, value: type === 'rp' ? str.split('.')[0] : str };
}

function normalizeDiscount(discount) {
    if (!discount) return null;
    if (discount.type === 'rp' && toIntBigInt(discount.value) === 0n) return null;
    if (discount.type === 'persen' && Number(discount.value) === 0) return null;
    return {
        type: discount.type,
        value: discount.type === 'rp' ? String(discount.value).split('.')[0] : String(discount.value),
    };
}

function formatBuyer(tx) {
    if (tx.type !== 'penjualan') return null;
    if (tx.partnerId || tx.partnerName) {
        return {
            type: 'partner',
            partner_id: tx.partnerId ?? null,
            name: tx.partnerName ?? '',
        };
    }
    return {
        type: 'direct',
        partner_id: null,
        name: tx.buyerName ?? 'Pembeli langsung',
    };
}

function computeItemAmounts(item) {
    const qty = BigInt(item.quantity);
    const gross = BigInt(item.salePrice ?? 0) * qty;
    const itemDiscount = BigInt(item.discountAmount ?? 0);
    const allocatedTxDiscount = BigInt(item.allocatedTransactionDiscount ?? 0);
    const net = gross - itemDiscount - allocatedTxDiscount;
    const cost = BigInt(item.purchasePrice ?? 0) * qty;
    const profit = net - cost;
    return { gross, itemDiscount, allocatedTxDiscount, net, cost, profit };
}

function computeTxTotals(tx) {
    let gross = 0n;
    let itemDiscountTotal = 0n;
    let net = 0n;
    let cost = 0n;
    let profit = 0n;
    for (const item of tx.items) {
        const a = computeItemAmounts(item);
        gross += a.gross;
        itemDiscountTotal += a.itemDiscount;
        net += a.net;
        cost += a.cost;
        profit += a.profit;
    }
    return {
        gross_sales: gross.toString(),
        item_discount: itemDiscountTotal.toString(),
        after_item_discounts: (gross - itemDiscountTotal).toString(),
        transaction_discount: BigInt(tx.discountAmount ?? 0).toString(),
        net_sales: net.toString(),
        cost_of_goods: cost.toString(),
        profit: profit.toString(),
    };
}

function formatTransactionDetail(tx) {
    const isSale = tx.type === 'penjualan';
    const isAdjustment = tx.type === 'penyesuaian_stok';

    const items = tx.items.map((item) => {
        const movements = item.stockMovements ?? [];
        const originalMovement = movements.find((m) => m.correctionLogId === null) ?? movements[0] ?? null;
        const latestMovement = movements[movements.length - 1] ?? null;

        const base = {
            id: item.id,
            product_id: item.productId,
            name: item.productName ?? item.product?.name,
            sku: item.product?.sku,
            unit: item.unit ?? item.product?.unit,
            quantity: item.quantity,
            purchase_price: (item.purchasePrice ?? 0).toString(),
            stock_change: latestMovement
                ? { before: latestMovement.stockBefore, after: latestMovement.stockAfter }
                : null,
            original_stock_change: originalMovement
                ? { before: originalMovement.stockBefore, after: originalMovement.stockAfter }
                : null,
        };

        if (isSale) {
            const a = computeItemAmounts(item);
            return {
                ...base,
                sale_price: (item.salePrice ?? 0).toString(),
                price_source: item.priceSource ?? 'manual',
                discount: toDiscount(item.discountType, item.discountValue),
                gross_sales: a.gross.toString(),
                item_discount: a.itemDiscount.toString(),
                allocated_transaction_discount: a.allocatedTxDiscount.toString(),
                net_sales: a.net.toString(),
                cost_of_goods: a.cost.toString(),
                profit: a.profit.toString(),
            };
        }
        return base;
    });

    const detail = {
        id: tx.id,
        number: tx.number,
        type: tx.type,
        transaction_date: toYmd(tx.date),
        created_at: tx.createdAt.toISOString(),
        recorded_by: {
            id: tx.recorder?.id ?? tx.recordedBy,
            name: tx.recorder?.name ?? '',
        },
        revision: tx.revision,
        buyer: formatBuyer(tx),
        source: tx.type === 'barang_masuk' ? (tx.stockInSource ?? null) : null,
        channel: tx.channel ?? 'dashboard',
        note: tx.note ?? null,
        items,
        discount: isSale ? toDiscount(tx.discountType, tx.discountValue) : null,
        totals: isSale ? computeTxTotals(tx) : null,
    };

    if (isAdjustment) {
        detail.adjustment_reason = tx.adjustmentReason ?? null;
    }

    return detail;
}

function buildCorrectionPlan(tx, payload) {
    if (tx.type === 'penyesuaian_stok') {
        throw unprocessable('VALIDATION_ERROR', 'Penyesuaian stok tidak dapat dikoreksi.', [
            { path: '/id', message: 'Koreksi hanya berlaku untuk penjualan atau barang masuk.' },
        ]);
    }
    if (payload.revision !== tx.revision) {
        throw conflict('REVISION_CONFLICT', 'Revisi transaksi sudah berubah. Muat ulang transaksi sebelum mengoreksi.');
    }

    const itemById = new Map(tx.items.map((item) => [item.id, item]));
    const requestedItems = new Map();
    for (let i = 0; i < payload.items.length; i += 1) {
        const entry = payload.items[i];
        if (!itemById.has(entry.item_id)) {
            throw unprocessable('VALIDATION_ERROR', 'Item transaksi tidak ditemukan.', [
                { path: `/items/${i}/item_id`, message: 'Item tidak termasuk dalam transaksi ini.' },
            ]);
        }
        if (requestedItems.has(entry.item_id)) {
            throw unprocessable('VALIDATION_ERROR', 'Item transaksi ganda.', [
                { path: `/items/${i}/item_id`, message: 'item_id tidak boleh dikirim lebih dari sekali.' },
            ]);
        }
        requestedItems.set(entry.item_id, { ...entry, index: i });
    }

    const isSale = tx.type === 'penjualan';
    if (!isSale && payload.discount !== undefined) {
        throw unprocessable('VALIDATION_ERROR', 'Barang masuk tidak memiliki potongan transaksi.', [
            { path: '/discount', message: 'Potongan transaksi hanya berlaku untuk penjualan.' },
        ]);
    }

    const prevTxDiscount = normalizeDiscount(toDiscount(tx.discountType, tx.discountValue));
    const reqTxDiscount = payload.discount !== undefined ? normalizeDiscount(payload.discount) : prevTxDiscount;
    const hasTxDiscountChange = isSale && payload.discount !== undefined
        && JSON.stringify(reqTxDiscount) !== JSON.stringify(prevTxDiscount);

    const changes = [];
    const nextItems = tx.items.map((item) => {
        const reqItem = requestedItems.get(item.id);
        const qtyBefore = item.quantity;
        const qtyAfter = reqItem ? reqItem.quantity : qtyBefore;

        if (!isSale && reqItem?.discount !== undefined) {
            throw unprocessable('VALIDATION_ERROR', 'Barang masuk tidak memiliki potongan item.', [
                { path: `/items/${reqItem.index}/discount`, message: 'Potongan item hanya berlaku untuk penjualan.' },
            ]);
        }

        const prevItemDiscount = normalizeDiscount(toDiscount(item.discountType, item.discountValue));
        const itemDiscountAfter = reqItem?.discount !== undefined
            ? normalizeDiscount(reqItem.discount)
            : prevItemDiscount;

        const qtyChanged = qtyAfter !== qtyBefore;
        const discountChanged = reqItem?.discount !== undefined
            && JSON.stringify(itemDiscountAfter) !== JSON.stringify(prevItemDiscount);

        // Gerbang Q-03: penyesuaian potongan item hanya boleh dikirim bila potongan sebelumnya 'rp' melebihi basis baru.
        if (discountChanged) {
            const newItemGross = BigInt(item.salePrice ?? 0) * BigInt(qtyAfter);
            const prevExceedsNewBase = item.discountType === 'rp' && toIntBigInt(item.discountValue) > newItemGross;
            if (!prevExceedsNewBase) {
                throw unprocessable('DISCOUNT_NOT_ALLOWED', 'Penyesuaian potongan item tidak diizinkan.', [
                    { path: `/items/${reqItem.index}/discount`, message: 'Potongan item hanya dapat disesuaikan bila potongan sebelumnya melebihi basis baru.' },
                ]);
            }
        }

        if (qtyChanged || discountChanged) {
            const stockDelta = isSale ? (qtyBefore - qtyAfter) : (qtyAfter - qtyBefore);
            const stockBefore = item.product?.stock ?? 0;
            const stockAfter = stockBefore + stockDelta;
            if (stockAfter < 0) {
                throw conflict('STOCK_INSUFFICIENT', `Stok ${item.productName} tidak mencukupi untuk koreksi.`);
            }
            changes.push({
                item_id: item.id,
                product_id: item.productId,
                quantity_before: qtyBefore,
                quantity_after: qtyAfter,
                stock_delta: stockDelta,
                stock_before: stockBefore,
                stock_after: stockAfter,
                discount_after: itemDiscountAfter,
            });
        }

        return {
            item,
            qtyAfter,
            itemDiscountAfter,
            reqIndex: reqItem ? reqItem.index : null,
        };
    });

    if (changes.length === 0 && !hasTxDiscountChange) {
        throw unprocessable('NO_CHANGES', 'Tidak ada perubahan jumlah atau potongan pada koreksi.');
    }

    if (!isSale) {
        return {
            changes,
            totals_before: null,
            totals_after: null,
            items_before: null,
            items_after: null,
            txDiscountAfter: null,
        };
    }

    const lineErrors = [];
    const saleLines = nextItems.map(({ item, qtyAfter, itemDiscountAfter, reqIndex }, index) => {
        const line = calculateSaleLine({
            productId: item.productId,
            quantity: qtyAfter,
            salePrice: BigInt(item.salePrice ?? 0),
            purchasePrice: BigInt(item.purchasePrice ?? 0),
            discount: itemDiscountAfter,
            index: reqIndex ?? index,
        });
        if (line.error) lineErrors.push(line.error);
        return line;
    });

    if (lineErrors.length > 0) {
        throw unprocessable('DISCOUNT_EXCEEDS_BASE', 'Potongan melebihi basis perhitungan.', lineErrors);
    }

    // Gerbang Q-03: penyesuaian potongan transaksi hanya boleh dikirim bila potongan sebelumnya 'rp' melebihi subtotal baru.
    if (hasTxDiscountChange) {
        const newAfterItemDiscounts = saleLines.reduce((sum, line) => sum + line.base, 0n);
        const prevExceedsNewSubtotal = tx.discountType === 'rp' && toIntBigInt(tx.discountValue) > newAfterItemDiscounts;
        if (!prevExceedsNewSubtotal) {
            throw unprocessable('DISCOUNT_NOT_ALLOWED', 'Penyesuaian potongan transaksi tidak diizinkan.', [
                { path: '/discount', message: 'Potongan transaksi hanya dapat disesuaikan bila potongan sebelumnya melebihi subtotal baru.' },
            ]);
        }
    }

    const txDiscountAfter = reqTxDiscount;
    const calcResult = calculateSale(saleLines, txDiscountAfter);
    if (calcResult.error) {
        throw unprocessable('DISCOUNT_EXCEEDS_BASE', 'Potongan transaksi melebihi subtotal.', [calcResult.error]);
    }

    const itemsBefore = tx.items.map((item) => {
        const a = computeItemAmounts(item);
        const movements = item.stockMovements ?? [];
        const originalMovement = movements.find((m) => m.correctionLogId === null) ?? movements[0] ?? null;
        const latestMovement = movements[movements.length - 1] ?? null;
        return {
            id: item.id,
            product_id: item.productId,
            name: item.productName ?? item.product?.name,
            sku: item.product?.sku,
            unit: item.unit ?? item.product?.unit,
            quantity: item.quantity,
            purchase_price: (item.purchasePrice ?? 0).toString(),
            stock_change: latestMovement
                ? { before: latestMovement.stockBefore, after: latestMovement.stockAfter }
                : null,
            original_stock_change: originalMovement
                ? { before: originalMovement.stockBefore, after: originalMovement.stockAfter }
                : null,
            sale_price: (item.salePrice ?? 0).toString(),
            price_source: item.priceSource ?? 'manual',
            discount: toDiscount(item.discountType, item.discountValue),
            gross_sales: a.gross.toString(),
            item_discount: a.itemDiscount.toString(),
            allocated_transaction_discount: a.allocatedTxDiscount.toString(),
            net_sales: a.net.toString(),
            cost_of_goods: a.cost.toString(),
            profit: a.profit.toString(),
        };
    });

    const itemsAfter = calcResult.items.map((calcItem, idx) => {
        const orig = nextItems[idx].item;
        const qtyAfter = nextItems[idx].qtyAfter;
        const itemDiscountAfter = nextItems[idx].itemDiscountAfter;
        const change = changes.find((c) => c.item_id === orig.id);
        const beforeRow = itemsBefore[idx];
        return {
            ...beforeRow,
            quantity: qtyAfter,
            discount: itemDiscountAfter,
            stock_change: change && change.stock_delta !== 0
                ? { before: change.stock_before, after: change.stock_after }
                : beforeRow.stock_change,
            gross_sales: calcItem.gross_sales,
            item_discount: calcItem.item_discount,
            allocated_transaction_discount: calcItem.allocated_transaction_discount,
            net_sales: calcItem.net_sales,
            cost_of_goods: calcItem.cost_of_goods,
            profit: calcItem.profit,
        };
    });

    return {
        changes,
        totals_before: computeTxTotals(tx),
        totals_after: calcResult.totals,
        items_before: itemsBefore,
        items_after: itemsAfter,
        txDiscountAfter,
    };
}

export function createTransactionsController({ prisma, previewStore = defaultSalePreviewStore }) {
    return {
        async list(req, res, next) {
            try {
                const {
                    from, to, type, product_id: productId, partner_name: partnerName, page, page_size: pageSize,
                } = req.validatedQuery;
                const where = {};

                if (from || to) {
                    const fromDate = from ? parseYmd(from) : null;
                    const toDate = to ? parseYmd(to) : null;
                    if (!fromDate || !toDate || from > to) {
                        throw unprocessable('VALIDATION_ERROR', 'Rentang tanggal tidak valid.', [
                            { path: '/from', message: 'from dan to harus berpasangan dengan tanggal valid (YYYY-MM-DD) dan from <= to.' },
                        ]);
                    }
                    where.date = { gte: fromDate, lte: toDate };
                }

                if (type) {
                    where.type = type;
                }
                if (productId) {
                    where.items = { some: { productId } };
                }
                if (partnerName) {
                    where.partnerName = { contains: partnerName, mode: 'insensitive' };
                }

                const [total, rows] = await Promise.all([
                    prisma.transaction.count({ where }),
                    prisma.transaction.findMany({
                        where,
                        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
                        skip: (page - 1) * pageSize,
                        take: pageSize,
                        include: {
                            items: {
                                orderBy: { id: 'asc' },
                                include: {
                                    product: { select: { id: true, sku: true, unit: true } },
                                    stockMovements: { orderBy: { sequence: 'asc' } },
                                },
                            },
                        },
                    }),
                ]);

                const items = rows.map((tx) => {
                    let matchedQuantity = null;
                    if (productId) {
                        const matchedItem = tx.items.find((it) => it.productId === productId);
                        if (matchedItem) {
                            if (tx.type === 'penjualan') matchedQuantity = -matchedItem.quantity;
                            else if (tx.type === 'barang_masuk') matchedQuantity = matchedItem.quantity;
                            else {
                                const mov = matchedItem.stockMovements?.[matchedItem.stockMovements.length - 1];
                                matchedQuantity = mov?.direction === 'out' ? -matchedItem.quantity : matchedItem.quantity;
                            }
                        }
                    }

                    return {
                        id: tx.id,
                        number: tx.number,
                        type: tx.type,
                        transaction_date: toYmd(tx.date),
                        created_at: tx.createdAt.toISOString(),
                        item_count: tx.items.length,
                        product_summary: tx.items.map((it) => ({
                            product_id: it.productId,
                            name: it.productName,
                            sku: it.product?.sku,
                            quantity: it.quantity,
                            unit: it.unit ?? it.product?.unit,
                        })),
                        buyer: formatBuyer(tx),
                        source: tx.type === 'barang_masuk' ? (tx.stockInSource ?? null) : null,
                        net_sales: tx.type === 'penjualan' ? computeTxTotals(tx).net_sales : null,
                        matched_quantity: matchedQuantity,
                    };
                });

                res.json({ data: items, page, page_size: pageSize, total });
            } catch (err) {
                next(err);
            }
        },

        async detail(req, res, next) {
            try {
                const tx = await prisma.transaction.findUnique({
                    where: { id: req.validatedParams.id },
                    include: {
                        recorder: { select: { id: true, name: true } },
                        items: {
                            orderBy: { id: 'asc' },
                            include: {
                                product: { select: { id: true, name: true, sku: true, unit: true, stock: true } },
                                stockMovements: { orderBy: { sequence: 'asc' } },
                            },
                        },
                    },
                });
                if (!tx) throw notFound('Transaksi tidak ditemukan.');
                res.json(formatTransactionDetail(tx));
            } catch (err) {
                next(err);
            }
        },

        async dryRunCorrection(req, res, next) {
            try {
                const tx = await prisma.transaction.findUnique({
                    where: { id: req.validatedParams.id },
                    include: {
                        items: {
                            orderBy: { id: 'asc' },
                            include: {
                                product: { select: { id: true, name: true, sku: true, unit: true, stock: true } },
                                stockMovements: { orderBy: { sequence: 'asc' } },
                            },
                        },
                    },
                });
                if (!tx) throw notFound('Transaksi tidak ditemukan.');

                // Pakai hasil Joi (angka sudah dikonversi, "50.000" sudah jadi "50000"), bukan req.body mentah.
                const body = req.validatedBody;
                const plan = buildCorrectionPlan(tx, body);
                const payloadHash = hashRequest({ id: tx.id, ...body });
                const preview = previewStore.issue({
                    adminId: req.user.id,
                    draftHash: payloadHash,
                    impactHash: hashRequest(plan.changes),
                });

                const response = {
                    preview_token: preview.token,
                    expires_at: preview.expiresAt.toISOString(),
                    revision: tx.revision,
                    changes: plan.changes.map(({ discount_after, ...c }) => c),
                    totals_before: plan.totals_before,
                    totals_after: plan.totals_after,
                };

                if (tx.type === 'penjualan') {
                    response.items_before = plan.items_before;
                    response.items_after = plan.items_after;
                }

                res.json(response);
            } catch (err) {
                next(err);
            }
        },

        async commitCorrection(req, res, next) {
            try {
                const userId = req.user.id;
                const key = req.idempotencyKey;
                const { id } = req.validatedParams;
                const body = req.validatedBody;
                const reqHash = hashRequest({ id, ...body });
                const idem = { userId, operation: 'transaction_correction', requestKey: key, requestHash: reqHash };
                const { preview_token: previewToken, ...payload } = body;
                const payloadHash = hashRequest({ id, ...payload });

                // Seperti POST /sales: kunci key idempotensi lalu cek replay DI DALAM transaksi, supaya kiriman
                // ulang yang datang bersamaan menerima respons tersimpan (kontrak §1, §8), bukan 409 REVISION_CONFLICT.
                const saved = await prisma.$transaction(async (txClient) => {
                    await lockIdempotencyKey(txClient, idem);
                    const replay = await findReplay(txClient, idem);
                    if (replay) return { ...replay, replayed: true };

                    const preview = previewStore.find(previewToken, userId);
                    if (!preview) {
                        throw conflict('PREVIEW_EXPIRED', 'Pratinjau kedaluwarsa. Periksa ulang sebelum menyimpan.');
                    }
                    if (preview.draftHash !== payloadHash) {
                        throw conflict('PREVIEW_CHANGED', 'Data koreksi berubah dari pratinjau. Periksa kembali.');
                    }

                    // Kunci baris transaksi dulu, lalu kunci seluruh produk terkait secara terurut ID sebelum membaca stok.
                    await txClient.$queryRaw`SELECT id FROM transactions WHERE id = ${id}::uuid FOR UPDATE`;
                    const txMeta = await txClient.transaction.findUnique({
                        where: { id: req.validatedParams.id },
                        select: { id: true, items: { select: { productId: true } } },
                    });
                    if (!txMeta) throw notFound('Transaksi tidak ditemukan.');

                    const productIds = [...new Set(txMeta.items.map((it) => it.productId))].sort();
                    if (productIds.length > 0) {
                        await txClient.$queryRaw`SELECT id FROM products WHERE id = ANY(${productIds}::uuid[]) ORDER BY id FOR UPDATE`;
                    }

                    const tx = await txClient.transaction.findUnique({
                        where: { id: req.validatedParams.id },
                        include: {
                            items: {
                                orderBy: { id: 'asc' },
                                include: {
                                    product: { select: { id: true, name: true, sku: true, unit: true, stock: true } },
                                    stockMovements: { orderBy: { sequence: 'asc' } },
                                },
                            },
                        },
                    });

                    const plan = buildCorrectionPlan(tx, payload);
                    if (preview.impactHash !== hashRequest(plan.changes)) {
                        throw conflict('PREVIEW_CHANGED', 'Stok atau data transaksi berubah sejak pratinjau. Periksa kembali.');
                    }

                    const correctionLog = await txClient.correctionLog.create({
                        data: {
                            transactionId: tx.id,
                            revisionBefore: tx.revision,
                            revisionAfter: tx.revision + 1,
                            dataBefore: plan.totals_before ?? {},
                            dataAfter: plan.totals_after ?? {},
                            createdBy: userId,
                        },
                    });

                    for (const change of plan.changes) {
                        if (change.stock_delta !== 0) {
                            await txClient.product.update({
                                where: { id: change.product_id },
                                data: { stock: change.stock_after },
                            });
                            await txClient.stockMovement.create({
                                data: {
                                    transactionId: tx.id,
                                    transactionItemId: change.item_id,
                                    correctionLogId: correctionLog.id,
                                    direction: change.stock_delta > 0 ? 'in' : 'out',
                                    quantity: Math.abs(change.stock_delta),
                                    stockBefore: change.stock_before,
                                    stockAfter: change.stock_after,
                                    createdBy: userId,
                                },
                            });
                        }
                    }

                    if (tx.type === 'penjualan') {
                        for (let i = 0; i < tx.items.length; i += 1) {
                            const orig = tx.items[i];
                            const after = plan.items_after[i];
                            const change = plan.changes.find((c) => c.item_id === orig.id);
                            await txClient.transactionItem.update({
                                where: { id: orig.id },
                                data: {
                                    quantity: after.quantity,
                                    discountType: change ? (change.discount_after?.type ?? null) : orig.discountType,
                                    discountValue: change && change.discount_after ? change.discount_after.value : (change ? null : orig.discountValue),
                                    discountAmount: BigInt(after.item_discount),
                                    allocatedTransactionDiscount: BigInt(after.allocated_transaction_discount),
                                },
                            });
                        }
                        await txClient.transaction.update({
                            where: { id: tx.id },
                            data: {
                                revision: tx.revision + 1,
                                discountType: plan.txDiscountAfter?.type ?? null,
                                discountValue: plan.txDiscountAfter ? plan.txDiscountAfter.value : null,
                                discountAmount: BigInt(plan.totals_after.transaction_discount),
                            },
                        });
                    } else {
                        for (const change of plan.changes) {
                            await txClient.transactionItem.update({
                                where: { id: change.item_id },
                                data: { quantity: change.quantity_after },
                            });
                        }
                        await txClient.transaction.update({
                            where: { id: tx.id },
                            data: { revision: tx.revision + 1 },
                        });
                    }

                    const updatedTx = await txClient.transaction.findUnique({
                        where: { id: tx.id },
                        include: {
                            recorder: { select: { id: true, name: true } },
                            items: {
                                orderBy: { id: 'asc' },
                                include: {
                                    product: { select: { id: true, name: true, sku: true, unit: true, stock: true } },
                                    stockMovements: { orderBy: { sequence: 'asc' } },
                                },
                            },
                        },
                    });

                    const responseBody = {
                        correction_id: correctionLog.id,
                        changes: plan.changes.map(({ discount_after, ...c }) => c),
                        transaction: formatTransactionDetail(updatedTx),
                    };

                    await saveResult(txClient, {
                        userId,
                        operation: 'transaction_correction',
                        requestKey: key,
                        requestHash: reqHash,
                        status: 201,
                        body: responseBody,
                    });

                    return { status: 201, body: responseBody };
                });

                if (!saved.replayed) previewStore.remove(previewToken);
                res.status(saved.status).json(saved.body);
            } catch (err) {
                next(err);
            }
        },
    };
}
