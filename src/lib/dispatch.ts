import { addAuditLog, getStore, nowManilaSql, type InMemoryStore, type StoreRequest } from "./db";
import { hydrateRequestsBatch } from "./repositories";
import { emptyLayout, pickupRoute } from "./store-layout";
import { parseManilaSqlTimestamp } from "./helpers";

export const LOCATION_VALID_MS = 4 * 60 * 60 * 1000;
export const isOpenRequest = (request: StoreRequest) => !["Delivered", "Cancelled"].includes(request.status);

export class DispatchError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}

export function locationOptions(store: InMemoryStore = getStore()) {
  const floors = new Map<number, { number: number; label: string; sections: string[] }>();
  for (const floor of store.layout?.floors ?? []) floors.set(floor.number, { number: floor.number, label: floor.label, sections: [] });
  for (const product of store.products) {
    if (product.is_active !== 1) continue;
    const floor = floors.get(product.floor_number) ?? { number: product.floor_number, label: product.floor_label, sections: [] };
    if (product.section && !floor.sections.includes(product.section)) floor.sections.push(product.section);
    floors.set(floor.number, floor);
  }
  return [...floors.values()].sort((a, b) => a.number - b.number).map((floor) => ({ ...floor, sections: floor.sections.sort() }));
}

export function staffRoster(store: InMemoryStore = getStore(), now = Date.now()) {
  const knownFloors = new Set(locationOptions(store).map((floor) => floor.number));
  return store.users.filter((user) => user.role === "Staff").map((user) => {
    const updated = user.location_updated_at ? parseManilaSqlTimestamp(user.location_updated_at) : NaN;
    const fresh = Number.isFinite(updated) && now - updated < LOCATION_VALID_MS && now >= updated - 60000;
    const knownFloor = knownFloors.has(user.current_floor!);
    const availability = user.availability ?? "Offline";
    const area = user.current_area_id ? store.layout?.areas.find((area) => area.id === user.current_area_id) : store.layout?.areas.find((area) => area.floor === user.current_floor && !!area.section && area.section === user.current_section);
    return {
      user_id: user.user_id, full_name: user.full_name, is_active: user.is_active,
      current_floor: area?.floor ?? user.current_floor ?? null, current_section: area?.section || user.current_section || "",
      area_id: area?.id ?? null, area_name: area?.name ?? null,
      availability, location_updated_at: user.location_updated_at ?? null,
      fresh, eligible: user.is_active === 1 && availability === "Available" && fresh && knownFloor && !!area,
      active_requests: store.requests.filter((request) => isOpenRequest(request) && request.assigned_staff_id === user.user_id).length,
    };
  });
}
export type DispatchStaff = ReturnType<typeof staffRoster>[number];
export type FloorOption = ReturnType<typeof locationOptions>[number];

export function pickupStops(requestId: number, store: InMemoryStore = getStore()) {
  return store.request_items.filter((item) => item.request_id === requestId).map((item) => {
    const product = store.products.find((candidate) => candidate.product_id === item.product_id);
    return {
      product_id: item.product_id, name: item.product_name_snapshot, quantity: item.quantity,
      floor: product?.floor_number ?? null, floor_label: product?.floor_label || "Location unknown",
      section: product?.section || "", aisle: product?.aisle || "", shelf: product?.shelf_height || "", bin: product?.bin_location || "",
      known: !!product && Number.isFinite(product.floor_number) && !!product.section,
    };
  });
}

function rankForStops(stops: ReturnType<typeof pickupStops>, store: InMemoryStore, now: number) {
  if (!stops.length || stops.some((stop) => !stop.known)) return [];
  const layout = store.layout ?? emptyLayout();
  const areas = stops.map((stop) => layout.areas.find((area) => area.floor === stop.floor && area.section === stop.section && !!area.section));
  if (areas.some((area) => !area)) return [];
  return staffRoster(store, now).filter((staff) => staff.eligible && staff.area_id).flatMap((staff) => {
    const route = pickupRoute(layout, staff.area_id!, areas.map((area) => area!.id));
    if (!route) return [];
    return [{ ...staff, route, reason: `${route.first_distance_m < 0.1 ? "Already in a pickup area" : `${Math.round(route.first_distance_m)} m to nearest pickup`} · configured walking paths` }];
  }).sort((a, b) => a.route.first_distance_m - b.route.first_distance_m || a.active_requests - b.active_requests || a.route.total_distance_m - b.route.total_distance_m || a.user_id - b.user_id);
}

export function rankedStaff(requestId: number, store: InMemoryStore = getStore(), now = Date.now()) {
  return rankForStops(pickupStops(requestId, store), store, now);
}

export function mapCatalog(store: InMemoryStore = getStore(), now = Date.now(), includeCandidates = true) {
  return store.products.filter((product) => product.is_active === 1).map((product) => {
    const stop = { product_id: product.product_id, name: product.product_name, quantity: 1, floor: product.floor_number, floor_label: product.floor_label, section: product.section || "", aisle: product.aisle || "", shelf: product.shelf_height || "", bin: product.bin_location || "", known: Number.isFinite(product.floor_number) && !!product.section };
    return { ...stop, stock: product.stock_quantity, candidates: includeCandidates ? rankForStops([stop], store, now) : [] };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function dispatchFeed() {
  const store = getStore();
  const requests = hydrateRequestsBatch(store.requests.filter(isOpenRequest));
  const priority: Record<string, number> = { High: 0, "Needs Review": 0, Normal: 1, Low: 2 };
  requests.sort((a, b) => Number(a.assigned_staff_id !== null) - Number(b.assigned_staff_id !== null) || (priority[a.priority_class] ?? 1) - (priority[b.priority_class] ?? 1) || a.created_at.localeCompare(b.created_at));
  return {
    requests: requests.map((request) => ({ ...request, stops: pickupStops(request.request_id), candidates: rankedStaff(request.request_id) })),
    staff: staffRoster(), floors: locationOptions(), products: mapCatalog(store, Date.now(), false),
    counts: {
      waiting: requests.filter((request) => request.assigned_staff_id === null).length,
      assigned: requests.filter((request) => request.assigned_staff_id !== null).length,
      available: staffRoster().filter((staff) => staff.eligible).length,
      help: store.help_calls.filter((call) => call.status === "open").length,
    },
    layout: store.layout ?? emptyLayout(),
    updated_at: nowManilaSql(),
  };
}
export type DispatchFeed = ReturnType<typeof dispatchFeed>;

export function updateStaffPresence(userId: number, floor: number, section: string, availability: string, areaId?: string, actorId = userId) {
  const user = getStore().users.find((candidate) => candidate.user_id === userId && candidate.role === "Staff" && candidate.is_active === 1);
  if (!user) throw new DispatchError("Active staff account not found.", 404);
  const area = areaId ? getStore().layout?.areas.find((area) => area.id === areaId) : getStore().layout?.areas.find((area) => area.floor === floor && area.section === section && !!section);
  if (areaId && !area) throw new DispatchError("Select an existing area on the saved map.");
  if (area) { floor = area.floor; section = area.section || area.name; }
  const option = locationOptions().find((candidate) => candidate.number === floor);
  if (!option || (!area && section && !option.sections.includes(section))) throw new DispatchError("Select a valid floor and section.");
  if (!["Available", "Busy", "Offline"].includes(availability)) throw new DispatchError("Choose a valid availability.");
  user.current_area_id = area?.id ?? null;
  user.current_floor = floor; user.current_section = section; user.availability = availability as "Available" | "Busy" | "Offline"; user.location_updated_at = nowManilaSql();
  addAuditLog({ user_id: actorId, action: "Update Staff Location", entity_type: "User", entity_id: userId, details: `Floor ${floor}${section ? `, ${section}` : ""}; ${availability}.` });
}

export function assignRequest(adminId: number, requestId: number, staffId: number, expectedStaffId: number | null, expectedStatus: string) {
  const store = getStore();
  const request = store.requests.find((candidate) => candidate.request_id === requestId);
  if (!request) throw new DispatchError("Request not found.", 404);
  if (request.assigned_staff_id !== expectedStaffId || request.status !== expectedStatus) throw new DispatchError("This request changed. Refresh and review the current assignment.", 409);
  if (!isOpenRequest(request) || !["Pending", "Assigned"].includes(request.status) || request.batch_id !== null) throw new DispatchError("Only waiting or assigned, unbatched requests can be reassigned.", 409);
  const staff = rankedStaff(requestId).find((candidate) => candidate.user_id === staffId);
  if (!staff) throw new DispatchError("Staff need a current mapped area, availability, and a connected walking path to every pickup location. Refresh the recommendations.", 409);
  const previous = request.assigned_staff_id;
  request.assigned_staff_id = staffId; request.status = "Assigned";
  request.status_id = store.request_statuses.find((status) => status.label === "Assigned")?.id ?? 2;
  request.updated_at = nowManilaSql();
  addAuditLog({ user_id: adminId, action: previous === null ? "Dispatch Request" : "Reassign Request", entity_type: "Request", entity_id: requestId, details: `${request.request_code} assigned to ${staff.full_name}. ${staff.reason}. Previous staff: ${previous ?? "none"}.` });
  return staff;
}

export function autoAssignPendingRequests(actorId = 0): number {
  const store = getStore();
  const adminId = actorId || store.users.find((u) => u.role === "Administrator")?.user_id || 1;
  let assignedCount = 0;
  for (const req of store.requests) {
    if (req.status !== "Pending" || req.assigned_staff_id !== null || req.batch_id !== null) continue;
    const candidates = rankedStaff(req.request_id, store);
    if (candidates.length === 0) continue;
    try {
      assignRequest(adminId, req.request_id, candidates[0].user_id, null, "Pending");
      assignedCount++;
    } catch {
      // Skip if concurrently updated
    }
  }
  return assignedCount;
}
