import Joi from 'joi';

export const rupiahSchema = Joi.string().trim()
    .pattern(/^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/)
    .custom((value, helpers) => {
        const digits = value.replaceAll('.', '').replace(/^0+(?=[0-9])/, '');
        if (digits.length > 19 || (digits.length === 19 && digits > '9223372036854775807')) {
            return helpers.error('string.pattern.base');
        }
        return digits;
    });

export const transactionDateSchema = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required()
        .custom((value, helpers) => (new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
            ? value : helpers.error('string.pattern.base')));

// Penjualan (FS-06, kontrak §6). Potongan { type, value }: rp rupiah bulat (kolom
// DECIMAL(14,2)), persen desimal bertitik sampai 2 angka pecahan, dikanonikkan ("02.50" → "2.5").
const saleDiscountSchema = Joi.object({
    type: Joi.string().valid('rp', 'persen').required(),
    value: Joi.when('type', {
        is: 'rp',
        then: rupiahSchema.required().custom((value, helpers) => (value.length > 12
            ? helpers.error('string.pattern.base') : value)),
        otherwise: Joi.string().trim().pattern(/^\d{1,19}(?:\.\d{1,2})?$/).required()
            .custom((value) => {
                const [whole, fraction] = value.split('.');
                const decimals = fraction?.replace(/0+$/, '');
                return String(BigInt(whole)) + (decimals ? `.${decimals}` : '');
            }),
    }),
}).allow(null);
export const saleDraftSchema = Joi.object({
    transaction_date: transactionDateSchema,
    buyer: Joi.object({
        type: Joi.string().valid('partner', 'direct').required(),
        partner_id: Joi.when('type', {
            is: 'partner',
            then: Joi.string().trim().guid().lowercase().required(),
            otherwise: Joi.any().forbidden(),
        }),
        name: Joi.when('type', {
            is: 'direct',
            then: Joi.string().trim().max(150).allow('', null),
            otherwise: Joi.any().forbidden(),
        }),
    }).required(),
    items: Joi.array().items(Joi.object({
        product_id: Joi.string().trim().guid().lowercase().required(),
        quantity: Joi.number().integer().min(1).max(2147483647).required(),
        price_mode: Joi.string().valid('auto', 'normal', 'manual').required(),
        sale_price: Joi.when('price_mode', {
            is: 'manual', then: rupiahSchema.required(), otherwise: Joi.any().forbidden(),
        }),
        discount: saleDiscountSchema,
    })).min(1).required(),
    discount: saleDiscountSchema,
    note: Joi.string().trim().allow('', null),
});
