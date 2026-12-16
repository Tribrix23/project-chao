import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/session";
import { StaffClient } from "./StaffClient";
import { getStaffPortalData } from "./staff-service";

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
  const activeTab = ["bell", "dashboard", "map", "queue", "batches", "assist", "help", "availability"].includes(
    sp.tab ?? ""
  )
    ? String(sp.tab)
    : "bell";
  const priorityFilter = sp.priority ?? "all";
  const statusFilter = sp.status ?? "open";

  const data = await getStaffPortalData(authUser, { priorityFilter, statusFilter });

  return (
    <StaffClient
      authUser={authUser}
      presence={data.presence}
      floors={data.floors}
      areas={data.areas}
      layout={data.layout}
      activeTab={activeTab}
      priorityFilter={priorityFilter}
      statusFilter={statusFilter}
      queueRows={data.queueRows}
      kpiCounts={data.kpiCounts}
      suggestedBatches={data.suggestedBatches}
      activeBatches={data.activeBatches}
      helpCalls={data.helpCalls}
      servicePoints={data.servicePoints}
      products={data.products}
    />
  );
}
