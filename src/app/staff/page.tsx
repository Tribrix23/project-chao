import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { suggestBatches } from "@/lib/algorithms/batchingEngine";
import { staffRoster, locationOptions } from "@/lib/dispatch";
import { getStore } from "@/lib/db";
import { getServicePoints, hydrateRequestsBatch } from "@/lib/repositories";
import { getAuthUser } from "@/lib/session";
import {
  StaffClient,
  type StaffBatchRow,
  type StaffHelpCallRow,
  type StaffProductOption,
} from "./StaffClient";

export const metadata: Metadata = {
  title: "Staff Portal",
};

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; priority?: string; status?: string }>;
}) {
  const authUser = await getAuthUser();
  if (!authUser || !["Staff", "Administrator"].includes(authUser.role)) {
    redirect("/login");
  }

  if (authUser.role === "Administrator") redirect("/admin");

  const sp = await searchParams;
  const activeTab = ["bell", "dashboard", "queue", "batches", "assist", "help", "availability"].includes(
    sp.tab ?? ""
  )
    ? String(sp.tab)
    : "bell";
  const priorityFilter = sp.priority ?? "all";
  const statusFilter = sp.status ?? "open";

  const store = getStore();
  const staffMap = new Map(store.users.map((u) => [u.user_id, u.full_name]));
  const spMap = new Map(store.service_points.map((s) => [s.id, s.name]));

  let rawRows = store.requests.filter((request) => request.assigned_staff_id === authUser.user_id);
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

  const suggestedBatches = suggestBatches(authUser.user_id);
  const activeBatches: StaffBatchRow[] = store.batches.filter((batch) => batch.assigned_staff_id === authUser.user_id)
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

  const openRows = store.requests.filter(
    (r) => r.assigned_staff_id === authUser.user_id && !["Delivered", "Cancelled"].includes(r.status)
  );
  const openCount = openRows.length;
  const pendingCount = openRows.filter((r) => r.status === "Pending").length;
  const helpCount = store.help_calls.filter((h) => h.status === "open").length;
  const highCount = queueRows.filter((r) => r.priority_class === "High").length;

  return (
    <StaffClient
      authUser={authUser}
      presence={staffRoster().find((staff) => staff.user_id === authUser.user_id)!}
      floors={locationOptions()}
      areas={store.layout?.areas ?? []}
      activeTab={activeTab}
      priorityFilter={priorityFilter}
      statusFilter={statusFilter}
      queueRows={queueRows}
      kpiCounts={{
        openCount,
        pendingCount,
        highCount,
        batchCount: suggestedBatches.length,
        helpCount,
      }}
      suggestedBatches={suggestedBatches}
      activeBatches={activeBatches}
      helpCalls={helpCalls}
      servicePoints={servicePoints}
      products={products}
    />
  );
}
