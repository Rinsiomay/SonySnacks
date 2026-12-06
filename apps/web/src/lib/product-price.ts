export function parseProductPrice(value: string) {
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/.test(value)) return null;
  const digits = value.replaceAll(".", "").replace(/^0+(?=[0-9])/, "");
  if (digits.length > 19 || (digits.length === 19 && digits > "9223372036854775807")) return null;
  return digits;
}
