"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CategoryIcon } from "./CategoryIcon";
import { useAccessibility } from "./AccessibilityProvider";

export interface ProductCardData {
  id: number;
  name: string;
  brand: string | null;
  category_slug: string;
  price_formatted: string;
  avail: "available" | "low_stock" | "out_of_stock";
  avail_label: string;
  purchasable: boolean;
  image_url: string | null;
  floor_label: string;
  section_label: string;
  aisle_label: string;
  shelf_label: string;
  location_note: string | null;
}

export function ProductCard({ product }: { product: ProductCardData }) {
  const { setBasketCount, showToast } = useAccessibility();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const detailUrl = `/product?id=${product.id}`;
  const floorParts = [product.floor_label, product.section_label].filter(Boolean);
  const aisleParts = [product.aisle_label, product.shelf_label].filter(Boolean);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (adding || !product.purchasable) return;
    setAdding(true);
    try {
      const res = await fetch("/api/basket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "add",
          product_id: product.id,
          quantity: 1,
        }),
      });
      const data = await res.json();
      if (data.ok && data.summary) {
        setBasketCount(Number(data.summary.item_count ?? 0));
        showToast(data.message || "Added to basket", "success");
        setAdded(true);
        window.setTimeout(() => setAdded(false), 950);
      } else {
        showToast(data.message || "Unable to update basket", "error");
      }
    } catch {
      showToast("Network error while updating basket.", "error");
    } finally {
      setAdding(false);
    }
  }

  return (
    <article className="sa-product-card" data-product-id={product.id}>
      <Link
        href={detailUrl}
        className={`sa-product-card__media sa-product-card__media--${product.avail}`}
        aria-label={`View details for ${product.name}`}
      >
        <span className={`sa-status-badge sa-status-badge--${product.avail}`}>
          {product.avail_label}
        </span>

        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            className="sa-product-card__img"
            loading="lazy"
          />
        ) : (
          <>
            <span className="sa-product-card__icon" aria-hidden="true">
              <CategoryIcon slug={product.category_slug} />
            </span>
            <span className="sa-product-card__media-caption">{product.name}</span>
          </>
        )}
      </Link>

      <div className="sa-product-card__body">
        {product.brand && (
          <p className="sa-product-card__brand">{product.brand}</p>
        )}

        <h3 className="sa-product-card__name sa-product-card__title">
          <Link href={detailUrl}>{product.name}</Link>
        </h3>

        <p className="sa-product-card__price">{product.price_formatted}</p>

        {(floorParts.length > 0 || aisleParts.length > 0) && (
          <div className="sa-product-card__loc">
            {floorParts.length > 0 && <div>{floorParts.join(" · ")}</div>}
            {aisleParts.length > 0 && <div>{aisleParts.join(" · ")}</div>}
          </div>
        )}

        {product.location_note ? (
          <p className="sa-product-card__note">{product.location_note}</p>
        ) : product.avail === "low_stock" ? (
          <p className="sa-product-card__note">Staff will confirm the location.</p>
        ) : null}

        <div className="sa-product-card__footer">
          {product.purchasable ? (
            <form onSubmit={handleAdd}>
              <button
                type="submit"
                className="sa-btn sa-btn--yellow sa-btn--full sa-btn--sm"
                disabled={adding}
              >
                {added ? "Added!" : adding ? "Adding..." : "Add to basket"}
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="sa-btn sa-btn--disabled sa-btn--full sa-btn--sm"
              disabled
              aria-disabled="true"
            >
              Unavailable
            </button>
          )}

          <Link href={detailUrl} className="sa-product-card__details-link">
            View details
          </Link>
        </div>
      </div>
    </article>
  );
}
