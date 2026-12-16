import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { countActiveRequests } from "@/lib/repositories";
import { safeReturnUrl } from "@/lib/helpers";
import { BottomNav } from "@/components/BottomNav";

export const metadata: Metadata = {
  title: "How to use this kiosk",
};

export default async function HowToUsePage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string }>;
}) {
  const sp = await searchParams;
  const backUrl = safeReturnUrl(sp.back, "/");
  const activeCount = countActiveRequests();

  return (
    <>
      <header className="sa-green-topbar" role="banner">
        <Link href={backUrl} className="sa-green-topbar__back">
          <span aria-hidden="true">&larr;</span>
          <span>Back</span>
        </Link>
      </header>

      <main className="sa-page-wrap sa-page-wrap--narrow" role="main">
        <p className="sa-eyebrow">HELP GUIDE</p>
        <h1 className="sa-title">How to use this kiosk</h1>
        <p className="sa-subtitle">
          Everything works by touch or keyboard. You do not need an account.
        </p>

        <section className="sa-guide-steps" aria-label="Three steps to use SmartAssist">
          <article className="sa-guide-card">
            <span className="sa-guide-card__num" aria-hidden="true">
              1
            </span>
            <h2 className="sa-guide-card__title">Browse or search</h2>
            <p className="sa-guide-card__desc">
              Find products that are difficult to reach.
            </p>
          </article>

          <article className="sa-guide-card">
            <span className="sa-guide-card__num" aria-hidden="true">
              2
            </span>
            <h2 className="sa-guide-card__title">Build your request</h2>
            <p className="sa-guide-card__desc">
              Choose quantities and a handover point.
            </p>
          </article>

          <article className="sa-guide-card">
            <span className="sa-guide-card__num" aria-hidden="true">
              3
            </span>
            <h2 className="sa-guide-card__title">Meet a staff member</h2>
            <p className="sa-guide-card__desc">
              Save your short code and track progress.
            </p>
          </article>
        </section>

        <section className="sa-speak-callout" aria-label="Speak with a staff member">
          <div className="sa-speak-callout__left">
            <span className="sa-speak-callout__icon" aria-hidden="true">
              ?
            </span>
            <div>
              <h2 className="sa-speak-callout__title">
                Would you rather speak with someone?
              </h2>
              <p className="sa-speak-callout__desc">
                Ask a staff member at any time. You can still use this kiosk afterward.
              </p>
            </div>
          </div>
          <Link href="/help?back=/how-to-use" className="sa-btn sa-btn--yellow">
            Call staff
          </Link>
        </section>

        <div className="sa-guide-footer-action">
          <Link href="/browse" className="sa-btn sa-btn--green">
            <span>Continue browsing</span>
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </main>

      <BottomNav backHref={backUrl} activeRequestsCount={activeCount} />
    </>
  );
}
