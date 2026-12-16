import React from "react";
import Link from "next/link";
import { APP_NAME, PRIVACY_RETENTION_HOURS, STORE_NAME } from "@/lib/config";
import { HeroIllustration } from "@/components/HeroIllustration";

export default function WelcomePage() {
  return (
    <main className="sa-page-wrap sa-page-wrap--welcome" role="main">
      <header className="sa-welcome-header">
        <Link href="/" className="sa-brand">
          <span className="sa-brand__mark sa-brand__mark--lg" aria-hidden="true">
            S
          </span>
          <span className="sa-brand__text">
            <span className="sa-brand__name sa-brand__name--lg">{APP_NAME}</span>
            <span className="sa-brand__store">at {STORE_NAME}</span>
          </span>
        </Link>
      </header>

      <section className="sa-welcome-hero" aria-labelledby="welcome-heading">
        <div>
          <p className="sa-eyebrow">IN-STORE ASSISTANCE KIOSK</p>
          <h1 id="welcome-heading" className="sa-welcome-hero__title">
            No stairs.
            <br />
            No stress.
          </h1>
          <p className="sa-welcome-hero__lead">We&apos;ll bring it to you.</p>
          <p className="sa-welcome-hero__desc">
            Browse products on every floor. A staff member will retrieve your items and meet you at a handover point.
          </p>
        </div>

        <HeroIllustration />
      </section>

      <section aria-label="Primary actions">
        <Link href="/browse" className="sa-cta-start">
          <span className="sa-cta-start__left">
            <span className="sa-cta-start__badge" aria-hidden="true">
              1
            </span>
            <span>
              <span className="sa-cta-start__title">TAP TO START</span>
              <span className="sa-cta-start__sub">No account or ID needed</span>
            </span>
          </span>
          <span className="sa-cta-start__arrow" aria-hidden="true">
            &rarr;
          </span>
        </Link>

        <div className="sa-welcome-actions">
          <Link href="/how-to-use" className="sa-btn sa-btn--green sa-btn--pill">
            <span aria-hidden="true">?</span>
            <span>How to use this kiosk</span>
          </Link>

          <Link href="/track" className="sa-btn sa-btn--green sa-btn--pill">
            <span aria-hidden="true">&#128337;</span>
            <span>Track my request</span>
          </Link>

          <Link href="/help" className="sa-btn sa-btn--green sa-btn--pill">
            <span aria-hidden="true">&#128075;</span>
            <span>Ask staff for help</span>
          </Link>
        </div>
      </section>

      <footer className="sa-welcome-footer" role="contentinfo">
        <p>
          SmartAssist supplements in-store service. Store staff always make the final decision.
        </p>
        <p>
          If you add a name or description, it is used only to recognize you at handover and cleared after{" "}
          {PRIVACY_RETENTION_HOURS} hours.
        </p>
        <div
          style={{
            display: "flex",
            gap: "1.25rem",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Link href="/privacy" className="sa-welcome-footer__privacy">
            Learn more about privacy
          </Link>
          <Link href="/login" className="sa-welcome-footer__privacy">
            Staff Portal
          </Link>
        </div>
      </footer>
    </main>
  );
}
