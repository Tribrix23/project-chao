import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { APP_NAME, PRIVACY_RETENTION_HOURS, STORE_NAME } from "@/lib/config";
import { countActiveRequests } from "@/lib/repositories";
import { safeReturnUrl } from "@/lib/helpers";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";

export const metadata: Metadata = {
  title: "Privacy information",
};

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string }>;
}) {
  const sp = await searchParams;
  const backUrl = safeReturnUrl(sp.back, "/");
  const activeCount = countActiveRequests();

  return (
    <>
      <TopBar />
      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <p className="sa-eyebrow">PRIVACY &amp; SERVICE NOTICE</p>
        <h1 className="sa-title">Privacy at {APP_NAME}</h1>
        <p className="sa-subtitle" style={{ marginBottom: "1.5rem" }}>
          Designed for in-store assistance at {STORE_NAME} with minimal data collection.
        </p>

        <section className="sa-card" style={{ display: "grid", gap: "1.15rem" }}>
          <div>
            <h2
              style={{
                margin: "0 0 0.35rem",
                fontSize: "1.1rem",
                color: "var(--sa-text-heading)",
              }}
            >
              1. No account or ID required
            </h2>
            <p style={{ margin: 0, color: "var(--sa-text-muted)" }}>
              You can browse products, build a shopping basket, submit retrieval requests, and track progress without creating an account, signing in, or providing government ID.
            </p>
          </div>

          <div>
            <h2
              style={{
                margin: "0 0 0.35rem",
                fontSize: "1.1rem",
                color: "var(--sa-text-heading)",
              }}
            >
              2. Optional handover recognition details
            </h2>
            <p style={{ margin: 0, color: "var(--sa-text-muted)" }}>
              If you optionally add a first name or short visual description during request submission, it is used solely to help store staff recognize you at your chosen handover point and is scheduled to expire after {PRIVACY_RETENTION_HOURS} hours.
            </p>
          </div>

          <div>
            <h2
              style={{
                margin: "0 0 0.35rem",
                fontSize: "1.1rem",
                color: "var(--sa-text-heading)",
              }}
            >
              3. Session cookies &amp; accessibility settings
            </h2>
            <p style={{ margin: 0, color: "var(--sa-text-muted)" }}>
              SmartAssist uses a temporary browser session token to preserve your shopping basket and accessibility choices (Text Normal/Large and Higher Contrast ON/OFF) while you move between kiosk screens.
            </p>
          </div>

          <div>
            <h2
              style={{
                margin: "0 0 0.35rem",
                fontSize: "1.1rem",
                color: "var(--sa-text-heading)",
              }}
            >
              4. In-store staff authority
            </h2>
            <p style={{ margin: 0, color: "var(--sa-text-muted)" }}>
              SmartAssist supplements in-store service. Prices shown are for reference only, and store staff always make the final decision regarding stock confirmation and handover.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              gap: "0.75rem",
              flexWrap: "wrap",
              paddingTop: "0.5rem",
            }}
          >
            <Link href={backUrl} className="sa-btn sa-btn--green">
              &larr; Return
            </Link>
            <Link href="/browse" className="sa-btn sa-btn--yellow">
              Browse products
            </Link>
          </div>
        </section>
      </main>
      <BottomNav backHref={backUrl} activeRequestsCount={activeCount} />
    </>
  );
}
