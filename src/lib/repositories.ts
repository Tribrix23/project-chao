import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BROWSE_PAGE_SIZE } from "./config";
import {
  addAuditLog,
  saveStore,
  getStore,
  nowManilaSql,
  type StoreProduct,
  type StoreRequest,
} from "./db";
import {
  availabilityLabel,
  calculateLineSubtotal,
  centavosToDecimal,
  decimalToCentavos,
  effectiveAvailability,
  isProductPurchasable,
  ProductRecord,
  sumDecimalAmounts,
} from "./helpers";
import {
  extractFeaturesFromDb,
  MODEL_VERSION,
  predictPriority,
} from "./algorithms/randomForestPriority";
import { validateAssistanceRequest } from "./algorithms/validationEngine";

export interface CategoryRecord {
  id: number;
  slug: string;
  name: string;
}

export interface ServicePointRecord {
  id: number;
  code: string;
  name: string;
  floor_label: string;
  description: string;
}

export interface RequestStatusRecord {
  id: number;
  code: string;
  label: string;
  badge_description: string;
  stage_order: number;
  is_terminal: number;
}

export interface BasketItem {
  product_id: number;
  name: string;
  brand: string | null;
  category_slug: string;
  price: string;
  quantity: number;
  stock_quantity: number;
  effective_availability: string;
  subtotal: string;
  image_path: string | null;
  issue: string | null;
}

export interface BasketSummary {
  items: BasketItem[];
  item_count: number;
  line_count: number;
  total_amount: string;
  has_issues: boolean;
  issues: string[];
}

export interface HydratedRequestItem {
  product_id: number;
  product_name_snapshot: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
  floor_label: string;
  section: string;
  aisle: string;
  shelf_height: string;
  bin_location: string;
}

export interface HydratedRequest {
  id: number;
  request_id: number;
  request_code: string;
  kiosk_id: string;
  session_token: string;
  service_point_id: number;
  service_point_name: string;
  service_point_floor: string;
  status: string;
  status_code: string;
  status_label: string;
  badge_description: string;
  stage_order: number;
  is_terminal: number;
  assigned_staff_id: number | null;
  assigned_staff_name: string | null;
  batch_id: number | null;
  customer_name: string | null;
  customer_note: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
  requests_ahead: number;
  total_amount: string;
  recalculated_total: string;
  total_items: number;
  items: HydratedRequestItem[];
  priority_class: string;
  confidence_score: number;
  contributing_factors: string;
}

export function mapStoreProduct(row: StoreProduct): ProductRecord {
  let mappedStatus: "available" | "low_stock" | "out_of_stock" = "out_of_stock";
  if (row.availability_status === "Available") mappedStatus = "available";
  else if (row.availability_status === "Low Stock") mappedStatus = "low_stock";

  return {
    id: row.product_id,
    product_id: row.product_id,
    sku: row.sku,
    name: row.product_name,
    product_name: row.product_name,
    category_name: row.category,
    category_slug: row.category_slug,
    brand: row.brand,
    description: row.description,
    price: Number(row.price).toFixed(2),
    stock_quantity: row.stock_quantity,
    low_stock_threshold: row.low_stock_threshold,
    availability_status: mappedStatus,
    raw_availability_status: row.availability_status,
    floor_number: row.floor_number,
    floor_label: row.floor_label,
    section_label: row.section,
    aisle_label: row.aisle ?? "",
    shelf_label: row.shelf_height ?? "",
    bin_location: row.bin_location,
    location_note: row.location_note,
    image_path: row.image_path,
    is_active: row.is_active,
  };
}

export function getCategories(): CategoryRecord[] {
  return [...getStore().categories]
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
}

export function getFloors(): string[] {
  const seen = new Map<string, number>();
  for (const p of getStore().products) {
    if (p.is_active === 1 && !seen.has(p.floor_label)) {
      seen.set(p.floor_label, p.floor_number);
    }
  }
  return Array.from(seen.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([label]) => label);
}

export function getTotalCatalogCount(): number {
  return getStore().products.filter((p) => p.is_active === 1).length;
}

export interface ProductFilters {
  q?: string;
  category?: string;
  floor?: string;
  availability?: string;
  sort?: string;
}

export function queryProducts(
  filters: ProductFilters,
  limit = BROWSE_PAGE_SIZE,
  offset = 0
): { items: ProductRecord[]; total_filtered: number; has_more: boolean } {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const safeOffset = Math.max(0, offset);

  const q = (filters.q ?? "").trim().toLowerCase();
  const category = (filters.category ?? "all").trim();
  const floor = (filters.floor ?? "all").trim();
  const availability = (filters.availability ?? "all").trim();
  const sort = (filters.sort ?? "name_asc").trim();

  let list = getStore().products.filter((p) => p.is_active === 1);

  if (q !== "") {
    list = list.filter((p) =>
      [
        p.product_name,
        p.brand ?? "",
        p.description ?? "",
        p.category,
        p.section,
        p.sku,
      ].some((field) => field.toLowerCase().includes(q))
    );
  }

  if (category !== "" && category !== "all") {
    list = list.filter((p) => p.category_slug === category);
  }

  if (floor !== "" && floor !== "all") {
    list = list.filter((p) => p.floor_label === floor);
  }

  if (availability === "in_stock") {
    list = list.filter(
      (p) => p.stock_quantity > 0 && p.availability_status !== "Out of Stock"
    );
  } else if (availability === "available") {
    list = list.filter(
      (p) =>
        p.stock_quantity > p.low_stock_threshold &&
        p.availability_status === "Available"
    );
  } else if (availability === "low_stock") {
    list = list.filter(
      (p) =>
        p.stock_quantity > 0 &&
        (p.availability_status === "Low Stock" ||
          p.stock_quantity <= p.low_stock_threshold)
    );
  } else if (availability === "out_of_stock") {
    list = list.filter(
      (p) => p.stock_quantity <= 0 || p.availability_status === "Out of Stock"
    );
  }

  const sorted = [...list];
  if (sort === "name_desc") {
    sorted.sort((a, b) => b.product_name.localeCompare(a.product_name));
  } else if (sort === "price_asc") {
    sorted.sort(
      (a, b) => a.price - b.price || a.product_name.localeCompare(b.product_name)
    );
  } else if (sort === "price_desc") {
    sorted.sort(
      (a, b) => b.price - a.price || a.product_name.localeCompare(b.product_name)
    );
  } else if (sort === "availability") {
    const rank = (p: StoreProduct) =>
      p.stock_quantity <= 0 ? 3 : p.stock_quantity <= p.low_stock_threshold ? 2 : 1;
    sorted.sort(
      (a, b) => rank(a) - rank(b) || a.product_name.localeCompare(b.product_name)
    );
  } else {
    sorted.sort((a, b) => a.product_name.localeCompare(b.product_name));
  }

  const totalFiltered = sorted.length;
  const pageItems = sorted
    .slice(safeOffset, safeOffset + safeLimit)
    .map(mapStoreProduct);

  return {
    items: pageItems,
    total_filtered: totalFiltered,
    has_more: safeOffset + pageItems.length < totalFiltered,
  };
}

export function getProductById(productId: number): ProductRecord | null {
  if (productId <= 0) return null;
  const row = getStore().products.find(
    (p) => p.product_id === productId && p.is_active === 1
  );
  return row ? mapStoreProduct(row) : null;
}

export function getBasketSummary(basketMap: Record<number, number>): BasketSummary {
  const entries = Object.entries(basketMap)
    .map(([k, v]) => [Number(k), Number(v)] as const)
    .filter(([pid, qty]) => pid > 0 && qty > 0);

  if (entries.length === 0) {
    return {
      items: [],
      item_count: 0,
      line_count: 0,
      total_amount: "0.00",
      has_issues: false,
      issues: [],
    };
  }

  const store = getStore();
  const byId = new Map(store.products.map((p) => [p.product_id, mapStoreProduct(p)]));

  const items: BasketItem[] = [];
  const subtotals: string[] = [];
  const issues: string[] = [];
  let itemCount = 0;

  for (const [pid, qty] of entries) {
    const product = byId.get(pid);
    if (!product) {
      issues.push("An item in your basket is no longer in the catalog.");
      continue;
    }

    const avail = effectiveAvailability(product);
    const stock = product.stock_quantity;
    let issue: string | null = null;
    if (avail === "out_of_stock" || stock <= 0) {
      issue = `${product.name} is currently out of stock.`;
      issues.push(issue);
    } else if (qty > stock) {
      issue = `Only ${stock} unit(s) of ${product.name} are available right now.`;
      issues.push(issue);
    } else if (qty > 10) {
      issue = `Maximum 10 units per item at the kiosk (${product.name}).`;
      issues.push(issue);
    }

    const subtotal = calculateLineSubtotal(product.price, qty);
    subtotals.push(subtotal);
    itemCount += qty;

    items.push({
      product_id: pid,
      name: product.name,
      brand: product.brand,
      category_slug: product.category_slug,
      price: product.price,
      quantity: qty,
      stock_quantity: stock,
      effective_availability: avail,
      subtotal,
      image_path: product.image_path,
      issue,
    });
  }

  return {
    items,
    item_count: itemCount,
    line_count: items.length,
    total_amount: sumDecimalAmounts(subtotals),
    has_issues: issues.length > 0,
    issues,
  };
}

export function getServicePoints(): ServicePointRecord[] {
  return [...getStore().service_points]
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    .map((sp) => ({
      id: sp.id,
      code: sp.code,
      name: sp.name,
      floor_label: sp.floor_label,
      description: sp.description ?? "",
    }));
}

export function getServicePointById(id: number): ServicePointRecord | null {
  return getServicePoints().find((sp) => sp.id === id) ?? null;
}

export function getAllRequestStatuses(): RequestStatusRecord[] {
  return [...getStore().request_statuses]
    .sort((a, b) => a.stage_order - b.stage_order || a.id - b.id)
    .map((st) => ({ ...st }));
}

export function hydrateRequestsBatch(rows: StoreRequest[]): HydratedRequest[] {
  if (rows.length === 0) return [];

  const store = getStore();
  const spMap = new Map(getServicePoints().map((sp) => [sp.id, sp]));
  const stMap = new Map<string, RequestStatusRecord>();
  for (const st of getAllRequestStatuses()) {
    stMap.set(st.label.toLowerCase(), st);
    stMap.set(st.code.toLowerCase(), st);
  }
  const staffMap = new Map(store.users.map((u) => [u.user_id, u.full_name]));
  const prodMap = new Map(store.products.map((p) => [p.product_id, p]));

  const itemsByReq = new Map<number, HydratedRequestItem[]>();
  for (const ri of store.request_items) {
    const p = prodMap.get(ri.product_id);
    const list = itemsByReq.get(ri.request_id) ?? [];
    list.push({
      product_id: ri.product_id,
      product_name_snapshot: ri.product_name_snapshot,
      unit_price: Number(ri.unit_price).toFixed(2),
      quantity: ri.quantity,
      subtotal: Number(ri.subtotal).toFixed(2),
      floor_label: p?.floor_label ?? "",
      section: p?.section ?? "",
      aisle: p?.aisle ?? "",
      shelf_height: p?.shelf_height ?? "",
      bin_location: p?.bin_location ?? "",
    });
    itemsByReq.set(ri.request_id, list);
  }

  const mlByReq = new Map<number, (typeof store.ml_records)[number]>();
  for (const m of [...store.ml_records].sort((a, b) => a.ml_record_id - b.ml_record_id)) {
    mlByReq.set(m.request_id, m);
  }

  const activeTimes = store.requests
    .filter((r) => !["Delivered", "Cancelled"].includes(r.status))
    .map((r) => r.submitted_at)
    .sort((a, b) => a.localeCompare(b));

  return rows.map((row) => {
    const sp = spMap.get(row.service_point_id) ?? {
      id: 1,
      code: "counter",
      name: row.handover_location || "Service Desk",
      floor_label: "Ground Floor",
      description: "",
    };
    const st = stMap.get(row.status.toLowerCase()) ?? {
      id: 1,
      code: "pending",
      label: row.status,
      badge_description: row.status,
      stage_order: 1,
      is_terminal: 0,
    };

    const items = itemsByReq.get(row.request_id) ?? [];
    const ml = mlByReq.get(row.request_id);
    const staffName = row.assigned_staff_id
      ? (staffMap.get(row.assigned_staff_id) ?? null)
      : null;

    let requestsAhead = 0;
    if (st.is_terminal === 0 && row.status !== "Cancelled") {
      for (const ts of activeTimes) {
        if (ts < row.submitted_at) requestsAhead += 1;
        else break;
      }
    }

    const recalculatedTotal = sumDecimalAmounts(items.map((i) => i.subtotal));
    const totalItems = items.reduce((acc, i) => acc + i.quantity, 0);

    return {
      id: row.request_id,
      request_id: row.request_id,
      request_code: row.request_code,
      kiosk_id: row.kiosk_id,
      session_token: row.kiosk_id,
      service_point_id: row.service_point_id,
      service_point_name: sp.name,
      service_point_floor: sp.floor_label,
      status: row.status,
      status_code: st.code,
      status_label: st.label,
      badge_description: row.status === "Pending" ? "Admin is reviewing your request and arranging a staff assignment." : st.badge_description,
      stage_order: st.stage_order,
      is_terminal: st.is_terminal,
      assigned_staff_id: row.assigned_staff_id,
      assigned_staff_name: staffName,
      batch_id: row.batch_id,
      customer_name: row.customer_name,
      customer_note: row.customer_note,
      cancellation_reason: row.cancellation_reason,
      created_at: row.submitted_at,
      updated_at: row.updated_at ?? row.submitted_at,
      delivered_at: row.delivered_at,
      requests_ahead: requestsAhead,
      total_amount: recalculatedTotal,
      recalculated_total: recalculatedTotal,
      total_items: totalItems,
      items,
      priority_class: ml ? ml.priority_class : "Normal",
      confidence_score: ml ? Number(ml.confidence_score ?? 0.75) : 0.75,
      contributing_factors: ml ? (ml.contributing_factors ?? "") : "",
    };
  });
}

export function countActiveRequests(): number {
  return getStore().requests.filter(
    (r) => !["Delivered", "Cancelled"].includes(r.status)
  ).length;
}

export function listActiveRequests(limit = 50): HydratedRequest[] {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const rows = getStore()
    .requests.filter((r) => !["Delivered", "Cancelled"].includes(r.status))
    .sort(
      (a, b) =>
        b.submitted_at.localeCompare(a.submitted_at) || b.request_id - a.request_id
    )
    .slice(0, safeLimit);
  return hydrateRequestsBatch(rows);
}

export function getRequestByCode(rawCode: string): HydratedRequest | null {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return null;
  const row = getStore().requests.find(
    (r) => r.request_code.toUpperCase() === normalized
  );
  return row ? (hydrateRequestsBatch([row])[0] ?? null) : null;
}

function generateUniqueCode(
  kind: "request" | "help",
  prefix: string
): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const store = getStore();
  const exists = (code: string) =>
    kind === "request"
      ? store.requests.some((r) => r.request_code === code)
      : store.help_calls.some((h) => h.help_code === code);

  for (let attempt = 0; attempt < 25; attempt++) {
    let suffix = "";
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const code = prefix + suffix;
    if (!exists(code)) return code;
  }
  return prefix + crypto.randomBytes(3).toString("hex").toUpperCase();
}

export function submitAssistanceRequest(params: {
  sessionToken: string;
  basketMap: Record<number, number>;
  servicePointId: number;
  submissionToken: string;
  customerName?: string | null;
  customerNote?: string | null;
  submittedByStaffId?: number | null;
}): {
  ok: boolean;
  duplicate?: boolean;
  request_code?: string;
  rule?: string | null;
  message: string;
} {
  const token = params.submissionToken.trim();
  if (!token) {
    return { ok: false, message: "Missing submission token. Please try again." };
  }

  const store = getStore();
  const existing = store.requests.find((r) => r.idempotency_key === token);
  if (existing) {
    return {
      ok: true,
      duplicate: true,
      request_code: existing.request_code,
      message: "Your request was already submitted.",
    };
  }

  const sp = getServicePointById(params.servicePointId);
  if (!sp) {
    return { ok: false, message: "Please select a valid handover point." };
  }

  const basket = getBasketSummary(params.basketMap);
  const validation = validateAssistanceRequest(
    params.sessionToken,
    basket.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    params.servicePointId,
    params.submittedByStaffId != null
  );
  if (!validation.ok) {
    return {
      ok: false,
      rule: validation.rule,
      message: validation.message,
    };
  }

  const validatedItems = basket.items.map((item) => {
    const unitPrice = centavosToDecimal(decimalToCentavos(item.price));
    const subtotal = calculateLineSubtotal(unitPrice, item.quantity);
    return {
      product_id: item.product_id,
      product_name_snapshot: item.name,
      unit_price: Number(unitPrice),
      quantity: item.quantity,
      subtotal: Number(subtotal),
    };
  });

  const totalQty = validatedItems.reduce((acc, i) => acc + i.quantity, 0);
  const requestCode = generateUniqueCode("request", "SA-");
  const now = nowManilaSql();
  const cleanName = (params.customerName ?? "").trim().slice(0, 60) || null;
  const cleanNote = (params.customerNote ?? "").trim().slice(0, 255) || null;
  const primaryProductId = validatedItems[0].product_id;

  const newReqId = store.nextIds.request_id++;
  store.requests.push({
    request_id: newReqId,
    request_code: requestCode,
    idempotency_key: token,
    kiosk_id: params.sessionToken,
    customer_name: cleanName,
    customer_note: cleanNote,
    submitted_by_staff_id: params.submittedByStaffId ?? null,
    product_id: primaryProductId,
    assigned_staff_id: null,
    batch_id: null,
    quantity: totalQty,
    handover_location: sp.name,
    service_point_id: params.servicePointId,
    status: "Pending",
    status_id: 1,
    validation_result: "Valid",
    cancellation_reason: null,
    submitted_at: now,
    updated_at: now,
    delivered_at: null,
  });

  for (const vi of validatedItems) {
    store.request_items.push({
      request_id: newReqId,
      ...vi,
    });
    const prod = store.products.find((p) => p.product_id === vi.product_id);
    if (prod) {
      prod.stock_quantity = Math.max(0, prod.stock_quantity - vi.quantity);
      prod.availability_status =
        prod.stock_quantity <= 0
          ? "Out of Stock"
          : prod.stock_quantity <= prod.low_stock_threshold
          ? "Low Stock"
          : "Available";
    }
  }

  addAuditLog({
    user_id: params.submittedByStaffId ?? null,
    action:
      params.submittedByStaffId != null ? "Staff-Assisted Request" : "Submit Request",
    entity_type: "Request",
    entity_id: newReqId,
    details: `Submitted request ${requestCode} (${totalQty} items) for ${sp.name}`,
  });

  const features = extractFeaturesFromDb({ request_id: newReqId, submitted_at: now });
  const prediction = predictPriority(features);
  store.ml_records.push({
    ml_record_id: store.nextIds.ml_record_id++,
    request_id: newReqId,
    reviewed_by: null,
    model_version: MODEL_VERSION,
    priority_class: prediction.priority_class,
    confidence_score: prediction.confidence_score,
    contributing_factors: prediction.contributing_factors,
    anomaly_score: 0.05,
    anomaly_flag: "Normal",
    review_status: "Not Required",
    cluster_label: `Wait ${Math.round(features.waiting_time_min)}m · F${features.floor_number}`,
    created_at: now,
  });

  saveStore();
  return {
    ok: true,
    duplicate: false,
    request_code: requestCode,
    message: `Request ${requestCode} submitted successfully.`,
  };
}

export function createStaffHelpRequest(
  sessionToken: string,
  servicePointId: number,
  topic: string,
  customerNote?: string | null
): { ok: boolean; help_code?: string; message: string } {
  const sp = getServicePointById(servicePointId);
  if (!sp) {
    return {
      ok: false,
      message: "Please select a handover point where staff can meet you.",
    };
  }
  const cleanTopic = topic.trim();
  if (!cleanTopic) {
    return { ok: false, message: "Please choose a help topic." };
  }
  const helpCode = generateUniqueCode("help", "HLP-");
  const now = nowManilaSql();
  const cleanNote = (customerNote ?? "").trim().slice(0, 255) || null;

  const store = getStore();
  const helpId = store.nextIds.help_id++;
  store.help_calls.push({
    help_id: helpId,
    help_code: helpCode,
    kiosk_id: sessionToken,
    service_point_id: servicePointId,
    topic: cleanTopic.slice(0, 120),
    customer_note: cleanNote,
    status: "open",
    created_at: now,
  });

  addAuditLog({
    user_id: null,
    action: "Help Call",
    entity_type: "HelpCall",
    entity_id: helpId,
    details: `Customer requested staff help (${helpCode}) at ${sp.name}`,
  });

  return {
    ok: true,
    help_code: helpCode,
    message: `Help request ${helpCode} logged. Please stay near ${sp.name}.`,
  };
}

export interface HelpCallRecord {
  help_code: string;
  topic: string;
  customer_note: string | null;
  status: string;
  created_at: string;
  service_point_name: string;
}

export function getRecentHelpCalls(sessionToken: string, limit = 5): HelpCallRecord[] {
  const store = getStore();
  const spMap = new Map(store.service_points.map((sp) => [sp.id, sp.name]));
  return store.help_calls
    .filter((hc) => hc.kiosk_id === sessionToken)
    .sort((a, b) => b.help_id - a.help_id)
    .slice(0, limit)
    .map((hc) => ({
      help_code: hc.help_code,
      topic: hc.topic,
      customer_note: hc.customer_note,
      status: hc.status,
      created_at: hc.created_at,
      service_point_name: spMap.get(hc.service_point_id) ?? "Service Desk",
    }));
}

export function resolveProductImage(imagePath: string | null | undefined): string | null {
  if (!imagePath) return null;
  const trimmed = imagePath.trim();
  if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..")) return null;
  const publicPath = path.join(process.cwd(), "public", ...clean.split("/"));
  if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
    return `/${clean}`;
  }
  const bucketBase = (process.env.S3_PUBLIC_URL?.trim() || "https://bucket-smartassist.devctr.com").replace(/\/+$/, "");
  return `${bucketBase}/${clean}`;
}

export { availabilityLabel, isProductPurchasable };
