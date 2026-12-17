import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { formatDatetime, formatPeso } from "@/lib/helpers";
import { ensureSupabaseHydrated } from "@/lib/db";
import {
  countActiveRequests,
  getAllRequestStatuses,
  getRequestByCode,
  listActiveRequests,
} from "@/lib/repositories";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { Timeline } from "@/components/Timeline";

export const metadata: Metadata = {
  title: "Track my request",
};

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const sp = await searchParams;
  await ensureSupabaseHydrated(true);
  const rawCode = (sp.code ?? "").trim();
  const searched = rawCode !== "";
  const request = searched ? getRequestByCode(rawCode) : null;
  const lookupError =
    searched && !request
      ? `Request code "${rawCode.toUpperCase()}" was not found. Please verify the code shown after submitting and try again.`
      : null;

  const allStatuses = getAllRequestStatuses();
  const activeCount = countActiveRequests();
  const recentActive = !searched ? listActiveRequests(4) : [];
  const firstActiveCode = recentActive[0]?.request_code ?? null;

  const stagePillClass = request
    ? request.status_code === "delivered"
      ? "sa-stage-pill--delivered"
      : request.status_code === "pending"
      ? "sa-stage-pill--pending"
      : "sa-stage-pill--active"
    : "";

  return (
    <>
      <TopBar />
      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <header className="sa-tracker-header">
          <p className="sa-eyebrow">REQUEST TRACKER</p>
          <h1 className="sa-title">Track my request</h1>
          <p className="sa-subtitle">Enter the code shown after you submitted.</p>
        </header>

        <section className="sa-tracker-form-wrap" aria-label="Look up request code">
          <form method="get" action="/track">
            <label htmlFor="sa-request-code" className="sa-tracker-form__label">
              Request code
            </label>
            <div className="sa-tracker-form__row">
              <input
                id="sa-request-code"
                type="text"
                name="code"
                defaultValue={rawCode.toUpperCase()}
                className="sa-input sa-input--code"
                placeholder="Enter request code"
                autoComplete="off"
                required
              />
              <button
                type="submit"
                className="sa-btn sa-btn--yellow"
                style={{ whiteSpace: "nowrap" }}
              >
                Check status
              </button>
            </div>
          </form>
        </section>

        {lookupError && (
          <div className="sa-alert sa-alert--error" role="alert">
            <span>{lookupError}</span>
          </div>
        )}

        {request ? (
          <section
            className="sa-card"
            aria-label={`Request details for ${request.request_code}`}
          >
            <div className="sa-track-card__top">
              <div>
                <p className="sa-track-card__kicker">Request</p>
                <h2 className="sa-track-card__code">{request.request_code}</h2>
              </div>

              <span className={`sa-stage-pill ${stagePillClass}`}>
                {request.badge_description}
              </span>
            </div>

            <div className="sa-track-meta">
              <div>
                <p className="sa-track-meta__label">Items</p>
                <ul className="sa-track-items-list">
                  {request.items.map((item) => (
                    <li key={item.product_id}>
                      {item.quantity} &times; {item.product_name_snapshot}{" "}
                      <span
                        style={{ fontWeight: 600, color: "var(--sa-text-muted)" }}
                      >
                        &mdash; {formatPeso(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div
                  style={{
                    marginTop: "0.5rem",
                    fontSize: "0.9rem",
                    fontWeight: 800,
                    color: "var(--sa-green)",
                  }}
                >
                  Total: {formatPeso(request.total_amount)}
                </div>
              </div>

              <div>
                <p className="sa-track-meta__label">Handover point</p>
                <p className="sa-track-meta__value">{request.service_point_name}</p>
                <p
                  style={{
                    margin: "0.2rem 0 0",
                    fontSize: "0.82rem",
                    color: "var(--sa-text-muted)",
                  }}
                >
                  {request.service_point_floor}
                </p>
              </div>

              <div>
                <p className="sa-track-meta__label">Assigned staff</p>
                <p className="sa-track-meta__value">
                  {request.assigned_staff_name || "Not assigned yet"}
                </p>
              </div>
            </div>

            {request.is_terminal === 0 ? (
              <div className="sa-queue-pill">
                {request.status === "Pending" ? "Awaiting admin review and staff assignment" : request.status === "Assigned" ? "A staff member has been assigned to collect your items" : request.status === "In Retrieval" ? "Your staff member is collecting your items" : "Your staff member is on the way to your handover point"}
              </div>
            ) : (
              <div className="sa-queue-pill">
                Completed &mdash; thank you for using SmartAssist
              </div>
            )}

            <Timeline
              allStatuses={allStatuses}
              currentStageOrder={request.stage_order}
            />

            <div className="sa-track-footer">
              <span>
                Submitted: <strong>{formatDatetime(request.created_at)}</strong>
              </span>
              <span>
                Last updated: <strong>{formatDatetime(request.updated_at)}</strong>
              </span>
            </div>

            <div
              style={{
                marginTop: "1rem",
                display: "flex",
                gap: "0.75rem",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Link
                href={`/track?code=${encodeURIComponent(request.request_code)}`}
                className="sa-btn sa-btn--outline sa-btn--sm"
              >
                Refresh status
              </Link>
              <Link
                href={`/help?back=${encodeURIComponent(`/track?code=${request.request_code}`)}`}
                className="sa-btn sa-btn--outline sa-btn--sm"
              >
                Need help with this request?
              </Link>
            </div>
          </section>
        ) : !searched ? (
          <section className="sa-empty-state">
            <h2 className="sa-empty-state__title">Ready to check your request</h2>
            <p className="sa-empty-state__desc">
              {recentActive.length > 0 ? (
                <>
                  Enter your SmartAssist code above (or try an active code such as{" "}
                  {recentActive.map((item, idx) => (
                    <React.Fragment key={item.request_code}>
                      {idx > 0 && (idx === recentActive.length - 1 ? ", or " : ", ")}
                      <strong>{item.request_code}</strong>
                    </React.Fragment>
                  ))}
                  ) to view retrieval progress.
                </>
              ) : (
                "Enter your SmartAssist code above to view retrieval progress."
              )}
            </p>
            <div className="sa-empty-state__actions">
              {firstActiveCode && (
                <Link
                  href={`/track?code=${encodeURIComponent(firstActiveCode)}`}
                  className="sa-btn sa-btn--yellow sa-btn--sm"
                >
                  Try {firstActiveCode}
                </Link>
              )}
              <Link href="/active-requests" className="sa-btn sa-btn--outline sa-btn--sm">
                View active requests
              </Link>
            </div>
          </section>
        ) : null}
      </main>
      <BottomNav backHref="/" activeRequestsCount={activeCount} />
    </>
  );
}
