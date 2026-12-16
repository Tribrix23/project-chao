"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useAccessibility } from "@/components/AccessibilityProvider";

export function ProductDetailActions({
  productId,
  maxStock,
}: {
  productId: number;
  maxStock: number;
}) {
  const { setBasketCount, showToast } = useAccessibility();
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const maxAllowed = Math.min(99, Math.max(1, maxStock));

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/basket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "add",
          product_id: productId,
          quantity: qty,
        }),
      });
      const data = await res.json();
      if (data.ok && data.summary) {
        setBasketCount(Number(data.summary.item_count ?? 0));
        showToast(data.message || "Added to basket", "success");
      } else {
        showToast(data.message || "Unable to add to basket", "error");
      }
    } catch {
      showToast("Network error while updating basket.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleAdd}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "1rem",
          flexWrap: "wrap",
          marginBottom: "1rem",
        }}
      >
        <label htmlFor="detail-qty" style={{ fontWeight: 700 }}>
          Quantity
        </label>
        <div className="sa-qty-control">
          <button
            type="button"
            className="sa-qty-btn"
            aria-label="Decrease quantity"
            disabled={qty <= 1}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
          >
            &minus;
          </button>
          <input
            id="detail-qty"
            type="number"
            name="quantity"
            value={qty}
            min={1}
            max={maxAllowed}
            onChange={(e) => {
              const v = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) {
                setQty(Math.max(1, Math.min(maxAllowed, v)));
              }
            }}
            className="sa-qty-value"
            style={{ width: "58px", border: "none", background: "transparent" }}
          />
          <button
            type="button"
            className="sa-qty-btn"
            aria-label="Increase quantity"
            disabled={qty >= maxAllowed}
            onClick={() => setQty((q) => Math.min(maxAllowed, q + 1))}
          >
            +
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        <button
          type="submit"
          className="sa-btn sa-btn--yellow"
          disabled={submitting}
        >
          {submitting ? "Adding..." : "Add to basket"}
        </button>
        <Link href="/basket" className="sa-btn sa-btn--green">
          View basket &rarr;
        </Link>
      </div>
    </form>
  );
}
