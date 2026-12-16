import { addAuditLog, getStore, nowManilaSql } from "../db";

export const MAX_BATCH_SIZE = 4;

export interface SuggestedBatch {
  key: string;
  floor_number: number;
  handover_location: string;
  section_summary: string;
  request_ids: number[];
  request_codes: string[];
  total_items: number;
  highest_priority: string;
}

export function suggestBatches(staffUserId?: number): SuggestedBatch[] {
  const store = getStore();
  const prodById = new Map(store.products.map((p) => [p.product_id, p]));

  const latestMlByReq = new Map<number, string>();
  for (const ml of store.ml_records) {
    latestMlByReq.set(ml.request_id, ml.priority_class);
  }

  const openRows = store.requests
    .filter(
      (r) => r.batch_id === null && r.status === "Assigned" && r.assigned_staff_id !== null && (staffUserId === undefined || r.assigned_staff_id === staffUserId)
    )
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));

  const groups = new Map<
    string,
    Array<{
      request_id: number;
      request_code: string;
      handover_location: string;
      quantity: number;
      floor_number: number;
      section: string;
      priority_class: string;
    }>
  >();

  for (const r of openRows) {
    const prod = prodById.get(r.product_id);
    if (!prod) continue;
    const itemFloors = store.request_items.filter((item) => item.request_id === r.request_id).map((item) => prodById.get(item.product_id)?.floor_number);
    if (itemFloors.length === 0 || itemFloors.some((floor) => floor !== prod.floor_number)) continue;
    const key = `${r.assigned_staff_id}|${prod.floor_number}|${r.handover_location}`;
    const list = groups.get(key) ?? [];
    list.push({
      request_id: r.request_id,
      request_code: r.request_code,
      handover_location: r.handover_location,
      quantity: r.quantity,
      floor_number: prod.floor_number,
      section: prod.section,
      priority_class: latestMlByReq.get(r.request_id) ?? "Normal",
    });
    groups.set(key, list);
  }

  const prioRank: Record<string, number> = {
    Low: 1,
    Normal: 2,
    High: 3,
    "Needs Review": 3,
  };

  const suggestions: SuggestedBatch[] = [];
  for (const [key, groupRows] of groups.entries()) {
    if (groupRows.length < 2) continue;

    for (let i = 0; i < groupRows.length; i += MAX_BATCH_SIZE) {
      const chunk = groupRows.slice(i, i + MAX_BATCH_SIZE);
      if (chunk.length < 2) continue;

      const sections = new Set<string>();
      const reqIds: number[] = [];
      const reqCodes: string[] = [];
      let totalItems = 0;
      let bestPrio = "Low";

      for (const item of chunk) {
        sections.add(item.section);
        reqIds.push(item.request_id);
        reqCodes.push(item.request_code);
        totalItems += item.quantity;
        if ((prioRank[item.priority_class] ?? 1) > (prioRank[bestPrio] ?? 1)) {
          bestPrio = item.priority_class;
        }
      }

      suggestions.push({
        key,
        floor_number: chunk[0].floor_number,
        handover_location: chunk[0].handover_location,
        section_summary: Array.from(sections).join(", "),
        request_ids: reqIds,
        request_codes: reqCodes,
        total_items: totalItems,
        highest_priority: bestPrio,
      });
    }
  }

  return suggestions;
}

export function createRetrievalBatch(requestIds: number[], staffUserId: number): number {
  const cleanIds = Array.from(
    new Set(requestIds.map((id) => Number(id)).filter((id) => id > 0))
  );
  if (cleanIds.length < 2 || cleanIds.length > MAX_BATCH_SIZE) {
    throw new Error("Choose between 2 and 4 assigned requests for a batch.");
  }

  const store = getStore();
  const prodById = new Map(store.products.map((p) => [p.product_id, p]));
  const matched = store.requests.filter((r) => cleanIds.includes(r.request_id));
  if (matched.length !== cleanIds.length || matched.some((request) => request.assigned_staff_id !== staffUserId || request.status !== "Assigned" || request.batch_id !== null)) {
    throw new Error("Only your assigned, unbatched requests can be grouped. Refresh and try again.");
  }

  const firstProd = prodById.get(matched[0].product_id);
  const floor = firstProd?.floor_number ?? 1;
  const handover = matched[0].handover_location;
  if (matched.some((request) => request.handover_location !== handover || store.request_items.filter((item) => item.request_id === request.request_id).some((item) => prodById.get(item.product_id)?.floor_number !== floor))) {
    throw new Error("Batched requests must share a pickup floor and handover point.");
  }
  const sections = Array.from(
    new Set(matched.map((r) => prodById.get(r.product_id)?.section ?? "General"))
  ).join(", ");

  const now = nowManilaSql();
  const batchId = store.nextIds.batch_id++;

  store.batches.push({
    batch_id: batchId,
    assigned_staff_id: staffUserId,
    floor_number: floor,
    section_summary: sections,
    handover_location: handover,
    batch_status: "In Progress",
    total_requests: matched.length,
    created_at: now,
    completed_at: null,
  });

  for (const r of matched) {
    r.batch_id = batchId;
    if (r.assigned_staff_id === null) r.assigned_staff_id = staffUserId;
    if (r.status === "Pending") {
      r.status = "Assigned";
      r.status_id = 2;
    }
    r.updated_at = now;
  }

  addAuditLog({
    user_id: staffUserId,
    action: "Create Batch",
    entity_type: "Batch",
    entity_id: batchId,
    details: `Created retrieval batch #${batchId} with ${matched.length} requests on Floor ${floor}`,
  });

  return batchId;
}
