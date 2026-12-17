import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ensureSupabaseHydrated } from "@/lib/db";
import {
  availabilityLabel,
  effectiveAvailability,
  formatPeso,
  isProductPurchasable,
} from "@/lib/helpers";
import {
  countActiveRequests,
  getProductById,
  resolveProductImage,
} from "@/lib/repositories";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ProductDetailActions } from "./ProductDetailActions";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}): Promise<Metadata> {
  await ensureSupabaseHydrated();
  const sp = await searchParams;
  const pid = Number.parseInt(sp.id ?? "0", 10);
  const product = getProductById(pid);
  return {
    title: product ? product.name : "Product not found",
  };
}

export default async function ProductPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  await ensureSupabaseHydrated();
  const sp = await searchParams;
  const pid = Number.parseInt(sp.id ?? "0", 10);
  const product = getProductById(pid);
  const activeCount = countActiveRequests();

  const avail = product ? effectiveAvailability(product) : "out_of_stock";
  const availLabel = availabilityLabel(avail);
  const purchasable = product ? isProductPurchasable(product) : false;
  const imageUrl = product ? resolveProductImage(product.image_path) : null;

  return (
    <>
      <TopBar />
      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <div style={{ marginBottom: "1rem" }}>
          <Link href="/browse" className="sa-btn sa-btn--outline sa-btn--sm">
            &larr; Back to catalog
          </Link>
        </div>

        {!product ? (
          <section className="sa-empty-state" role="alert">
            <h1 className="sa-empty-state__title">Product not found</h1>
            <p className="sa-empty-state__desc">
              The requested product record does not exist or is no longer active in the SmartAssist catalog.
            </p>
            <div className="sa-empty-state__actions">
              <Link href="/browse" className="sa-btn sa-btn--yellow">
                Browse all products
              </Link>
            </div>
          </section>
        ) : (
          <section className="sa-card">
            <div className="sa-detail-grid">
              <div className={`sa-detail-media sa-product-card__media--${avail}`}>
                <span
                  className={`sa-status-badge sa-status-badge--${avail}`}
                  style={{ position: "absolute", top: "14px", left: "14px" }}
                >
                  {availLabel}
                </span>

                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={product.name}
                    style={{ maxHeight: "260px", objectFit: "contain" }}
                  />
                ) : (
                  <>
                    <span
                      style={{
                        width: "96px",
                        height: "96px",
                        display: "inline-block",
                        marginBottom: "0.75rem",
                      }}
                      aria-hidden="true"
                    >
                      <CategoryIcon slug={product.category_slug} />
                    </span>
                    <span
                      style={{
                        fontWeight: 700,
                        color: "var(--sa-text-muted)",
                        textAlign: "center",
                      }}
                    >
                      {product.name}
                    </span>
                  </>
                )}
              </div>

              <div>
                <p className="sa-eyebrow">{product.category_name}</p>
                {product.brand && (
                  <p
                    style={{
                      margin: "0 0 0.25rem",
                      fontWeight: 700,
                      color: "var(--sa-text-muted)",
                    }}
                  >
                    {product.brand}
                  </p>
                )}

                <h1 className="sa-title" style={{ fontSize: "1.85rem" }}>
                  {product.name}
                </h1>
                <p className="sa-detail-price">{formatPeso(product.price)}</p>

                {product.description ? (
                  <p style={{ margin: "0 0 1rem", color: "var(--sa-text)" }}>
                    {product.description}
                  </p>
                ) : (
                  <p style={{ margin: "0 0 1rem", color: "var(--sa-text-muted)" }}>
                    No additional product description recorded.
                  </p>
                )}

                <div className="sa-detail-specs">
                  <div>
                    <div className="sa-detail-spec__label">Availability</div>
                    <div className="sa-detail-spec__value">
                      {availLabel}
                      {purchasable && ` (${product.stock_quantity} in stock)`}
                    </div>
                  </div>

                  <div>
                    <div className="sa-detail-spec__label">Floor &amp; Section</div>
                    <div className="sa-detail-spec__value">
                      {[product.floor_label, product.section_label]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </div>
                  </div>

                  <div>
                    <div className="sa-detail-spec__label">Aisle &amp; Shelf</div>
                    <div className="sa-detail-spec__value">
                      {[product.aisle_label, product.shelf_label]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </div>
                  </div>

                  <div>
                    <div className="sa-detail-spec__label">SKU</div>
                    <div className="sa-detail-spec__value">{product.sku || "—"}</div>
                  </div>
                </div>

                {product.location_note ? (
                  <div className="sa-alert sa-alert--warning">
                    {product.location_note}
                  </div>
                ) : avail === "low_stock" ? (
                  <div className="sa-alert sa-alert--warning">
                    Low stock item: a staff member will confirm exact shelf availability during retrieval.
                  </div>
                ) : null}

                {purchasable ? (
                  <ProductDetailActions
                    productId={product.id}
                    maxStock={product.stock_quantity}
                  />
                ) : (
                  <>
                    <div className="sa-alert sa-alert--error">
                      This product is currently out of stock and cannot be added to your request.
                    </div>
                    <Link
                      href={`/help?back=${encodeURIComponent(`/product?id=${product.id}`)}`}
                      className="sa-btn sa-btn--outline"
                    >
                      Ask staff about restocking
                    </Link>
                  </>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
      <BottomNav backHref="/browse" activeRequestsCount={activeCount} />
    </>
  );
}
