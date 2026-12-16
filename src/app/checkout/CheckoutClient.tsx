"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PRIVACY_RETENTION_HOURS } from "@/lib/config";
import type { ServicePointRecord } from "@/lib/repositories";
import { useAccessibility } from "@/components/AccessibilityProvider";

interface CheckoutItemDisplay {
  product_id: number;
  name: string;
  quantity: number;
  subtotal_formatted: string;
}

export function CheckoutClient({
  servicePoints,
  items,
  itemCount,
  totalFormatted,
  hasIssues,
  submissionToken,
}: {
  servicePoints: ServicePointRecord[];
  items: CheckoutItemDisplay[];
  itemCount: number;
  totalFormatted: string;
  hasIssues: boolean;
  submissionToken: string;
}) {
  const router = useRouter();
  const { setBasketCount, showToast } = useAccessibility();

  const [selectedSpId, setSelectedSpId] = useState<number>(
    servicePoints[0]?.id ?? 0
  );
  const [customerName, setCustomerName] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || hasIssues) return;
    setFormError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_point_id: selectedSpId,
          submission_token: submissionToken,
          customer_name: customerName,
          customer_note: customerNote,
        }),
      });
      const data = await res.json();
      if (data.ok && data.request_code) {
        setBasketCount(0);
        showToast(`Request ${data.request_code} submitted!`, "success");
        router.push(`/confirmation?code=${encodeURIComponent(data.request_code)}`);
      } else {
        setFormError(data.message || "Unable to submit your request.");
      }
    } catch {
      setFormError("Network error while submitting your request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="sa-page-wrap" role="main">
      <div className="sa-step-pill" aria-label="Step 3 of 4: Choose handover point">
        <strong>Step 3 of 4</strong>
        <span aria-hidden="true">&middot;</span>
        <span>Choose handover point</span>
      </div>

      <p className="sa-eyebrow">SUBMIT REQUEST</p>
      <h1 className="sa-title">Choose where to meet a staff member</h1>
      <p className="sa-subtitle" style={{ marginBottom: "1.25rem" }}>
        Select a ground-floor handover point. Your total is verified directly on the server when submitted.
      </p>

      {formError && (
        <div
          className="sa-alert sa-alert--error"
          role="alert"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
          }}
        >
          <span>{formError}</span>
          <Link href="/help" className="sa-btn sa-btn--outline sa-btn--sm">
            Ask Staff for Help
          </Link>
        </div>
      )}

      {items.length === 0 ? (
        <section className="sa-empty-state">
          <h2 className="sa-empty-state__title">No items in your basket</h2>
          <p className="sa-empty-state__desc">
            You need at least one available product in your basket before submitting a SmartAssist request.
          </p>
          <div className="sa-empty-state__actions">
            <Link href="/browse" className="sa-btn sa-btn--yellow">
              Browse products &rarr;
            </Link>
          </div>
        </section>
      ) : (
        <>
          {hasIssues && (
            <div className="sa-alert sa-alert--error" role="alert">
              Some items in your basket have stock or availability issues. Please return to your basket to update them before submitting.
            </div>
          )}

          <div className="sa-two-col">
            <section className="sa-card">
              <form onSubmit={handleSubmit}>
                <h2
                  style={{
                    margin: "0 0 0.75rem",
                    fontSize: "1.15rem",
                    color: "var(--sa-text-heading)",
                  }}
                >
                  1. Select handover point
                </h2>

                <div
                  className="sa-radio-grid"
                  role="radiogroup"
                  aria-label="Handover point"
                >
                  {servicePoints.map((sp) => (
                    <label key={sp.id} className="sa-radio-card">
                      <input
                        type="radio"
                        name="service_point_id"
                        value={sp.id}
                        checked={selectedSpId === sp.id}
                        onChange={() => setSelectedSpId(sp.id)}
                        required
                      />
                      <span>
                        <strong style={{ display: "block", color: "var(--sa-text)" }}>
                          {sp.name}
                        </strong>
                        <span
                          style={{
                            display: "block",
                            fontSize: "0.85rem",
                            color: "var(--sa-green)",
                            fontWeight: 700,
                          }}
                        >
                          {sp.floor_label}
                        </span>
                        {sp.description && (
                          <span
                            style={{
                              display: "block",
                              fontSize: "0.85rem",
                              color: "var(--sa-text-muted)",
                            }}
                          >
                            {sp.description}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>

                <h2
                  style={{
                    margin: "1.25rem 0 0.75rem",
                    fontSize: "1.15rem",
                    color: "var(--sa-text-heading)",
                  }}
                >
                  2. Optional recognition details
                </h2>

                <div className="sa-field">
                  <label htmlFor="customer_name" className="sa-field__label">
                    First name or nickname (optional)
                  </label>
                  <input
                    id="customer_name"
                    type="text"
                    name="customer_name"
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="sa-input"
                    placeholder="e.g., Maria"
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="customer_note" className="sa-field__label">
                    Short description or assistance note (optional)
                  </label>
                  <textarea
                    id="customer_note"
                    name="customer_note"
                    maxLength={255}
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    className="sa-textarea"
                    placeholder="e.g., Wearing a blue jacket, seated near the Service Desk"
                  />
                  <p className="sa-field__hint">
                    Used only to recognize you at handover and cleared after{" "}
                    {PRIVACY_RETENTION_HOURS} hours.{" "}
                    <Link href="/privacy?back=/checkout">Privacy details</Link>
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                    marginTop: "1.25rem",
                  }}
                >
                  {!hasIssues ? (
                    <button
                      type="submit"
                      className="sa-btn sa-btn--yellow"
                      disabled={submitting}
                    >
                      {submitting ? "Submitting request..." : "Submit request →"}
                    </button>
                  ) : (
                    <Link href="/basket" className="sa-btn sa-btn--outline">
                      &larr; Return to basket
                    </Link>
                  )}
                </div>
              </form>
            </section>

            <aside className="sa-card" aria-label="Items in this request">
              <h2
                style={{
                  margin: "0 0 0.85rem",
                  fontSize: "1.15rem",
                  color: "var(--sa-text-heading)",
                }}
              >
                Order Summary
              </h2>
              <ul className="sa-track-items-list" style={{ marginBottom: "0.85rem" }}>
                {items.map((it) => (
                  <li key={it.product_id}>
                    {it.quantity} &times; {it.name}{" "}
                    <span style={{ color: "var(--sa-text-muted)", fontWeight: 600 }}>
                      ({it.subtotal_formatted})
                    </span>
                  </li>
                ))}
              </ul>
              <div className="sa-summary-row">
                <span>Total items</span>
                <strong>{itemCount}</strong>
              </div>
              <div className="sa-summary-row sa-summary-row--total">
                <span>Total Amount</span>
                <span>{totalFormatted}</span>
              </div>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
