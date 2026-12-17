import type { StoreLayout } from "./store-layout";
import fs from "node:fs";
import path from "node:path";
import seedData from "./seedData.json";
import { isSupabaseConfigured, supabaseFetch } from "./supabase";
import { invalidateCache } from "./cache";
import { emitRealtimeEvent } from "./realtime";

export interface StoreUser {
  user_id: number;
  username: string;
  password_hash: string;
  full_name: string;
  email: string | null;
  contact_number: string | null;
  role: string;
  is_active: number;
  created_at: string;
  idempotency_key?: string | null;
  current_area_id?: string | null;
  current_floor?: number | null;
  current_section?: string | null;
  availability?: "Available" | "Busy" | "Offline";
  location_updated_at?: string | null;
}

export interface StoreCategory {
  id: number;
  slug: string;
  name: string;
  sort_order: number;
}

export interface StoreServicePoint {
  id: number;
  code: string;
  name: string;
  floor_label: string;
  description: string | null;
  sort_order: number;
}

export interface StoreRequestStatus {
  id: number;
  code: string;
  label: string;
  badge_description: string;
  stage_order: number;
  is_terminal: number;
}

export interface StoreProduct {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  category_slug: string;
  category_id: number | null;
  brand: string | null;
  description: string | null;
  price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  availability_status: string;
  floor_number: number;
  floor_label: string;
  section: string;
  aisle: string | null;
  shelf_height: string | null;
  bin_location: string | null;
  location_note: string | null;
  image_path: string | null;
  is_active: number;
}

export interface StoreRequest {
  request_id: number;
  request_code: string;
  idempotency_key: string | null;
  kiosk_id: string;
  customer_name: string | null;
  customer_note: string | null;
  submitted_by_staff_id: number | null;
  product_id: number;
  assigned_staff_id: number | null;
  batch_id: number | null;
  quantity: number;
  handover_location: string;
  service_point_id: number;
  status: string;
  status_id: number | null;
  validation_result: string;
  cancellation_reason: string | null;
  submitted_at: string;
  updated_at: string;
  delivered_at: string | null;
}

export interface StoreRequestItem {
  request_id: number;
  product_id: number;
  product_name_snapshot: string;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface StoreMlRecord {
  ml_record_id: number;
  request_id: number;
  reviewed_by: number | null;
  model_version: string;
  priority_class: string;
  confidence_score: number;
  contributing_factors: string | null;
  anomaly_score: number;
  anomaly_flag: string;
  review_status: string;
  cluster_label: string | null;
  created_at: string;
}

export interface StoreBatch {
  batch_id: number;
  assigned_staff_id: number | null;
  floor_number: number;
  section_summary: string | null;
  handover_location: string | null;
  batch_status: string;
  total_requests: number;
  created_at: string;
  completed_at: string | null;
}

export interface StoreHelpCall {
  help_id: number;
  help_code: string;
  kiosk_id: string;
  service_point_id: number;
  topic: string;
  customer_note: string | null;
  status: string;
  created_at: string;
}

export interface StoreAuditLog {
  log_id: number;
  user_id: number | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  details: string | null;
  created_at: string;
}

export interface InMemoryStore {
  layout?: StoreLayout;
  users: StoreUser[];
  categories: StoreCategory[];
  service_points: StoreServicePoint[];
  request_statuses: StoreRequestStatus[];
  products: StoreProduct[];
  requests: StoreRequest[];
  request_items: StoreRequestItem[];
  ml_records: StoreMlRecord[];
  batches: StoreBatch[];
  help_calls: StoreHelpCall[];
  audit_logs: StoreAuditLog[];
  nextIds: {
    user_id: number;
    product_id: number;
    request_id: number;
    ml_record_id: number;
    batch_id: number;
    help_id: number;
    log_id: number;
  };
}

const globalForStore = globalThis as unknown as {
  __smartAssistStore?: InMemoryStore;
  __supabaseHydratedAt?: number;
};

const SUPABASE_CACHE_TTL_MS = process.env.VERCEL ? 0 : 30_000;

function cloneSeed(): InMemoryStore {
  const s = structuredClone(seedData) as unknown as Omit<InMemoryStore, "nextIds">;
  const maxId = <T>(arr: T[], key: keyof T) =>
    arr.reduce((m, item) => Math.max(m, Number(item[key] ?? 0)), 0) + 1;

  return {
    ...s,
    nextIds: {
      user_id: maxId(s.users, "user_id"),
      product_id: maxId(s.products, "product_id"),
      request_id: maxId(s.requests, "request_id"),
      ml_record_id: maxId(s.ml_records, "ml_record_id"),
      batch_id: maxId(s.batches, "batch_id"),
      help_id: maxId(s.help_calls, "help_id"),
      log_id: maxId(s.audit_logs, "log_id"),
    },
  };
}

export function getStore(): InMemoryStore {
  if (!globalForStore.__smartAssistStore) {
    const file = storeFile();
    globalForStore.__smartAssistStore = fs.existsSync(/*turbopackIgnore: true*/ file)
      ? JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as InMemoryStore
      : cloneSeed();
  }
  return globalForStore.__smartAssistStore;
}

// Local, single-server storage. Write a complete snapshot atomically so dispatch
// assignments and stock reservations survive development/server restarts.
function storeFile() {
  if (process.env.SMARTASSIST_DATA_FILE) return process.env.SMARTASSIST_DATA_FILE;
  if (process.env.VERCEL) return path.join("/tmp", "smartassist.json");
  return path.join(process.cwd(), "data", "smartassist.json");
}

export function saveStore(options: { emitRealtime?: boolean } = {}) {
  const snapshot = getStore();
  const file = storeFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(snapshot), { mode: 0o600 });
    fs.renameSync(temporary, file);
  } catch {
    // Ignore read-only filesystem errors on serverless runtimes; Supabase holds durable state.
  }

  invalidateCache("all");
  globalForStore.__supabaseHydratedAt = Date.now();

  if (!process.env.SMARTASSIST_DATA_FILE && isSupabaseConfigured()) {
    void syncStoreToSupabase(snapshot);
  }
  if (options.emitRealtime !== false) {
    emitRealtimeEvent({ source: "admin", table: "store", eventType: "UPDATE" });
  }
}

export async function syncStoreToSupabase(snapshot: InMemoryStore = getStore()): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const result = await supabaseFetch("store_snapshots?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: "default",
      data: snapshot,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!result.ok && result.error) {
    console.warn("[supabase] sync failed:", result.error);
  }
  return { ok: result.ok, error: result.error };
}

export async function hydrateStoreFromSupabase(): Promise<boolean> {
  if (process.env.SMARTASSIST_DATA_FILE || !isSupabaseConfigured()) return false;
  let loaded = false;
  const result = await supabaseFetch<Array<{ data: InMemoryStore }>>("store_snapshots?id=eq.default&select=data&limit=1");
  const row = result.ok && Array.isArray(result.data) ? result.data[0] : null;
  if (row?.data) {
    globalForStore.__smartAssistStore = row.data;
    loaded = true;
  }

  const usersRes = await supabaseFetch<StoreUser[]>("users?select=*&order=user_id.asc");
  if (usersRes.ok && Array.isArray(usersRes.data) && usersRes.data.length > 0) {
    const store = getStore();
    for (const dbUser of usersRes.data) {
      const idx = store.users.findIndex((u) => u.user_id === dbUser.user_id || u.username.toLowerCase() === dbUser.username.toLowerCase());
      if (idx >= 0) store.users[idx] = { ...store.users[idx], ...dbUser };
      else store.users.push(dbUser);
    }
    const maxUid = store.users.reduce((m, u) => Math.max(m, Number(u.user_id ?? 0)), 0) + 1;
    store.nextIds.user_id = Math.max(store.nextIds.user_id, maxUid);
    loaded = true;
  }

  const productsRes = await supabaseFetch<StoreProduct[]>("products?select=*&order=product_id.asc");
  if (productsRes.ok && Array.isArray(productsRes.data) && productsRes.data.length > 0) {
    const store = getStore();
    store.products = productsRes.data;
    const maxPid = store.products.reduce((m, p) => Math.max(m, Number(p.product_id ?? 0)), 0) + 1;
    store.nextIds.product_id = Math.max(store.nextIds.product_id, maxPid);
    loaded = true;
  }

  return loaded;
}

export async function upsertProductToSupabase(product: StoreProduct): Promise<{ ok: boolean; error: string | null }> {
  if (process.env.SMARTASSIST_DATA_FILE || !isSupabaseConfigured()) return { ok: true, error: null };
  const categories = getStore().categories;
  if (categories.length > 0) {
    await supabaseFetch("categories?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(categories),
    });
  }
  const res = await supabaseFetch("products?on_conflict=product_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(product),
  });
  if (!res.ok && res.error) {
    console.warn("[supabase] product upsert failed:", res.error);
  }
  return { ok: res.ok, error: res.error };
}

export async function ensureSupabaseHydrated(force = false): Promise<void> {
  if (process.env.SMARTASSIST_DATA_FILE || !isSupabaseConfigured()) return;
  const age = Date.now() - (globalForStore.__supabaseHydratedAt ?? 0);
  if (!force && globalForStore.__supabaseHydratedAt && age < SUPABASE_CACHE_TTL_MS) return;
  await hydrateStoreFromSupabase();
  globalForStore.__supabaseHydratedAt = Date.now();
}

export function invalidateSupabaseCache(): void {
  globalForStore.__supabaseHydratedAt = 0;
  invalidateCache("all");
}

export async function upsertUserToSupabase(user: StoreUser): Promise<void> {
  if (process.env.SMARTASSIST_DATA_FILE || !isSupabaseConfigured()) return;
  await supabaseFetch("users?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: user.user_id,
      username: user.username,
      password_hash: user.password_hash,
      full_name: user.full_name,
      email: user.email,
      contact_number: user.contact_number,
      role: user.role,
      is_active: user.is_active,
      created_at: user.created_at,
      current_area_id: user.current_area_id ?? null,
      current_floor: user.current_floor ?? null,
      current_section: user.current_section ?? null,
      availability: user.availability ?? "Available",
      location_updated_at: user.location_updated_at
        ? (user.location_updated_at.includes("+") || user.location_updated_at.endsWith("Z")
            ? user.location_updated_at
            : `${user.location_updated_at.replace(" ", "T")}+08:00`)
        : null,
    }),
  });
}

export async function deleteUserFromSupabase(userId: number): Promise<void> {
  if (process.env.SMARTASSIST_DATA_FILE || !isSupabaseConfigured()) return;
  await supabaseFetch(`users?user_id=eq.${userId}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
}

export function addAuditLog(params: {
  user_id: number | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  details: string | null;
}) {
  const store = getStore();
  store.audit_logs.push({
    log_id: store.nextIds.log_id++,
    user_id: params.user_id,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    details: params.details,
    created_at: nowManilaSql(),
  });
  saveStore();
}

export function nowManilaSql(): string {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`;
}

export function manilaDateOffsetSql(offsetSeconds: number): string {
  const target = new Date(Date.now() + offsetSeconds * 1000);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(target);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`;
}

export function todayManilaDate(): string {
  return nowManilaSql().slice(0, 10);
}

export function manilaDaysAgoDate(days: number): string {
  return manilaDateOffsetSql(-days * 86400).slice(0, 10);
}
