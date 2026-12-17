import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ensureSupabaseHydrated } from "@/lib/db";
import { formatPeso } from "@/lib/helpers";
import { countActiveRequests, getRequestByCode } from "@/lib/repositories";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { CopyCodeButton } from "./CopyCodeButton";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}): Promise<Metadata> {
  await ensureSupabaseHydrated(true);
  const sp = await searchParams;
  const code = (sp.code ?? "").trim().toUpperCase();
  const req = code ? getRequestByCode(code) : null;
  return {
    title: req ? `Request ${req.request_code}` : "Request confirmation",
  };
}

export default async function ConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  await ensureSupabaseHydrated(true);
  const sp = await searchParams;
  const code = (sp.code ?? "").trim().toUpperCase();
  const request = code ? getRequestByCode(code) : null;
  const activeCount = countActiveRequests();

  return (
    <>
      <TopBar />
      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <div className="sa-step-pill" aria-label="Step 4 of 4: Request confirmed">
          <strong>Step 4 of 4</strong>
          <span aria-hidden="true">&middot;</span>
          <span>Request confirmed</span>
        </div>

        {!request ? (
          <section className="sa-empty-state" role="alert">
            <h1 className="sa-empty-state__title">Request confirmation not found</h1>
            <p className="sa-empty-state__desc">
              We could not find a saved request matching that code. If you already have a request code, you can look it up on the tracker.
            </p>
            <div className="sa-empty-state__actions">
              <Link href="/track" className="sa-btn sa-btn--yellow">
                Track my request
              </Link>
              <Link href="/browse" className="sa-btn sa-btn--outline">
                Browse products
              </Link>
            </div>
          </section>
        ) : (
          <section className="sa-card">
            <p className="sa-eyebrow">REQUEST SUBMITTED</p>
            <h1 className="sa-title">Save your short request code</h1>
            <p className="sa-subtitle">
              Admin will review your request and assign a nearby available staff member to retrieve your items and meet you at{" "}
              <strong>{request.service_point_name}</strong>.
            </p>

            <div className="sa-confirm-code-box">
              <div
                style={{
                  fontSize: "0.86rem",
                  fontWeight: 700,
                  color: "var(--sa-text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Your request code
              </div>
              <div className="sa-confirm-code-box__code">
                {request.request_code}
              </div>
              <CopyCodeButton code={request.request_code} />
            </div>

            <div className="sa-track-meta">
              <div>
                <p className="sa-track-meta__label">Items requested</p>
                <ul className="sa-track-items-list">
                  {request.items.map((item) => (
                    <li key={item.product_id}>
                      {item.quantity} &times; {item.product_name_snapshot}{" "}
                      <span
                        style={{ color: "var(--sa-text-muted)", fontWeight: 600 }}
                      >
                        ({formatPeso(item.subtotal)})
                      </span>
                    </li>
                  ))}
                </ul>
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
                <p className="sa-track-meta__label">Total Amount</p>
                <p
                  className="sa-track-meta__value"
                  style={{ fontSize: "1.2rem", color: "var(--sa-green)" }}
                >
                  {formatPeso(request.total_amount)}
                </p>
                <p
                  style={{
                    margin: "0.2rem 0 0",
                    fontSize: "0.82rem",
                    color: "var(--sa-text-muted)",
                  }}
                >
                  Status: {request.status_label}
                </p>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                gap: "0.75rem",
                flexWrap: "wrap",
                justifyContent: "center",
                marginTop: "1.25rem",
              }}
            >
              <Link
                href={`/track?code=${encodeURIComponent(request.request_code)}`}
                className="sa-btn sa-btn--yellow"
              >
                Track my request &rarr;
              </Link>
              <Link href="/browse" className="sa-btn sa-btn--green">
                Browse more products
              </Link>
              <Link href="/" className="sa-btn sa-btn--outline">
                Return to start
              </Link>
            </div>
          </section>
        )}
      </main>
      <BottomNav backHref="/browse" activeRequestsCount={activeCount} />
    </>
  );
}
