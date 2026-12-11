export function partnerPath(id: string) {
  return `/partners/${encodeURIComponent(id)}`;
}

export function priceReferencesPath(id: string) {
  return `${partnerPath(id)}/price-references`;
}
