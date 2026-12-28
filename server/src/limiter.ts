/** Allows `max` hits per key in each time window. Kept in memory only. */
export class RateLimiter {
  readonly #max: number;
  readonly #windowMs: number;
  readonly #hits = new Map<string, { count: number; resetAt: number }>();

  constructor(max: number, windowMs: number) {
    this.#max = max;
    this.#windowMs = windowMs;
  }

  /** Record a hit. Returns false when the key is over its limit. */
  allow(key: string, now = Date.now()): boolean {
    for (const [other, hit] of this.#hits) if (hit.resetAt <= now) this.#hits.delete(other);
    const hit = this.#hits.get(key) ?? { count: 0, resetAt: now + this.#windowMs };
    if (hit.count >= this.#max) return false;
    hit.count += 1;
    this.#hits.set(key, hit);
    return true;
  }
}
