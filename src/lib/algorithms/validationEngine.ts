import { getStore, manilaDateOffsetSql } from "../db";
import { parseManilaSqlTimestamp } from "../helpers";

export interface ValidationItemInput {
  product_id: number;
  quantity: number;
}

export interface ValidationResult {
  ok: boolean;
  rule: string | null;
  message: string;
}

export const ValidationConfig = {
  MAX_QTY_PER_ITEM: 10,
  MAX_TOTAL_ITEMS: 20,
  DUPLICATE_WINDOW_SECONDS: 120,
  COOLDOWN_SECONDS: 30,
  MAX_ACTIVE_REQUESTS_PER_KIOSK: 3,
  THROTTLE_WINDOW_SECONDS: 600,
  THROTTLE_MAX_SUBMISSIONS: 5,
} as const;

export function validateAssistanceRequest(
  kioskId: string,
  items: ValidationItemInput[],
  servicePointId: number,
  isStaffAssisted = false
): ValidationResult {
  if (!items || items.length === 0) {
    return {
      ok: false,
      rule: "empty_basket",
      message: "Your basket is empty. Please add at least one product before submitting.",
    };
  }

  const store = getStore();
  let totalQty = 0;
  const productIds: number[] = [];

  for (const item of items) {
    const pid = Number(item.product_id ?? 0);
    const qty = Number(item.quantity ?? 0);

    if (pid <= 0 || qty <= 0) {
      return {
        ok: false,
        rule: "invalid_quantity",
        message: "Each selected item must have a quantity of at least 1.",
      };
    }

    if (qty > ValidationConfig.MAX_QTY_PER_ITEM) {
      return {
        ok: false,
        rule: "quantity_limit_item",
        message: `You can request up to ${ValidationConfig.MAX_QTY_PER_ITEM} units per item at the kiosk. Please ask a staff member for larger quantities.`,
      };
    }

    const product = store.products.find((p) => p.product_id === pid);
    if (!product || product.is_active !== 1) {
      return {
        ok: false,
        rule: "product_unavailable",
        message: "One of the selected items is no longer available in the catalog.",
      };
    }

    if (product.availability_status === "Out of Stock" || product.stock_quantity <= 0) {
      return {
        ok: false,
        rule: "out_of_stock",
        message: `${product.product_name} is currently out of stock. You can ask a staff member to check the stockroom.`,
      };
    }

    if (qty > product.stock_quantity) {
      return {
        ok: false,
        rule: "insufficient_stock",
        message: `Only ${product.stock_quantity} unit(s) of ${product.product_name} are currently in stock.`,
      };
    }

    totalQty += qty;
    productIds.push(pid);
  }

  if (totalQty > ValidationConfig.MAX_TOTAL_ITEMS) {
    return {
      ok: false,
      rule: "quantity_limit_total",
      message: `A kiosk request can include up to ${ValidationConfig.MAX_TOTAL_ITEMS} total items. Please ask a staff member for assistance with larger orders.`,
    };
  }

  if (isStaffAssisted) {
    return { ok: true, rule: null, message: "Valid" };
  }

  // 3. Active-request cap per kiosk session
  const activeCount = store.requests.filter(
    (r) => r.kiosk_id === kioskId && !["Delivered", "Cancelled"].includes(r.status)
  ).length;
  if (activeCount >= ValidationConfig.MAX_ACTIVE_REQUESTS_PER_KIOSK) {
    return {
      ok: false,
      rule: "active_request_cap",
      message: `You already have ${ValidationConfig.MAX_ACTIVE_REQUESTS_PER_KIOSK} active requests in progress. Please wait for one to be delivered or ask a staff member for help.`,
    };
  }

  // 4. Cooldown interval
  const kioskRequests = store.requests
    .filter((r) => r.kiosk_id === kioskId)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at) || b.request_id - a.request_id);
  const lastReq = kioskRequests[0];
  if (lastReq) {
    const elapsedSec = Math.floor(
      (Date.now() - parseManilaSqlTimestamp(lastReq.submitted_at)) / 1000
    );
    if (elapsedSec >= 0 && elapsedSec < ValidationConfig.COOLDOWN_SECONDS) {
      const wait = ValidationConfig.COOLDOWN_SECONDS - elapsedSec;
      return {
        ok: false,
        rule: "cooldown_active",
        message: `Please wait ${wait} second(s) before submitting another request, or ask a staff member for immediate help.`,
      };
    }
  }

  // 5. Request throttling within window
  const windowStart = manilaDateOffsetSql(-ValidationConfig.THROTTLE_WINDOW_SECONDS);
  const throttleCount = store.requests.filter(
    (r) => r.kiosk_id === kioskId && r.submitted_at >= windowStart
  ).length;
  if (throttleCount >= ValidationConfig.THROTTLE_MAX_SUBMISSIONS) {
    return {
      ok: false,
      rule: "rate_limited",
      message:
        "Too many requests were submitted in a short time. Please wait a few minutes or ask a staff member for help.",
    };
  }

  // 6. Duplicate detection
  const sortedPids = [...productIds].sort((a, b) => a - b);
  const dupWindow = manilaDateOffsetSql(-ValidationConfig.DUPLICATE_WINDOW_SECONDS);
  const recentReqs = store.requests.filter(
    (r) =>
      r.kiosk_id === kioskId &&
      r.service_point_id === servicePointId &&
      r.submitted_at >= dupWindow &&
      r.status !== "Cancelled"
  );
  for (const rec of recentReqs) {
    const recPids = store.request_items
      .filter((ri) => ri.request_id === rec.request_id)
      .map((ri) => ri.product_id)
      .sort((a, b) => a - b);
    if (
      recPids.length === sortedPids.length &&
      recPids.every((val, idx) => val === sortedPids[idx])
    ) {
      return {
        ok: false,
        rule: "duplicate_request",
        message:
          'A matching request for these items was already submitted moments ago. Check "Active Requests" or ask staff for help.',
      };
    }
  }

  return { ok: true, rule: null, message: "Valid" };
}
