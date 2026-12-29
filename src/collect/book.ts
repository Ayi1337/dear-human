import type { Fact, Source } from "../types.js";

export class Book {
  overview: Record<string, Record<string, number>> = {};
  highlights: Fact[] = [];
  at(source: Source, scope: string, quality: Fact["quality"] = "observed") {
    return (
      id: string,
      group: string,
      basis: string,
      unit: string,
      n: number | undefined,
      extra: Record<string, number> = {},
      episode?: string,
    ) => {
      if (n == null || !Number.isFinite(n) || n < 0) return;
      this.highlights.push({
        id,
        group,
        basis,
        unit,
        source,
        quality,
        scope,
        values: { n, ...extra },
        ...(episode ? { episode } : {}),
      });
    };
  }
}
export const percent = (x: number, n: number) => (n > 0 ? Math.round((1000 * x) / n) / 10 : undefined);
export const count = <T>(a: T[], fn: (t: T) => unknown) => a.reduce((n, t) => n + Number(!!fn(t)), 0);
export const maxBy = <T>(a: T[], fn: (t: T) => number): T | undefined =>
  a.reduce<T | undefined>((best, t) => (best == null || fn(t) > fn(best) ? t : best), undefined);
export function groups<T, K>(list: Iterable<T>, by: (t: T) => K) {
  const g = new Map<K, T[]>();
  for (const item of list) {
    const k = by(item);
    if (!g.has(k)) g.set(k, []);
    g.get(k)!.push(item);
  }
  return [...g.values()];
}
export const unique = <T>(a: Iterable<T>) => new Set(a).size;
