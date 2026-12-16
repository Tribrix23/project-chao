import { NextResponse } from "next/server";
import { BROWSE_PAGE_SIZE } from "@/lib/config";
import {
  availabilityLabel,
  effectiveAvailability,
  formatPeso,
  isProductPurchasable,
} from "@/lib/helpers";
import {
  getProductById,
  getTotalCatalogCount,
  queryProducts,
  resolveProductImage,
} from "@/lib/repositories";
import { ensureSupabaseHydrated } from "@/lib/db";
import { buildEtag, getCached } from "@/lib/cache";
import { getKioskToken, rateLimitCheck } from "@/lib/session";

export async function GET(req: Request) {
  await ensureSupabaseHydrated();
  const token = await getKioskToken();
  if (!rateLimitCheck(`api_products:${token}`, 60, 60)) {
    return NextResponse.json(
      { ok: false, message: "Too many requests. Please slow down." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const idParam = searchParams.get("id");

  if (idParam !== null) {
    const productId = Number.parseInt(idParam, 10);
    const product = getProductById(productId);
    if (!product) {
      return NextResponse.json(
        { ok: false, message: "Product not found." },
        { status: 404 }
      );
    }
    const avail = effectiveAvailability(product);
    return NextResponse.json({
      ok: true,
      product: {
        id: product.id,
        sku: product.sku,
        brand: product.brand,
        name: product.name,
        description: product.description,
        category_name: product.category_name,
        category_slug: product.category_slug,
        price: product.price,
        price_formatted: formatPeso(product.price),
        stock_quantity: product.stock_quantity,
        availability: avail,
        availability_label: availabilityLabel(avail),
        purchasable: isProductPurchasable(product),
        floor_label: product.floor_label,
        section_label: product.section_label,
        aisle_label: product.aisle_label,
        shelf_label: product.shelf_label,
        location_note: product.location_note,
        image_url: resolveProductImage(product.image_path),
      },
    });
  }

  const limit = Number.parseInt(searchParams.get("limit") ?? String(BROWSE_PAGE_SIZE), 10) || BROWSE_PAGE_SIZE;
  const offset = Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0;
  const filterKey = JSON.stringify({
    q: searchParams.get("q") ?? "",
    category: searchParams.get("category") ?? "all",
    floor: searchParams.get("floor") ?? "all",
    availability: searchParams.get("availability") ?? "all",
    sort: searchParams.get("sort") ?? "name_asc",
    limit,
    offset,
  });

  const etag = buildEtag("products", filterKey);
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
      },
    });
  }

  const payload = getCached(
    `products:${filterKey}`,
    30_000,
    () => {
      const result = queryProducts(
        {
          q: searchParams.get("q") ?? "",
          category: searchParams.get("category") ?? "all",
          floor: searchParams.get("floor") ?? "all",
          availability: searchParams.get("availability") ?? "all",
          sort: searchParams.get("sort") ?? "name_asc",
        },
        limit,
        offset
      );

      const totalCatalog = getTotalCatalogCount();

      const cards = result.items.map((p) => {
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

      return {
        ok: true,
        items: cards,
        returned_count: cards.length,
        total_filtered: result.total_filtered,
        total_catalog: totalCatalog,
        has_more: result.has_more,
        next_offset: offset + cards.length,
      };
    },
    ["products"],
  );

  return NextResponse.json(payload, {
    headers: {
      ETag: etag,
      "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
    },
  });
}
