import crypto from "node:crypto";
import { ensureSupabaseHydrated, getStore, type StoreUser } from "./db";
import { isSupabaseConfigured, supabaseFetch } from "./supabase";
import { cookies } from "next/headers";

const SESSION_SECRET =
  process.env.SMARTASSIST_SESSION_SECRET || "smartassist-dev-secret-key-2026";

export interface AuthUser {
  user_id: number;
  username: string;
  full_name: string;
  role: "Staff" | "Administrator";
}

export interface AccessibilityPrefs {
  textSize: "normal" | "large";
  highContrast: boolean;
  colorblindMode: boolean;
  ttsMode: boolean;
}

function signValue(payload: string): string {
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifySignedValue(signed: string | undefined): string | null {
  if (!signed || !signed.includes(".")) return null;
  const idx = signed.lastIndexOf(".");
  const payload = signed.slice(0, idx);
  const sig = signed.slice(idx + 1);
  const expected = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  return payload;
}

export async function getKioskToken(): Promise<string> {
  const store = await cookies();
  const existing = store.get("sa_kiosk_token")?.value;
  if (existing && /^[a-f0-9]{16,64}$/i.test(existing)) {
    return existing;
  }
  return "kiosk-anon";
}

export async function ensureKioskToken(): Promise<string> {
  const store = await cookies();
  const existing = store.get("sa_kiosk_token")?.value;
  if (existing && /^[a-f0-9]{16,64}$/i.test(existing)) {
    return existing;
  }
  const token = crypto.randomBytes(24).toString("hex");
  store.set("sa_kiosk_token", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  return token;
}

export async function getBasketMap(): Promise<Record<number, number>> {
  const store = await cookies();
  const raw = store.get("sa_basket")?.value;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<number, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const pid = Number.parseInt(k, 10);
      const qty = Number.parseInt(String(v), 10);
      if (pid > 0 && qty > 0) {
        clean[pid] = qty;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export async function setBasketMap(basket: Record<number, number>): Promise<void> {
  const store = await cookies();
  const entries = Object.entries(basket).filter(([, q]) => q > 0);
  if (entries.length === 0) {
    store.delete("sa_basket");
    return;
  }
  const clean: Record<number, number> = {};
  for (const [k, q] of entries) {
    clean[Number(k)] = q;
  }
  store.set("sa_basket", JSON.stringify(clean), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
}

export async function getAuthUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const raw = verifySignedValue(store.get("sa_auth_user")?.value);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as AuthUser;
    if (!parsed || !parsed.user_id || !parsed.role) return null;
    if (!process.env.SMARTASSIST_DATA_FILE && isSupabaseConfigured()) {
      const res = await supabaseFetch<StoreUser[]>(
        `users?user_id=eq.${parsed.user_id}&role=eq.${encodeURIComponent(parsed.role)}&is_active=eq.1&select=user_id,username,full_name,role,is_active&limit=1`,
      );
      const dbUser = res.ok && Array.isArray(res.data) ? res.data[0] : null;
      if (!dbUser) return null;
      return { user_id: dbUser.user_id, username: dbUser.username, full_name: dbUser.full_name, role: dbUser.role as AuthUser["role"] };
    }
    await ensureSupabaseHydrated();
    const user = getStore().users.find((candidate) => candidate.user_id === parsed.user_id && candidate.role === parsed.role && candidate.is_active === 1);
    if (!user) return null;
    return { user_id: user.user_id, username: user.username, full_name: user.full_name, role: user.role as AuthUser["role"] };
  } catch {
    return null;
  }
}

export async function setAuthUser(user: AuthUser): Promise<void> {
  const store = await cookies();
  const encoded = Buffer.from(JSON.stringify(user), "utf8").toString("base64url");
  store.set("sa_auth_user", signValue(encoded), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearAuthUser(): Promise<void> {
  const store = await cookies();
  store.set("sa_auth_user", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  store.delete("sa_auth_user");
}

export async function getPreferences(): Promise<AccessibilityPrefs> {
  const store = await cookies();
  return {
    textSize: store.get("sa_text_size")?.value === "large" ? "large" : "normal",
    highContrast: store.get("sa_contrast")?.value === "high",
    colorblindMode: store.get("sa_colorblind")?.value === "on",
    ttsMode: store.get("sa_tts")?.value === "on",
  };
}

// In-memory sliding-window rate limiter
const rateLimitBuckets = new Map<string, number[]>();

export function rateLimitCheck(bucketKey: string, maxHits = 30, windowSec = 60): boolean {
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - windowSec;
  const hits = rateLimitBuckets.get(bucketKey) ?? [];
  const filtered = hits.filter((ts) => ts > cutoff);
  if (filtered.length >= maxHits) {
    rateLimitBuckets.set(bucketKey, filtered);
    return false;
  }
  filtered.push(now);
  rateLimitBuckets.set(bucketKey, filtered);
  return true;
}
