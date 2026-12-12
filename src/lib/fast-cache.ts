interface MemCacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalForCache = globalThis as typeof globalThis & {
  __samaFastMemCache?: Map<string, MemCacheEntry<unknown>>;
};

function getStore(): Map<string, MemCacheEntry<unknown>> {
  if (!globalForCache.__samaFastMemCache) {
    globalForCache.__samaFastMemCache = new Map();
  }
  return globalForCache.__samaFastMemCache;
}

export function memGet<T>(key: string): T | null {
  const store = getStore();
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function memSet<T>(
  key: string,
  value: T,
  ttlMs: number,
  maxEntries = 400
): void {
  const store = getStore();
  if (store.size >= maxEntries && !store.has(key)) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function memInvalidatePrefix(prefix: string): void {
  const store = getStore();
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) {
      store.delete(k);
    }
  }
}
