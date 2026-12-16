"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDatetime } from "@/lib/helpers";
import type { HelpCallRecord, ServicePointRecord } from "@/lib/repositories";
import { useAccessibility } from "@/components/AccessibilityProvider";

const TOPICS = [
  "Need help using the kiosk",
  "Looking for a specific item",
  "Accessibility or mobility assistance",
  "Question about an existing request",
  "Other in-store assistance",
];

export function HelpClient({
  servicePoints,
  recentCalls,
}: {
  servicePoints: ServicePointRecord[];
  recentCalls: HelpCallRecord[];
}) {
  const router = useRouter();
  const { showToast } = useAccessibility();

  const [spId, setSpId] = useState<number>(servicePoints[0]?.id ?? 0);
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_point_id: spId,
          topic,
          customer_note: note,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(data.message || "Help call logged!", "success");
        setNote("");
        router.refresh();
      } else {
        setFormError(data.message || "Could not submit your help call.");
      }
    } catch {
      setFormError("Network error while logging help call.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
      <p className="sa-eyebrow">STAFF ASSISTANCE</p>
      <h1 className="sa-title">Ask staff for help</h1>
      <p className="sa-subtitle" style={{ marginBottom: "1.25rem" }}>
        Log an in-store assistance call or review the kiosk guide at any time.
      </p>

      <div className="sa-speak-callout">
        <div className="sa-speak-callout__left">
          <span className="sa-speak-callout__icon" aria-hidden="true">
            ?
          </span>
          <div>
            <h2 className="sa-speak-callout__title">
              Need quick kiosk instructions?
            </h2>
            <p className="sa-speak-callout__desc">
              View the 3-step guide for browsing, building requests, and tracking.
            </p>
          </div>
        </div>
        <Link href="/how-to-use?back=/help" className="sa-btn sa-btn--green sa-btn--sm">
          How to use this kiosk
        </Link>
      </div>

      {formError && (
        <div className="sa-alert sa-alert--error" role="alert">
          {formError}
        </div>
      )}

      <div className="sa-alert sa-alert--info" role="note">
        <span>
          <strong>Kiosk assistance:</strong> Your help call is recorded for this kiosk session with a reference code. Please stay near your selected handover point so a store team member can assist you.
        </span>
      </div>

      <section className="sa-card" style={{ marginBottom: "1.5rem" }}>
        <h2
          style={{
            margin: "0 0 1rem",
            fontSize: "1.2rem",
            color: "var(--sa-text-heading)",
          }}
        >
          Request a staff member
        </h2>

        <form onSubmit={handleSubmit}>
          <div className="sa-field">
            <label htmlFor="help_service_point" className="sa-field__label">
              Where should staff meet you?
            </label>
            <select
              id="help_service_point"
              name="service_point_id"
              className="sa-select"
              style={{ width: "100%" }}
              value={spId}
              onChange={(e) => setSpId(Number(e.target.value))}
              required
            >
              {servicePoints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.floor_label})
                </option>
              ))}
            </select>
          </div>

          <div className="sa-field">
            <label htmlFor="help_topic" className="sa-field__label">
              What do you need help with?
            </label>
            <select
              id="help_topic"
              name="topic"
              className="sa-select"
              style={{ width: "100%" }}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              required
            >
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="sa-field">
            <label htmlFor="help_note" className="sa-field__label">
              Additional note (optional)
            </label>
            <textarea
              id="help_note"
              name="customer_note"
              maxLength={255}
              className="sa-textarea"
              placeholder="Optional details or request code"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="submit"
              className="sa-btn sa-btn--yellow"
              disabled={submitting}
            >
              {submitting ? "Sending help call..." : "Call staff now"}
            </button>
            <Link href="/browse" className="sa-btn sa-btn--outline">
              Continue browsing
            </Link>
          </div>
        </form>
      </section>

      {recentCalls.length > 0 && (
        <section className="sa-card" aria-label="Your recent help calls">
          <h2
            style={{
              margin: "0 0 0.85rem",
              fontSize: "1.1rem",
              color: "var(--sa-text-heading)",
            }}
          >
            Your logged help calls (this session)
          </h2>
          <div className="sa-requests-list">
            {recentCalls.map((call) => (
              <div
                key={call.help_code}
                className="sa-request-row"
                style={{ padding: "0.85rem 1rem" }}
              >
                <div>
                  <strong style={{ color: "var(--sa-green)" }}>{call.help_code}</strong>{" "}
                  &middot; <strong>{call.topic}</strong>
                  <div style={{ fontSize: "0.85rem", color: "var(--sa-text-muted)" }}>
                    Location: {call.service_point_name} &middot; Logged{" "}
                    {formatDatetime(call.created_at)}
                  </div>
                </div>
                <span className="sa-stage-pill sa-stage-pill--pending">
                  {call.status.charAt(0).toUpperCase() + call.status.slice(1)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
