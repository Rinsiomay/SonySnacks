export const maxStock = 2147483647;

export function isReceiptQuantity(value: number) {
  return Number.isInteger(value) && value > 0 && value <= maxStock;
}

export function isReceiptDate(value: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "0001-01-01" && value <= today
    && new Date(value + "T00:00:00Z").toJSON()?.slice(0, 10) === value;
}
