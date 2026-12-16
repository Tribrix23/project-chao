import crypto from "node:crypto";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  tags: string[];
}

const globalForCache = globalThis as unknown as {
  __smartAssistCache?: Map<string, CacheEntry<unknown>>;
  __smartAssistCacheVersion?: number;
};

function cacheMap(): Map<string, CacheEntry<unknown>> {
  if (!globalForCache.__smartAssistCache) {
    globalForCache.__smartAssistCache = new Map();
  }
  return globalForCache.__smartAssistCache;
}

export function getCacheVersion(): number {
  return globalForCache.__smartAssistCacheVersion ?? 1;
}

export function getCached<T>(
  key: string,
  ttlMs: number,
  loader: () => T,
  tags: string[] = ["all"],
): T {
  const store = cacheMap();
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }
  const value = loader();
  store.set(key, {
    value,
    expiresAt: now + Math.max(0, ttlMs),
    tags,
  });
  return value;
}

export function invalidateCache(tag = "all"): number {
  const store = cacheMap();
  if (tag === "all") {
    store.clear();
  } else {
    for (const [key, entry] of store.entries()) {
      if (entry.tags.includes(tag) || entry.tags.includes("all")) {
        store.delete(key);
      }
    }
  }
  const nextVersion = getCacheVersion() + 1;
  globalForCache.__smartAssistCacheVersion = nextVersion;

  // Revalidate Next.js route cache when running inside a Next.js request/server context.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nextCache = require("next/cache") as { revalidatePath?: (path: string) => void };
    if (typeof nextCache.revalidatePath === "function") {
      for (const route of ["/browse", "/product", "/admin", "/staff", "/active-requests"]) {
        try {
          nextCache.revalidatePath(route);
        } catch {
          // Ignore outside Next.js App Router runtime (e.g. node --test).
        }
      }
    }
  } catch {
    // Ignore when next/cache is unavailable.
  }

  return nextVersion;
}

export function buildEtag(scope: string, payloadKey: string): string {
  const digest = crypto
    .createHash("sha1")
    .update(`${scope}:v${getCacheVersion()}:${payloadKey}`)
    .digest("hex")
    .slice(0, 16);
  return `"sa-${scope}-v${getCacheVersion()}-${digest}"`;
}

export function getCacheStats() {
  return {
    version: getCacheVersion(),
    entries: cacheMap().size,
  };
}
