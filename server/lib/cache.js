/**
 * Small in-memory TTL cache.
 *
 * Expired entries are kept (up to maxEntries) so callers can serve "stale"
 * data when an upstream API is down, instead of failing outright.
 */
export class TTLCache {
  constructor({ maxEntries = 500, now = () => Date.now() } = {}) {
    this.maxEntries = maxEntries;
    this.now = now;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  /** Returns { value, fresh } or undefined when the key was never stored. */
  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    // Re-insert to mark as recently used (Map keeps insertion order).
    this.store.delete(key);
    this.store.set(key, entry);
    const fresh = entry.expiresAt > this.now();
    if (fresh) this.hits += 1;
    else this.misses += 1;
    return { value: entry.value, fresh };
  }

  set(key, value, ttlMs) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: this.now() + ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      this.store.delete(oldestKey);
    }
  }

  stats() {
    return { entries: this.store.size, hits: this.hits, misses: this.misses };
  }
}
