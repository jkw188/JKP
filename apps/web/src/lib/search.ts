function normalizeSearch(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

export function matchesSearch(value: string, query: string): boolean {
  const text = normalizeSearch(value);
  return normalizeSearch(query).trim().split(/\s+/).every(word => text.includes(word));
}
