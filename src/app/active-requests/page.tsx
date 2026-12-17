import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { formatDatetime, formatPeso } from "@/lib/helpers";
import { ensureSupabaseHydrated } from "@/lib/db";
import { listActiveRequests } from "@/lib/repositories";
import { getKioskToken } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";

export const metadata: Metadata = {
  title: "Active requests",
};

export default async function ActiveRequestsPage() {
  await ensureSupabaseHydrated(true);
  const activeRequests = listActiveRequests(50);
  const sessionToken = await getKioskToken();

  return (
    <>
      <TopBar />
      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <div className="sa-browse-header">
          <div>
            <p className="sa-eyebrow">LIVE QUEUE</p>
            <h1 className="sa-title">Active requests ({activeRequests.length})</h1>
            <p className="sa-subtitle">
              Currently open retrieval requests in SmartAssist.
            </p>
          </div>
          <Link href="/track" className="sa-btn sa-btn--yellow sa-btn--sm">
            Look up by code
          </Link>
        </div>

        {activeRequests.length === 0 ? (
          <section className="sa-empty-state">
            <h2 className="sa-empty-state__title">No active requests right now</h2>
            <p className="sa-empty-state__desc">
              There are currently 0 active requests in the database queue. Start browsing to create a new assistance request.
            </p>
            <div className="sa-empty-state__actions">
              <Link href="/browse" className="sa-btn sa-btn--yellow">
                Browse products &rarr;
              </Link>
              <Link href="/" className="sa-btn sa-btn--outline">
                Back to welcome
              </Link>
            </div>
          </section>
        ) : (
          <section className="sa-requests-list" aria-label="Active requests list">
            {activeRequests.map((req) => {
              const isMine = req.session_token === sessionToken;
              const pillClass =
                req.status_code === "pending"
                  ? "sa-stage-pill--pending"
                  : "sa-stage-pill--active";

              return (
                <article key={req.id} className="sa-request-row">
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.6rem",
                        flexWrap: "wrap",
                        marginBottom: "0.3rem",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: "1.25rem",
                          color: "var(--sa-green)",
                          letterSpacing: "0.03em",
                        }}
                      >
                        {req.request_code}
                      </strong>
                      <span className={`sa-stage-pill ${pillClass}`}>
                        {req.status_label}
                      </span>
                      {isMine && (
                        <span className="sa-status-badge sa-status-badge--available">
                          Your session
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: "0.9rem", color: "var(--sa-text-muted)" }}>
                      Handover: <strong>{req.service_point_name}</strong> &middot; Items:{" "}
                      <strong>{req.total_items}</strong> &middot; Total:{" "}
                      <strong>{formatPeso(req.total_amount)}</strong> &middot; Staff:{" "}
                      <strong>{req.assigned_staff_name || "Not assigned yet"}</strong>
                    </div>
                    <div
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--sa-text-muted)",
                        marginTop: "0.2rem",
                      }}
                    >
                      Submitted {formatDatetime(req.created_at)}
                    </div>
                  </div>

                  <Link
                    href={`/track?code=${encodeURIComponent(req.request_code)}`}
                    className="sa-btn sa-btn--green sa-btn--sm"
                  >
                    Track status &rarr;
                  </Link>
                </article>
              );
            })}
          </section>
        )}
      </main>
      <BottomNav backHref="/browse" activeRequestsCount={activeRequests.length} />
    </>
  );
}
