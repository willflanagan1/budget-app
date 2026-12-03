import { randomBytes } from 'node:crypto';

interface StateEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Bounded, TTL-expiring CSRF state store shared by Google Sign-In and Gmail OAuth flows.
 */
export class OAuthStateStore<T> {
  private readonly entries = new Map<string, StateEntry<T>>();
  private readonly ttlMs: number;

  constructor(ttlMs = 10 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  create(value: T, now = Date.now()): string {
    this.prune(now);
    const state = randomBytes(16).toString('hex');
    this.entries.set(state, { value, expiresAt: now + this.ttlMs });
    return state;
  }

  consume(state: string, now = Date.now()): T | null {
    this.prune(now);
    const entry = this.entries.get(state);
    this.entries.delete(state);
    if (!entry || entry.expiresAt <= now) return null;
    return entry.value;
  }

  prune(now = Date.now()): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }

  get size(): number {
    return this.entries.size;
  }
}
