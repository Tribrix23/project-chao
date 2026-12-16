import { suggestBatches } from "@/lib/algorithms/batchingEngine";
import {
  ensureSupabaseHydrated,
  getStore,
  nowManilaSql,
  saveStore,
  syncStoreToSupabase,
  upsertUserToSupabase,
} from "@/lib/db";
import { locationOptions, staffRoster } from "@/lib/dispatch";
import { parseManilaSqlTimestamp } from "@/lib/helpers";
import { getServicePoints, hydrateRequestsBatch } from "@/lib/repositories";
import type { AuthUser } from "@/lib/session";

export interface StaffBatchRow {
  batch_id: number;
  floor_number: number;
  section_summary: string | null;
  handover_location: string | null;
  batch_status: string;
  total_requests: number;
  created_at: string;
  staff_name: string | null;
}

export interface StaffHelpCallRow {
  help_id: number;
  help_code: string;
  topic: string;
  customer_note: string | null;
  status: string;
  created_at: string;
  service_point_name: string;
}

export interface StaffProductOption {
  product_id: number;
  product_name: string;
  floor_label: string;
  stock_quantity: number;
}

/**
 * Automatically keeps an active staff member's availability and location fresh
 * from the store layout/floors without requiring manual location confirmation.
 */
export function ensureAutoStaffPresence(userId: number): boolean {
  const store = getStore();
  const staff = store.users.find(
    (u) => u.user_id === userId && u.role === "Staff" && u.is_active === 1
  );
  if (!staff) return false;

  let changed = false;

  if (!staff.availability) {
    staff.availability = "Available";
    changed = true;
  }

  const areas = store.layout?.areas ?? [];
  const floors = locationOptions(store);

  if (!staff.current_area_id && areas.length > 0) {
    const defaultArea = areas[0];
    staff.current_area_id = defaultArea.id;
    staff.current_floor = defaultArea.floor;
    staff.current_section = defaultArea.section || defaultArea.name;
    changed = true;
  } else if (staff.current_floor == null && floors.length > 0) {
    staff.current_floor = floors[0].number;
    staff.current_section = floors[0].sections[0] ?? "";
    changed = true;
  }

  if (staff.availability === "Available") {
    const now = nowManilaSql();
    const prevMs = staff.location_updated_at ? parseManilaSqlTimestamp(staff.location_updated_at) : 0;
    if (!staff.location_updated_at || !Number.isFinite(prevMs) || Math.abs(Date.now() - prevMs) > 60_000) {
      staff.location_updated_at = now;
      changed = true;
    }
  }

  if (changed) {
    saveStore({ emitRealtime: false });
  }
  return changed;
}

export async function syncStaffChanges(): Promise<void> {
  saveStore();
  await syncStoreToSupabase();
}

export async function getStaffPortalData(
  authUser: AuthUser,
  filters: { priorityFilter?: string; statusFilter?: string } = {}
) {
  await ensureSupabaseHydrated();
  const autoUpdated = ensureAutoStaffPresence(authUser.user_id);
  if (autoUpdated) {
    const updatedStaff = getStore().users.find((u) => u.user_id === authUser.user_id);
    if (updatedStaff) await upsertUserToSupabase(updatedStaff);
    await syncStoreToSupabase();
  }

  const priorityFilter = filters.priorityFilter ?? "all";
  const statusFilter = filters.statusFilter ?? "open";
  const store = getStore();
  const staffMap = new Map(store.users.map((u) => [u.user_id, u.full_name]));
  const spMap = new Map(store.service_points.map((s) => [s.id, s.name]));

  let rawRows = store.requests.filter(
    (request) => request.assigned_staff_id === authUser.user_id
  );
  if (statusFilter === "open") {
    rawRows = rawRows.filter((r) => !["Delivered", "Cancelled"].includes(r.status));
  } else if (statusFilter !== "all") {
    rawRows = rawRows.filter((r) => r.status === statusFilter);
  }
  rawRows.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));

  let queueRows = hydrateRequestsBatch(rawRows);
  if (priorityFilter !== "all") {
    queueRows = queueRows.filter((r) => r.priority_class === priorityFilter);
  }

  const prioWeight: Record<string, number> = {
    High: 1,
    "Needs Review": 1,
    Normal: 2,
    Low: 3,
  };
  queueRows.sort((a, b) => {
    const wa = prioWeight[a.priority_class] ?? 2;
    const wb = prioWeight[b.priority_class] ?? 2;
    if (wa !== wb) return wa - wb;
    return a.created_at.localeCompare(b.created_at);
  });

  const openRows = store.requests.filter(
    (r) =>
      r.assigned_staff_id === authUser.user_id &&
      !["Delivered", "Cancelled"].includes(r.status)
  );
  const openQueue = hydrateRequestsBatch(openRows);
  openQueue.sort((a, b) => {
    const wa = prioWeight[a.priority_class] ?? 2;
    const wb = prioWeight[b.priority_class] ?? 2;
    if (wa !== wb) return wa - wb;
    return a.created_at.localeCompare(b.created_at);
  });

  const suggestedBatches = suggestBatches(authUser.user_id);
  const activeBatches: StaffBatchRow[] = store.batches
    .filter((batch) => batch.assigned_staff_id === authUser.user_id)
    .sort((a, b) => b.batch_id - a.batch_id)
    .slice(0, 20)
    .map((b) => ({
      batch_id: b.batch_id,
      floor_number: b.floor_number,
      section_summary: b.section_summary,
      handover_location: b.handover_location,
      batch_status: b.batch_status,
      total_requests: b.total_requests,
      created_at: b.created_at,
      staff_name: b.assigned_staff_id
        ? (staffMap.get(b.assigned_staff_id) ?? null)
        : null,
    }));

  const helpCalls: StaffHelpCallRow[] = [...store.help_calls]
    .sort((a, b) => b.help_id - a.help_id)
    .slice(0, 25)
    .map((h) => ({
      help_id: h.help_id,
      help_code: h.help_code,
      topic: h.topic,
      customer_note: h.customer_note,
      status: h.status,
      created_at: h.created_at,
      service_point_name: spMap.get(h.service_point_id) ?? "Service Desk",
    }));

  const openHelpCalls = helpCalls.filter((h) => h.status === "open");
  const servicePoints = getServicePoints();
  const products: StaffProductOption[] = store.products
    .filter((p) => p.is_active === 1 && p.stock_quantity > 0)
    .sort((a, b) => a.product_name.localeCompare(b.product_name))
    .map((p) => ({
      product_id: p.product_id,
      product_name: p.product_name,
      floor_label: p.floor_label,
      stock_quantity: p.stock_quantity,
    }));

  const presence =
    staffRoster(store).find((staff) => staff.user_id === authUser.user_id) ?? {
      user_id: authUser.user_id,
      full_name: authUser.full_name,
      is_active: 1,
      current_floor: null,
      current_section: "",
      area_id: null,
      area_name: null,
      availability: "Available" as const,
      location_updated_at: nowManilaSql(),
      fresh: true,
      eligible: true,
      active_requests: openRows.length,
    };

  return {
    presence,
    floors: locationOptions(store),
    areas: store.layout?.areas ?? [],
    layout: store.layout ?? null,
    queueRows,
    openQueue,
    kpiCounts: {
      openCount: openRows.length,
      pendingCount: openRows.filter((r) => r.status === "Pending").length,
      highCount: openQueue.filter((r) => r.priority_class === "High").length,
      batchCount: suggestedBatches.length,
      helpCount: openHelpCalls.length,
    },
    suggestedBatches,
    activeBatches,
    helpCalls,
    openHelpCalls,
    servicePoints,
    products,
  };
}
