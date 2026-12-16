export interface SupabaseConfig {
  url: string;
  secretKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) return null;
  return { url, secretKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export async function supabaseFetch<T = unknown>(
  restPath: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
  const config = getSupabaseConfig();
  if (!config) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "SUPABASE_URL or SUPABASE_SECRET_KEY is not set.",
    };
  }

  const headers = new Headers(init.headers);
  headers.set("apikey", config.secretKey);
  headers.set("Authorization", `Bearer ${config.secretKey}`);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const target = `${config.url}/rest/v1/${restPath.replace(/^\/+/, "")}`;
  const response = await fetch(target, { ...init, headers, cache: "no-store" });
  const text = await response.text();
  let parsed: T | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as T;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message =
      (parsed as { message?: string } | null)?.message ||
      text ||
      `Supabase request failed (${response.status})`;
    return { ok: false, status: response.status, data: parsed, error: message };
  }

  return { ok: true, status: response.status, data: parsed, error: null };
}
