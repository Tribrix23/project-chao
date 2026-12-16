"use client";

import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import type { AuthUser } from "@/lib/session";
import { useAccessibility } from "./AccessibilityProvider";

interface PortalNavItem {
  href: string;
  label: string;
  active: boolean;
  count?: number;
}

export function PortalSidebar({ user, items, open, onClose }: {
  user: AuthUser;
  items: PortalNavItem[];
  open: boolean;
  onClose: () => void;
}) {
  const { confirmAction } = useAccessibility();

  return (
    <>
      <div className={`sa-drawer-backdrop${open ? " is-open" : ""}`} aria-hidden="true" onClick={onClose} />
      <aside className={`sa-sidebar sa-sidebar--green${open ? " is-drawer-open" : ""}`} aria-label={`${user.role === "Administrator" ? "Admin" : "Staff"} navigation`}>
        <div className="sa-sidebar__head">
          <div className="sa-sidebar__head-row">
            <div>
              <div className="sa-sidebar__title">{APP_NAME}</div>
              <div className="sa-sidebar__sub">{user.role === "Administrator" ? "Admin" : "Staff"} · {user.full_name}</div>
            </div>
            <button type="button" className="sa-drawer-close" aria-label="Close navigation menu" onClick={onClose}>&times;</button>
          </div>
        </div>
        <nav className="sa-sidebar__nav" aria-label="Workspace">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className={`sa-sidebar__link${item.active ? " is-active" : ""}`} aria-current={item.active ? "page" : undefined} onClick={onClose}>
              <span>{item.label}</span>
              {item.count !== undefined && <span className="sa-sidebar__badge">{item.count}</span>}
            </Link>
          ))}
        </nav>
        <div className="sa-sidebar__footer">
          <button
            type="button"
            className="sa-sidebar__link"
            style={{ width: "100%", textAlign: "left", background: "transparent", border: 0, cursor: "pointer" }}
            onClick={() => {
              onClose();
              confirmAction({
                title: "Sign out?",
                message: "Are you sure you want to sign out of your account?",
                onConfirm: () => {
                  window.location.assign("/api/auth/logout");
                },
              });
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}
