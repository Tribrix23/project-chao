"use client";

import React from "react";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import { useAccessibility } from "./AccessibilityProvider";
import type { AuthUser } from "@/lib/session";

export function TopBar({
  isPortalPage = false,
  portalHref = "/",
  authUser = null,
}: {
  isPortalPage?: boolean;
  portalHref?: string;
  authUser?: AuthUser | null;
}) {
  const { basketCount } = useAccessibility();
  const basketLabel =
    basketCount === 1 ? "1 item in basket" : `${basketCount} items in basket`;

  return (
    <header className="sa-topbar" role="banner">
      <div className="sa-topbar__inner">
        <Link
          href={isPortalPage ? portalHref : "/"}
          className="sa-brand"
          aria-label={`${APP_NAME} home`}
        >
          <span className="sa-brand__mark" aria-hidden="true">
            S
          </span>
          <span className="sa-brand__text">
            <span className="sa-brand__name">{APP_NAME}</span>
          </span>
        </Link>

        {!isPortalPage ? (
          <Link
            href="/basket"
            className="sa-basket-link"
            aria-label="View shopping basket"
          >
            <span className="sa-basket-link__dot" aria-hidden="true" />
            <span data-basket-count-label>{basketLabel}</span>
          </Link>
        ) : authUser ? (
          <span
            className="sa-badge sa-badge--info"
            style={{ fontSize: "0.85rem", padding: "0.35rem 0.75rem" }}
          >
            {authUser.role}: {authUser.full_name}
          </span>
        ) : null}
      </div>
    </header>
  );
}
