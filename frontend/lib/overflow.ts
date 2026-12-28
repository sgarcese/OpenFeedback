// For lists that show the first few items and count or hide the rest
export function splitOverflow<T>(items: readonly T[], limit: number): { shown: T[]; hidden: T[] } {
  return { shown: items.slice(0, limit), hidden: items.slice(limit) };
}
