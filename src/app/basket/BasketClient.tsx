"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CategoryIcon } from "@/components/CategoryIcon";
import { useAccessibility } from "@/components/AccessibilityProvider";

export interface BasketItemDisplay {
  product_id: number;
  name: string;
  brand: string | null;
  category_slug: string;
  price_formatted: string;
  subtotal_formatted: string;
  quantity: number;
  stock_quantity: number;
  effective_availability: string;
  availability_label: string;
  image_url: string | null;
  issue: string | null;
}

export interface BasketDisplaySummary {
  items: BasketItemDisplay[];
  item_count: number;
  line_count: number;
  total_formatted: string;
  has_issues: boolean;
  issues: string[];
}

export function BasketClient({
  initialBasket,
}: {
  initialBasket: BasketDisplaySummary;
}) {
  const { setBasketCount, showToast, confirmAction } = useAccessibility();
  const [basket, setBasket] = useState<BasketDisplaySummary>(initialBasket);
  const [busy, setBusy] = useState(false);

  async function runBasketAction(
    payload: { action: string; product_id?: number; quantity?: number }
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/basket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.summary) {
        const s = data.summary;
        const mapped: BasketDisplaySummary = {
          item_count: s.item_count,
          line_count: s.line_count,
          total_formatted: s.total_display,
          has_issues: s.has_issues,
          issues: s.issues || [],
          items: (s.items || []).map((it: Record<string, unknown>) => ({
            product_id: Number(it.product_id),
            name: String(it.name),
            brand: it.brand ? String(it.brand) : null,
            category_slug: String(it.category_slug ?? ""),
            price_formatted: String(it.unit_price_display),
            subtotal_formatted: String(it.subtotal_display),
            quantity: Number(it.quantity),
            stock_quantity: Number(it.stock_quantity),
            effective_availability: String(it.effective_availability),
            availability_label:
              it.effective_availability === "available"
                ? "Available"
                : it.effective_availability === "low_stock"
                ? "Low Stock"
                : "Out of Stock",
            image_url: it.image_path ? `/${String(it.image_path).replace(/^\/+/, "")}` : null,
            issue: it.issue ? String(it.issue) : null,
          })),
        };
        setBasket(mapped);
        setBasketCount(mapped.item_count);
      }
      showToast(data.message || "Basket updated", data.ok ? "success" : "error");
    } catch {
      showToast("Network error while updating basket.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sa-page-wrap" role="main">
      <div className="sa-step-pill" aria-label="Step 2 of 4: Review basket">
        <strong>Step 2 of 4</strong>
        <span aria-hidden="true">&middot;</span>
        <span>Review basket</span>
      </div>

      <div className="sa-browse-header">
        <div>
          <p className="sa-eyebrow">REQUEST SUMMARY</p>
          <h1 className="sa-title">Your basket</h1>
          <p className="sa-subtitle">
            Review your selected items and quantities before choosing a handover point.
          </p>
        </div>

        {basket.items.length > 0 && (
          <button
            type="button"
            className="sa-btn sa-btn--danger-outline sa-btn--sm"
            disabled={busy}
            onClick={() =>
              confirmAction({
                title: "Clear entire basket?",
                message: "This will remove all items currently in your basket.",
                onConfirm: () => {
                  void runBasketAction({ action: "clear" });
                },
              })
            }
          >
            Clear basket
          </button>
        )}
      </div>

      {basket.items.length === 0 ? (
        <section className="sa-empty-state">
          <h2 className="sa-empty-state__title">Your basket is empty</h2>
          <p className="sa-empty-state__desc">
            Add products from the SmartAssist catalog and a staff member will retrieve them for you.
          </p>
          <div className="sa-empty-state__actions">
            <Link href="/browse" className="sa-btn sa-btn--yellow">
              Browse products &rarr;
            </Link>
            <Link href="/track" className="sa-btn sa-btn--outline">
              Track existing request
            </Link>
          </div>
        </section>
      ) : (
        <>
          {basket.has_issues && (
            <div className="sa-alert sa-alert--error" role="alert">
              <div>
                <strong>Please resolve availability issues before submitting:</strong>
                <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.25rem" }}>
                  {basket.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="sa-two-col">
            <section className="sa-basket-list" aria-label="Selected products">
              {basket.items.map((item) => {
                const hasIssue = item.issue !== null;
                return (
                  <article
                    key={item.product_id}
                    className={`sa-basket-item${hasIssue ? " sa-basket-item--issue" : ""}`}
                  >
                    <Link
                      href={`/product?id=${item.product_id}`}
                      className="sa-basket-item__thumb"
                      aria-label={`View ${item.name}`}
                    >
                      {item.image_url ? (
                        <img src={item.image_url} alt={item.name} />
                      ) : (
                        <CategoryIcon slug={item.category_slug} />
                      )}
                    </Link>

                    <div>
                      {item.brand && (
                        <div
                          style={{
                            fontSize: "0.78rem",
                            fontWeight: 700,
                            color: "var(--sa-text-muted)",
                          }}
                        >
                          {item.brand}
                        </div>
                      )}
                      <h2 style={{ margin: "0 0 0.2rem", fontSize: "1.05rem" }}>
                        <Link
                          href={`/product?id=${item.product_id}`}
                          style={{ color: "inherit" }}
                        >
                          {item.name}
                        </Link>
                      </h2>
                      <div
                        style={{
                          fontSize: "0.88rem",
                          color: "var(--sa-text-muted)",
                          marginBottom: "0.35rem",
                        }}
                      >
                        Unit price: <strong>{item.price_formatted}</strong> &middot;{" "}
                        <span
                          className={`sa-status-badge sa-status-badge--${item.effective_availability}`}
                        >
                          {item.availability_label}
                        </span>
                      </div>
                      {hasIssue && (
                        <div
                          style={{
                            color: "var(--sa-red)",
                            fontSize: "0.86rem",
                            fontWeight: 700,
                          }}
                        >
                          {item.issue}
                        </div>
                      )}
                    </div>

                    <div
                      className="sa-basket-item__controls"
                      style={{ textAlign: "right" }}
                    >
                      <div
                        style={{
                          fontSize: "1.1rem",
                          fontWeight: 900,
                          color: "var(--sa-green)",
                          marginBottom: "0.5rem",
                        }}
                      >
                        {item.subtotal_formatted}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "flex-end",
                          gap: "0.5rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          className="sa-qty-control"
                          aria-label={`Quantity for ${item.name}`}
                        >
                          <button
                            type="button"
                            className="sa-qty-btn"
                            aria-label={`Decrease quantity of ${item.name}`}
                            disabled={busy || item.quantity <= 1}
                            onClick={() =>
                              runBasketAction({
                                action: "update",
                                product_id: item.product_id,
                                quantity: Math.max(1, item.quantity - 1),
                              })
                            }
                          >
                            &minus;
                          </button>

                          <span className="sa-qty-value" aria-live="polite">
                            {item.quantity}
                          </span>

                          <button
                            type="button"
                            className="sa-qty-btn"
                            aria-label={`Increase quantity of ${item.name}`}
                            disabled={
                              busy ||
                              item.quantity >= item.stock_quantity ||
                              item.quantity >= 99 ||
                              item.effective_availability === "out_of_stock"
                            }
                            onClick={() =>
                              runBasketAction({
                                action: "update",
                                product_id: item.product_id,
                                quantity: item.quantity + 1,
                              })
                            }
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          className="sa-btn sa-btn--danger-outline sa-btn--sm"
                          disabled={busy}
                          onClick={() =>
                            runBasketAction({
                              action: "remove",
                              product_id: item.product_id,
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            <aside className="sa-card" aria-label="Order total summary">
              <h2
                style={{
                  margin: "0 0 0.85rem",
                  fontSize: "1.2rem",
                  color: "var(--sa-text-heading)",
                }}
              >
                Request Summary
              </h2>

              <div className="sa-summary-row">
                <span>Distinct products</span>
                <strong>{basket.line_count}</strong>
              </div>
              <div className="sa-summary-row">
                <span>Total item quantity</span>
                <strong>{basket.item_count}</strong>
              </div>
              <div className="sa-summary-row sa-summary-row--total">
                <span>Total Amount</span>
                <span>{basket.total_formatted}</span>
              </div>

              <p
                style={{
                  fontSize: "0.84rem",
                  color: "var(--sa-text-muted)",
                  margin: "0.75rem 0 1.15rem",
                }}
              >
                Prices are for reference only and confirmed by store staff at handover. No hidden fees are added.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {!basket.has_issues ? (
                  <Link href="/checkout" className="sa-btn sa-btn--yellow sa-btn--full">
                    Continue to handover details &rarr;
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="sa-btn sa-btn--disabled sa-btn--full"
                    disabled
                    aria-disabled="true"
                  >
                    Resolve item issues to continue
                  </button>
                )}

                <Link href="/browse" className="sa-btn sa-btn--outline sa-btn--full">
                  &larr; Continue browsing
                </Link>
              </div>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
