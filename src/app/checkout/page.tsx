import crypto from "node:crypto";
import React from "react";
import type { Metadata } from "next";
import { ensureSupabaseHydrated } from "@/lib/db";
import { formatPeso } from "@/lib/helpers";
import {
  countActiveRequests,
  getBasketSummary,
  getServicePoints,
} from "@/lib/repositories";
import { getBasketMap } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { CheckoutClient } from "./CheckoutClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submit request",
};

export default async function CheckoutPage() {
  await ensureSupabaseHydrated();
  const basketMap = await getBasketMap();
  const basket = getBasketSummary(basketMap);
  const servicePoints = getServicePoints();
  const activeCount = countActiveRequests();
  const submissionToken = crypto.randomBytes(24).toString("hex");

  return (
    <>
      <TopBar />
      <CheckoutClient
        servicePoints={servicePoints}
        items={basket.items.map((it) => ({
          product_id: it.product_id,
          name: it.name,
          quantity: it.quantity,
          subtotal_formatted: formatPeso(it.subtotal),
        }))}
        itemCount={basket.item_count}
        totalFormatted={formatPeso(basket.total_amount)}
        hasIssues={basket.has_issues}
        submissionToken={submissionToken}
      />
      <BottomNav backHref="/basket" activeRequestsCount={activeCount} />
    </>
  );
}
