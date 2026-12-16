import React from "react";
import type { Metadata } from "next";
import { BROWSE_PAGE_SIZE } from "@/lib/config";
import { ensureSupabaseHydrated } from "@/lib/db";
import {
  availabilityLabel,
  effectiveAvailability,
  formatPeso,
  isProductPurchasable,
} from "@/lib/helpers";
import {
  countActiveRequests,
  getCategories,
  getFloors,
  getTotalCatalogCount,
  queryProducts,
  resolveProductImage,
} from "@/lib/repositories";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { BrowseClient } from "./BrowseClient";
import type { ProductCardData } from "@/components/ProductCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse products",
};

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    floor?: string;
    availability?: string;
    sort?: string;
  }>;
}) {
  await ensureSupabaseHydrated();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "all").trim();
  const floor = (sp.floor ?? "all").trim();
  const rawAvail = (sp.availability ?? "all").trim();
  const availability = ["all", "in_stock", "available", "low_stock", "out_of_stock"].includes(
    rawAvail
  )
    ? rawAvail
    : "all";
  const rawSort = (sp.sort ?? "name_asc").trim();
  const sort = [
    "name_asc",
    "name_desc",
    "price_asc",
    "price_desc",
    "availability",
  ].includes(rawSort)
    ? rawSort
    : "name_asc";

  const filters = { q, category, floor, availability, sort };
  const categories = getCategories();
  const floors = getFloors();
  const totalCatalog = getTotalCatalogCount();
  const result = queryProducts(filters, BROWSE_PAGE_SIZE, 0);
  const activeCount = countActiveRequests();

  const initialProducts: ProductCardData[] = result.items.map((p) => {
    const avail = effectiveAvailability(p);
    return {
      id: p.id,
      name: p.name,
      brand: p.brand,
      category_slug: p.category_slug,
      price_formatted: formatPeso(p.price),
      avail,
      avail_label: availabilityLabel(avail),
      purchasable: isProductPurchasable(p),
      image_url: resolveProductImage(p.image_path),
      floor_label: p.floor_label,
      section_label: p.section_label,
      aisle_label: p.aisle_label,
      shelf_label: p.shelf_label,
      location_note: p.location_note,
    };
  });

  return (
    <>
      <TopBar />
      <BrowseClient
        initialProducts={initialProducts}
        totalFiltered={result.total_filtered}
        totalCatalog={totalCatalog}
        initialHasMore={result.has_more}
        categories={categories}
        floors={floors}
        filters={filters}
      />
      <BottomNav backHref="/" activeRequestsCount={activeCount} />
    </>
  );
}
