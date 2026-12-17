import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { dispatchFeed } from "@/lib/dispatch";
import { evaluateAgainstBaseline } from "@/lib/algorithms/randomForestPriority";
import { ensureSupabaseHydrated, getStore, manilaDaysAgoDate, todayManilaDate } from "@/lib/db";
import { parseManilaSqlTimestamp } from "@/lib/helpers";
import { getCategories } from "@/lib/repositories";
import { getAuthUser } from "@/lib/session";
import {
  AdminClient,
  type AdminAnalyticsData,
  type AdminAuditRow,
  type AdminCatalogProduct,
  type AdminStaffAccount,
} from "./AdminClient";

export const metadata: Metadata = {
  title: "Admin Console",
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    from?: string;
    to?: string;
    pq?: string;
  }>;
}) {
  const authUser = await getAuthUser();
  if (!authUser || authUser.role !== "Administrator") {
    redirect("/admin-login");
  }
  await ensureSupabaseHydrated(true);

  const sp = await searchParams;
  const activeTab = ["dispatch", "analytics", "model", "catalog", "staff", "audit"].includes(
    sp.tab ?? ""
  )
    ? String(sp.tab)
    : "dispatch";

  const dateFrom = sp.from || manilaDaysAgoDate(30);
  const dateTo = sp.to || todayManilaDate();
  const fromDt = `${dateFrom} 00:00:00`;
  const toDt = `${dateTo} 23:59:59`;
  const prodQ = (sp.pq ?? "").trim();

  const store = getStore();

  let analytics: AdminAnalyticsData | null = null;
  if (activeTab === "analytics") {
    const reqsInRange = store.requests.filter(
      (r) => r.submitted_at >= fromDt && r.submitted_at <= toDt
    );
    const totalRequests = reqsInRange.length;
    const deliveredCount = reqsInRange.filter((r) => r.status === "Delivered").length;
    const batchesCount = store.batches.filter(
      (b) => b.created_at >= fromDt && b.created_at <= toDt
    ).length;

    let waitSum = 0;
    for (const wr of reqsInRange) {
      const startMs = parseManilaSqlTimestamp(wr.submitted_at);
      const endMs = wr.delivered_at
        ? parseManilaSqlTimestamp(wr.delivered_at)
        : Date.now();
      waitSum += Math.max(0, (endMs - startMs) / 60000);
    }
    const avgWaitMin =
      reqsInRange.length > 0 ? Number((waitSum / reqsInRange.length).toFixed(1)) : 0;

    const mlByReq = new Map<number, string>();
    for (const m of [...store.ml_records].sort((a, b) => a.ml_record_id - b.ml_record_id)) {
      mlByReq.set(m.request_id, m.priority_class);
    }
    const prodById = new Map(store.products.map((p) => [p.product_id, p]));

    const prioMatrix: Record<string, Record<string, number>> = {
      High: { Pending: 0, Active: 0, Delivered: 0, Cancelled: 0 },
      Normal: { Pending: 0, Active: 0, Delivered: 0, Cancelled: 0 },
      Low: { Pending: 0, Active: 0, Delivered: 0, Cancelled: 0 },
    };

    const floorMap = new Map<
      number,
      { floor_number: number; High: number; Normal: number; Low: number; total: number }
    >();
    const dailyMap = new Map<string, number>();
    const hourMap = new Map<string, number>();

    let highPrioCount = 0;
    for (const r of reqsInRange) {
      const rawPrio = mlByReq.get(r.request_id) ?? "Normal";
      const pc = ["High", "Normal", "Low"].includes(rawPrio) ? rawPrio : "Normal";
      if (pc === "High") highPrioCount++;

      if (r.status === "Pending") prioMatrix[pc].Pending++;
      else if (r.status === "Delivered") prioMatrix[pc].Delivered++;
      else if (r.status === "Cancelled") prioMatrix[pc].Cancelled++;
      else prioMatrix[pc].Active++;

      const floorNum = prodById.get(r.product_id)?.floor_number ?? 1;
      const fh = floorMap.get(floorNum) ?? {
        floor_number: floorNum,
        High: 0,
        Normal: 0,
        Low: 0,
        total: 0,
      };
      if (pc === "High") fh.High++;
      else if (pc === "Low") fh.Low++;
      else fh.Normal++;
      fh.total++;
      floorMap.set(floorNum, fh);

      const day = r.submitted_at.slice(0, 10);
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + 1);

      const hr = r.submitted_at.slice(11, 13);
      hourMap.set(hr, (hourMap.get(hr) ?? 0) + 1);
    }

    const floorHeatmap = Array.from(floorMap.values()).sort(
      (a, b) => a.floor_number - b.floor_number
    );
    const dailyRows = Array.from(dailyMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 7)
      .map(([day, total]) => ({ day, total }));
    const peakHours = Array.from(hourMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([hr, total]) => ({ hr, total }));

    const reqIdSet = new Set(reqsInRange.map((r) => r.request_id));
    const trendMap = new Map<
      string,
      { product_name: string; total_qty: number; reqIds: Set<number> }
    >();
    for (const ri of store.request_items) {
      if (!reqIdSet.has(ri.request_id)) continue;
      const cur = trendMap.get(ri.product_name_snapshot) ?? {
        product_name: ri.product_name_snapshot,
        total_qty: 0,
        reqIds: new Set<number>(),
      };
      cur.total_qty += ri.quantity;
      cur.reqIds.add(ri.request_id);
      trendMap.set(ri.product_name_snapshot, cur);
    }
    const trendingProducts = Array.from(trendMap.values())
      .sort((a, b) => b.total_qty - a.total_qty)
      .slice(0, 5)
      .map((t) => ({
        product_name: t.product_name,
        total_qty: t.total_qty,
        req_count: t.reqIds.size,
      }));

    const staffWorkload = store.users
      .filter((u) => u.role === "Staff")
      .map((u) => {
        const assigned = reqsInRange.filter((r) => r.assigned_staff_id === u.user_id);
        return {
          full_name: u.full_name,
          assigned_count: assigned.length,
          delivered_count: assigned.filter((r) => r.status === "Delivered").length,
        };
      })
      .sort((a, b) => b.assigned_count - a.assigned_count);

    analytics = {
      kpis: {
        totalRequests,
        deliveredCount,
        avgWaitMin,
        highPrioCount,
        batchesCount,
      },
      prioMatrix,
      floorHeatmap,
      dailyRows,
      peakHours,
      trendingProducts,
      staffWorkload,
    };
  }

  const evalData = activeTab === "model" ? evaluateAgainstBaseline() : null;

  let catalogProducts: AdminCatalogProduct[] = [];
  if (activeTab === "catalog") {
    const qLower = prodQ.toLowerCase();
    catalogProducts = store.products
      .filter(
        (p) =>
          qLower === "" ||
          p.product_name.toLowerCase().includes(qLower) ||
          p.section.toLowerCase().includes(qLower)
      )
      .sort(
        (a, b) =>
          a.floor_number - b.floor_number ||
          a.product_name.localeCompare(b.product_name)
      )
      .map((p) => ({
        product_id: p.product_id,
        product_name: p.product_name,
        brand: p.brand,
        category: p.category,
        stock_quantity: p.stock_quantity,
        availability_status: p.availability_status,
        floor_number: p.floor_number,
        section: p.section,
        aisle: p.aisle ?? "",
        shelf_height: p.shelf_height ?? "",
        image_path: p.image_path ?? null,
      }));
  }

  let staffAccounts: AdminStaffAccount[] = [];
  if (activeTab === "staff") {
    staffAccounts = store.users
      .filter((u) => u.role === "Staff")
      .sort((a, b) => a.user_id - b.user_id)
      .map((s) => ({
        user_id: s.user_id,
        username: s.username,
        full_name: s.full_name,
        email: s.email,
        contact_number: s.contact_number,
        is_active: s.is_active,
      }));
  }

  let auditRows: AdminAuditRow[] = [];
  if (activeTab === "audit") {
    const userMap = new Map(store.users.map((u) => [u.user_id, u.full_name]));
    auditRows = [...store.audit_logs]
      .sort((a, b) => b.log_id - a.log_id)
      .slice(0, 60)
      .map((al) => ({
        log_id: al.log_id,
        created_at: al.created_at,
        full_name: al.user_id ? (userMap.get(al.user_id) ?? null) : null,
        action: al.action,
        entity_type: al.entity_type,
        entity_id: al.entity_id,
        details: al.details,
      }));
  }

  const categories = getCategories();

  return (
    <>
      <AdminClient
        authUser={authUser}
        dispatch={dispatchFeed()}
        activeTab={activeTab}
        dateFrom={dateFrom}
        dateTo={dateTo}
        prodQ={prodQ}
        analytics={analytics}
        evalData={evalData}
        catalogProducts={catalogProducts}
        categories={categories}
        staffAccounts={staffAccounts}
        auditRows={auditRows}
      />
    </>
  );
}
