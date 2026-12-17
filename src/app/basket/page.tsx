import React from "react";
import type { Metadata } from "next";
import { ensureSupabaseHydrated } from "@/lib/db";
import { availabilityLabel, formatPeso } from "@/lib/helpers";
import {
  countActiveRequests,
  getBasketSummary,
  resolveProductImage,
} from "@/lib/repositories";
import { getBasketMap } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { BasketClient, type BasketDisplaySummary } from "./BasketClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shopping basket",
};

export default async function BasketPage() {
  await ensureSupabaseHydrated();
  const basketMap = await getBasketMap();
  const basket = getBasketSummary(basketMap);
  const activeCount = countActiveRequests();

  const initialBasket: BasketDisplaySummary = {
    item_count: basket.item_count,
    line_count: basket.line_count,
    total_formatted: formatPeso(basket.total_amount),
    has_issues: basket.has_issues,
    issues: basket.issues,
    items: basket.items.map((item) => ({
      product_id: item.product_id,
      name: item.name,
      brand: item.brand,
      category_slug: item.category_slug,
      price_formatted: formatPeso(item.price),
      subtotal_formatted: formatPeso(item.subtotal),
      quantity: item.quantity,
      stock_quantity: item.stock_quantity,
      effective_availability: item.effective_availability,
      availability_label: availabilityLabel(item.effective_availability),
      image_url: resolveProductImage(item.image_path),
      issue: item.issue,
    })),
  };

  return (
    <>
      <TopBar />
      <BasketClient initialBasket={initialBasket} />
      <BottomNav backHref="/browse" activeRequestsCount={activeCount} />
    </>
  );
}
