"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./staff.module.css";
import { PortalSidebar } from "@/components/PortalSidebar";
import type { MapArea, StoreLayout } from "@/lib/store-layout";
import { StaffStoreMap } from "./StaffStoreMap";
import type { DispatchStaff, FloorOption } from "@/lib/dispatch";
import type { SuggestedBatch } from "@/lib/algorithms/batchingEngine";
import { formatDatetime, formatPeso } from "@/lib/helpers";
import type { HydratedRequest, ServicePointRecord } from "@/lib/repositories";
import type { AuthUser } from "@/lib/session";
import { useAccessibility } from "@/components/AccessibilityProvider";

export interface StaffBatchRow {
  batch_id: number;
  floor_number: number;
  section_summary: string | null;
  handover_location: string | null;
  batch_status: string;
  total_requests: number;
  created_at: string;
  staff_name: string | null;
}

export interface StaffHelpCallRow {
  help_id: number;
  help_code: string;
  topic: string;
  customer_note: string | null;
  status: string;
  created_at: string;
  service_point_name: string;
}

export interface StaffProductOption {
  product_id: number;
  product_name: string;
  floor_label: string;
  stock_quantity: number;
}

function playWebAlarmRing() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    // Urgent multi-pulse dual-tone alarm ring
    const pulseStarts = [0, 0.26, 0.76, 1.02, 1.52, 1.78];
    pulseStarts.forEach((delay) => {
      const start = now + delay;
      const duration = 0.2;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = "sine";
      osc1.frequency.setValueAtTime(880, start);
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(1108.73, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.012);
      gain.gain.setValueAtTime(0.16, start + duration - 0.02);
      gain.gain.linearRampToValueAtTime(0.0001, start + duration);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + duration + 0.01);
      osc2.stop(start + duration + 0.01);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2400);
  } catch {
    // Ignore Web Audio errors on restricted devices.
  }
}

function triggerWebAlertFeedback(
  title: string,
  body: string,
  options?: { requestPermission?: boolean }
) {
  playWebAlarmRing();
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([400, 140, 400, 140, 500]);
    } catch {
      // Ignore vibration errors on unsupported browsers.
    }
  }
  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore notification constructor errors.
      }
    } else if (options?.requestPermission && Notification.permission === "default") {
      void Notification.requestPermission().then((perm) => {
        if (perm === "granted") {
          try {
            new Notification(title, { body });
          } catch {
            // Ignore notification constructor errors.
          }
        }
      }).catch(() => {});
    }
  }
}

export function StaffClient({
  authUser,
  presence,
  floors,
  areas,
  layout,
  activeTab,
  priorityFilter,
  statusFilter,
  queueRows,
  kpiCounts,
  suggestedBatches,
  activeBatches,
  helpCalls,
  servicePoints,
  products,
}: {
  authUser: AuthUser;
  presence: DispatchStaff;
  floors: FloorOption[];
  areas: MapArea[];
  layout: StoreLayout | null;
  activeTab: string;
  priorityFilter: string;
  statusFilter: string;
  queueRows: HydratedRequest[];
  kpiCounts: {
    openCount: number;
    pendingCount: number;
    highCount: number;
    batchCount: number;
    helpCount: number;
  };
  suggestedBatches: SuggestedBatch[];
  activeBatches: StaffBatchRow[];
  helpCalls: StaffHelpCallRow[];
  servicePoints: ServicePointRecord[];
  products: StaffProductOption[];
}) {
  const router = useRouter();
  const { showToast } = useAccessibility();
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [myArea, setMyArea] = useState(presence.area_id ?? "");
  const [myFloor, setMyFloor] = useState(String(presence.current_floor ?? floors[0]?.number ?? ""));
  const [mySection, setMySection] = useState(presence.current_section);
  const [myAvailability, setMyAvailability] = useState(presence.availability);
  const [feedError, setFeedError] = useState("");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeTab]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // Live dashboard state (auto-refreshes every 5s on dashboard tab)
  const [liveQueue, setLiveQueue] = useState<HydratedRequest[]>(queueRows);
  const [liveKpis, setLiveKpis] = useState(kpiCounts);
  const [liveLayout, setLiveLayout] = useState<StoreLayout | null>(layout);
  const [liveHelpCalls, setLiveHelpCalls] = useState<StaffHelpCallRow[]>(
    helpCalls.filter((h) => h.status === "open")
  );
  const [testRinging, setTestRinging] = useState(false);
  const prevAlertTotalRef = useRef<number>(kpiCounts.openCount + kpiCounts.helpCount);

  useEffect(() => {
    setLiveQueue(queueRows);
    setLiveKpis(kpiCounts);
    setLiveLayout(layout);
    setLiveHelpCalls(helpCalls.filter((h) => h.status === "open"));
  }, [queueRows, kpiCounts, layout, helpCalls]);

  const pollStaffFeed = useCallback(async () => {
    try {
      const res = await fetch("/api/staff", { cache: "no-store" });
      if (!res.ok) { setFeedError("Could not refresh assignments. Please refresh the page."); return; }
      const data = await res.json();
      if (data.ok) {
        setFeedError("");
        const nextKpis = data.kpiCounts ?? kpiCounts;
        const nextTotal = (nextKpis.openCount ?? 0) + (nextKpis.helpCount ?? 0);
        if (nextTotal > prevAlertTotalRef.current) {
          triggerWebAlertFeedback(
            `New SmartAssist Alert (${nextTotal} pending)`,
            nextKpis.openCount > 0
              ? `${nextKpis.openCount} assigned request(s) waiting for pickup.`
              : `${nextKpis.helpCount} customer help call(s) waiting.`
          );
        }
        prevAlertTotalRef.current = nextTotal;
        setLiveQueue(data.openQueue ?? []);
        setLiveKpis(nextKpis);
        if (data.layout !== undefined) setLiveLayout(data.layout);
        setLiveHelpCalls(data.helpCalls ?? []);

      }
    } catch {
      setFeedError("Connection interrupted. Displaying the last received assignments.");
    }
  }, [kpiCounts]);

  useEffect(() => {
    if (["assist", "availability"].includes(activeTab)) return;
    const id = window.setInterval(() => {
      void pollStaffFeed();
      if (activeTab !== "dashboard") router.refresh();
    }, 5000);
    return () => window.clearInterval(id);
  }, [activeTab, pollStaffFeed, router]);

  useEffect(() => {
    const es = new EventSource("/api/realtime");
    const onUpdate = () => {
      void pollStaffFeed();
      if (activeTab !== "dashboard") router.refresh();
    };
    es.addEventListener("update", onUpdate);
    return () => {
      es.removeEventListener("update", onUpdate);
      es.close();
    };
  }, [activeTab, pollStaffFeed, router]);

  // Per-row state for status & cancel reason & priority override
  const [statusSelections, setStatusSelections] = useState<Record<number, string>>({});
  const [cancelReasons, setCancelReasons] = useState<Record<number, string>>({});
  const [prioSelections, setPrioSelections] = useState<Record<number, string>>({});

  // Staff-assisted form state
  const [assistProductId, setAssistProductId] = useState<number>(
    products[0]?.product_id ?? 0
  );
  const [assistQty, setAssistQty] = useState<number>(1);
  const [assistSpId, setAssistSpId] = useState<number>(servicePoints[0]?.id ?? 0);
  const [assistName, setAssistName] = useState("");
  const [assistNote, setAssistNote] = useState("");

  async function postStaffAction(payload: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(data.message || "Action completed.", "success");
        router.refresh();
      } else {
        showToast(data.message || "Action failed.", "error");
      }
      return data;
    } catch {
      showToast("Network error while contacting server.", "error");
      return { ok: false };
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="sa-topbar" role="banner">
        <div className="sa-topbar__inner">
          <div className="sa-topbar__left">
            <button
              type="button"
              className="sa-topbar-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          </div>

          <span
            className="sa-badge sa-badge--info"
            style={{ fontSize: "0.85rem", padding: "0.35rem 0.75rem" }}
          >
            {authUser.role}: {authUser.full_name}
          </span>
        </div>
      </header>

      <div className="sa-portal-shell">
        <PortalSidebar
          user={authUser}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          items={[
            { href: "/staff?tab=bell", label: "Alerts", active: activeTab === "bell", count: liveKpis.openCount + liveKpis.helpCount },
            { href: "/staff?tab=dashboard", label: "Dashboard", active: activeTab === "dashboard", count: liveKpis.openCount + liveKpis.helpCount },
            { href: "/staff?tab=map", label: "Store map", active: activeTab === "map" },
            { href: "/staff?tab=queue", label: "My requests", active: activeTab === "queue", count: liveKpis.openCount },
            { href: "/staff?tab=batches", label: "My batches", active: activeTab === "batches", count: suggestedBatches.length },
            { href: "/staff?tab=assist", label: "Create request", active: activeTab === "assist" },
            { href: "/staff?tab=availability", label: "My availability", active: activeTab === "availability" },
            { href: "/staff?tab=help", label: "Help calls", active: activeTab === "help", count: liveKpis.helpCount },
          ]}
        />

      <main className={`sa-portal-main ${styles.main}`} role="main">
        {feedError && <p className="sa-alert sa-alert--error" role="alert">{feedError}</p>}
        {activeTab === "bell" && (() => {
          const totalAlerts = liveKpis.openCount + liveKpis.helpCount;
          const targetHref = liveKpis.openCount > 0 ? "/staff?tab=queue" : liveKpis.helpCount > 0 ? "/staff?tab=help" : "/staff?tab=dashboard";
          return (
            <section className="sa-bell-only-stage" aria-label="Staff alerts">
              <Link href={targetHref} className="sa-bell-only-link">
                <div className={`sa-bell-stage${totalAlerts > 0 || testRinging ? " is-ringing" : ""}`}>
                  <span className="sa-bell-wave sa-bell-wave--left" aria-hidden="true" />
                  <span className="sa-bell-wave sa-bell-wave--right" aria-hidden="true" />
                  <div className="sa-bell-icon-wrap">
                    <svg className="sa-bell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {totalAlerts > 0 && <span className="sa-bell-count-badge">{totalAlerts}</span>}
                  </div>
                </div>
                <h1 className="sa-bell-only-title">
                  {totalAlerts > 0 ? `${totalAlerts} pending ${totalAlerts === 1 ? "alert" : "alerts"}` : "All caught up"}
                </h1>
                <p className="sa-bell-only-sub">
                  {liveKpis.openCount > 0
                    ? `${liveKpis.openCount} assigned request${liveKpis.openCount === 1 ? "" : "s"} waiting for pickup.`
                    : liveKpis.helpCount > 0
                      ? `${liveKpis.helpCount} customer help call${liveKpis.helpCount === 1 ? "" : "s"} waiting.`
                      : "Tap the bell to view your work dashboard."}
                </p>
              </Link>
              <div style={{ marginTop: "1rem" }}>
                <button
                  type="button"
                  className="sa-btn sa-btn--outline sa-btn--sm"
                  onClick={() => {
                    setTestRinging(true);
                    window.setTimeout(() => setTestRinging(false), 2200);
                    triggerWebAlertFeedback(
                      "SmartAssist Staff Alert (Test)",
                      "Notification sound and vibration are working.",
                      { requestPermission: true }
                    );
                    showToast("Test notification triggered (sound & vibration).");
                  }}
                >
                  Try notification
                </button>
              </div>
            </section>
          );
        })()}
        {activeTab === "map" && (
          <>
            <header className={styles.heading}>
              <h1>Store map</h1>
              <p>Your current location arrow and assigned item markers.</p>
            </header>
            <StaffStoreMap
              layout={liveLayout}
              floors={floors}
              presence={presence}
              openQueue={liveQueue}
            />
          </>
        )}
        {activeTab === "dashboard" && (
          <>
            <header className={styles.heading}><h1>My work today</h1><p>Your assignments, pickup locations, and next steps.</p></header>
            <section className={styles.shiftCard}>
              <div><span className={styles.shiftLabel}>Your availability</span><strong>{presence.availability === "Busy" ? "Busy" : presence.availability === "Offline" ? "Offline" : "Available for assignments"}</strong>
                <p>{presence.current_floor !== null ? `Floor ${presence.current_floor}${presence.current_section ? ` · ${presence.current_section}` : ""}` : "Location tracked automatically"}</p>
              </div>
              <Link href="/staff?tab=availability" className="sa-btn sa-btn--outline sa-btn--sm">Update availability</Link>
            </section>
            <section className={styles.summary} aria-label="My workload">
              <div><strong>{liveKpis.openCount}</strong><span>Assigned to you</span></div>
              <div><strong>{liveKpis.highCount}</strong><span>High priority</span></div>
              <Link href="/staff?tab=batches"><strong>{suggestedBatches.length}</strong><span>Suggested batches</span></Link>
              <Link href="/staff?tab=help"><strong>{liveHelpCalls.length}</strong><span>Store help calls</span></Link>
            </section>
            <div className={styles.listHeading}><h2>Next pickups</h2><Link href="/staff?tab=queue">View my requests</Link></div>
            {liveQueue.length === 0 ? <div className={styles.empty}><h3>No assignments right now</h3><p>New requests go to admin first. Once assigned, they will appear here automatically.</p></div> : (
              <div className="sa-queue-list">{liveQueue.slice(0, 3).map((request) => <Link key={request.request_id} href="/staff?tab=queue" className={styles.pickupPreview}>
                <header><strong>{request.request_code}</strong><span>{request.status}</span></header>
                <p>{request.customer_name || "Customer"} · {request.total_items} items</p>
                <span>{[...new Set(request.items.map((item) => `${item.floor_label} · ${item.section}`))].join(" / ")}</span>
              </Link>)}</div>
            )}
          </>
        )}
        {activeTab === "availability" && (
          <>
            <header className={styles.heading}><h1>My availability</h1><p>Tell admin where you are and whether you can take requests.</p></header>
            <section className={styles.formCard}>
              <form className={styles.assistForm} onSubmit={async (event) => {
                event.preventDefault();
                await postStaffAction({ action: "update_presence", floor: Number(myFloor), section: mySection, area_id: myArea || undefined, availability: myAvailability });
              }}>
                {areas.length > 0 ? <div><label htmlFor="presence-area">Current mapped area</label><select id="presence-area" required value={myArea} onChange={(event) => setMyArea(event.target.value)}><option value="">Select where you are</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.name} · Floor {area.floor}</option>)}</select></div> : <>
                <div><label htmlFor="presence-floor">Current floor</label><select id="presence-floor" value={myFloor} required onChange={(event) => { setMyFloor(event.target.value); setMySection(""); }}>
                  {floors.map((floor) => <option key={floor.number} value={floor.number}>{floor.label}</option>)}
                </select></div>
                <div><label htmlFor="presence-section">Current section</label><select id="presence-section" value={mySection} onChange={(event) => setMySection(event.target.value)}>
                  <option value="">Floor only</option>{floors.find((floor) => floor.number === Number(myFloor))?.sections.map((section) => <option key={section}>{section}</option>)}
                </select></div>
                <p className={styles.fieldHint}>Admin must configure the store map before walking-route recommendations are available.</p></>}
                <div><label htmlFor="presence-availability">Availability</label><select id="presence-availability" value={myAvailability} onChange={(event) => setMyAvailability(event.target.value as DispatchStaff["availability"])}>
                  <option>Available</option><option>Busy</option><option>Offline</option>
                </select></div>
                <p className={styles.fieldHint}>Location and availability are synced automatically with Supabase.</p>
                <button type="submit" className="sa-btn sa-btn--green" disabled={busy}>{busy ? "Saving…" : "Save availability"}</button>
              </form>
            </section>
          </>
        )}

        {activeTab === "queue" && (
          <>
            <header className={styles.heading}>
              <h1>My requests</h1>
              <p>Requests assigned to you by admin. Open the item list for pickup locations.</p>
            </header>

            <section className={styles.summary} aria-label="Queue overview">
              <div><strong>{liveKpis.openCount}</strong><span>Open requests</span></div>
              <div><strong>{liveKpis.highCount}</strong><span>High priority</span></div>
              <Link href="/staff?tab=batches"><strong>{suggestedBatches.length}</strong><span>Suggested batches</span></Link>
              <Link href="/staff?tab=help"><strong>{liveKpis.helpCount}</strong><span>Help calls</span></Link>
            </section>

            <form method="get" action="/staff" className={styles.filters}>
              <input type="hidden" name="tab" value="queue" />
              <div className="sa-filter-group">
                <label htmlFor="pf">Priority</label>
                <select
                  id="pf"
                  name="priority"
                  className="sa-select"
                  key={priorityFilter}
                  defaultValue={priorityFilter}
                  onChange={(e) => {
                    const params = new URLSearchParams({
                      tab: "queue",
                      priority: e.target.value,
                      status: statusFilter,
                    });
                    router.push(`/staff?${params.toString()}`);
                  }}
                >
                  <option value="all">All Priorities</option>
                  <option value="High">High</option>
                  <option value="Normal">Normal</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className="sa-filter-group">
                <label htmlFor="sf">Status</label>
                <select
                  id="sf"
                  name="status"
                  className="sa-select"
                  key={statusFilter}
                  defaultValue={statusFilter}
                  onChange={(e) => {
                    const params = new URLSearchParams({
                      tab: "queue",
                      priority: priorityFilter,
                      status: e.target.value,
                    });
                    router.push(`/staff?${params.toString()}`);
                  }}
                >
                  <option value="open">All Open</option>
                  <option value="Pending">Pending</option>
                  <option value="Assigned">Assigned</option>
                  <option value="In Retrieval">In Retrieval</option>
                  <option value="En Route to Customer">En Route to Customer</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <Link href="/staff?tab=queue" className={styles.reset}>
                Reset filters
              </Link>
            </form>

            <div className={styles.listHeading}>
              <h2>Requests <span>{queueRows.length}</span></h2>
              <span>Priority, then oldest first</span>
            </div>
            {queueRows.length === 0 ? (
              <div className="sa-empty-state">
                <h2 className="sa-empty-state__title">No matching requests</h2>
                <p className="sa-empty-state__desc">
                  Try resetting your filters. New requests appear after admin assigns them to you.
                </p>
              </div>
            ) : (
              <div className="sa-queue-list">
                {queueRows.map((req) => {
                  const prio = req.priority_class;
                  const itemCount = req.items.reduce((total, item) => total + item.quantity, 0);
                  const selectedStatus =
                    statusSelections[req.request_id] ?? req.status;
                  const selectedPrio =
                    prioSelections[req.request_id] ??
                    (["High", "Normal", "Low"].includes(prio) ? prio : "Normal");

                  return (
                    <article
                      key={req.request_id}
                      className={styles.request}
                    >
                      <header className={styles.requestHeader}>
                        <h3>{req.request_code}</h3>
                        <span className={`sa-stage-pill sa-stage-pill--active ${styles.status}`}>{req.status}</span>
                      </header>
                      <div className={styles.badges}>
                        <span className={`${styles.priority} ${prio === "High" ? styles.high : ""}`}>{prio} priority</span>
                        {req.batch_id && <span className="sa-badge sa-badge--info">Batch #{req.batch_id}</span>}
                      </div>
                      <dl className={styles.metadata}>
                        <div><dt>Customer</dt><dd>{req.customer_name || "Not provided"}</dd></div>
                        <div><dt>Handover</dt><dd>{req.service_point_name}</dd></div>
                        <div><dt>Total</dt><dd>{formatPeso(req.total_amount)}</dd></div>
                        <div><dt>Submitted</dt><dd>{formatDatetime(req.created_at)}</dd></div>
                      </dl>
                      {req.customer_note && <p className={styles.note}><strong>Customer note</strong>{req.customer_note}</p>}
                      <details className={styles.items}>
                        <summary>Items &amp; shelf locations <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span></summary>
                        <ul>
                          {req.items.map((it) => (
                            <li key={it.product_id}>
                              <strong>
                                {it.quantity} &times; {it.product_name_snapshot}
                              </strong>{" "}
                              &mdash;{" "}
                              {[it.floor_label, it.section, it.aisle, it.shelf_height]
                                .filter(Boolean)
                                .join(" · ")}
                            </li>
                          ))}
                        </ul>
                      </details>

                      <div className={styles.actions}>
                        <form
                          className={styles.statusForm}
                          onSubmit={(e) => {
                            e.preventDefault();
                            void postStaffAction({
                              action: "update_status",
                              request_id: req.request_id,
                              new_status: selectedStatus,
                              cancellation_reason:
                                cancelReasons[req.request_id] ?? "",
                            });
                          }}
                        >
                          <select
                            name="new_status"
                            className="sa-select"
                            aria-label={`Update status for ${req.request_code}`}
                            value={selectedStatus}
                            onChange={(e) =>
                              setStatusSelections((prev) => ({
                                ...prev,
                                [req.request_id]: e.target.value,
                              }))
                            }
                          >
                            {[req.status, ...(({ Assigned: ["In Retrieval", "Cancelled"], "In Retrieval": ["En Route to Customer", "Cancelled"], "En Route to Customer": ["Delivered", "Cancelled"] } as Record<string, string[]>)[req.status] ?? [])].map((stLabel) => (
                              <option key={stLabel} value={stLabel}>
                                {stLabel}
                              </option>
                            ))}
                          </select>
                          {selectedStatus === "Cancelled" && (
                            <input
                              type="text"
                              name="cancellation_reason"
                              className="sa-input"
                              aria-label={`Cancellation reason for ${req.request_code}`}
                              placeholder="Reason for cancellation"
                              value={cancelReasons[req.request_id] ?? ""}
                              onChange={(e) =>
                                setCancelReasons((prev) => ({
                                  ...prev,
                                  [req.request_id]: e.target.value,
                                }))
                              }
                            />
                          )}
                          <button
                            type="submit"
                            className="sa-btn sa-btn--green sa-btn--sm"
                            disabled={busy || selectedStatus === req.status}
                          >
                            Update Status
                          </button>
                        </form>

                        <details className={styles.priorityDetails}>
                          <summary>Priority details &amp; override</summary>
                          <p>Random Forest confidence: {Math.round(req.confidence_score * 100)}%. Recommendations use operational factors only. You can override the priority at any time.</p>
                          {req.contributing_factors && <p>{req.contributing_factors}</p>}
                          <form
                            className={styles.overrideForm}
                            onSubmit={(e) => {
                              e.preventDefault();
                              void postStaffAction({
                                action: "override_priority",
                                request_id: req.request_id,
                                priority_class: selectedPrio,
                              });
                            }}
                          >
                            <select
                              name="priority_class"
                              className="sa-select"
                              aria-label={`Override priority for ${req.request_code}`}
                              value={selectedPrio}
                              onChange={(e) =>
                                setPrioSelections((prev) => ({
                                  ...prev,
                                  [req.request_id]: e.target.value,
                                }))
                              }
                            >
                              {["High", "Normal", "Low"].map((pOpt) => (
                                <option key={pOpt} value={pOpt}>
                                  Override: {pOpt}
                                </option>
                              ))}
                            </select>
                            <button
                              type="submit"
                              className="sa-btn sa-btn--outline sa-btn--sm"
                              disabled={busy}
                            >
                              Set Priority
                            </button>
                          </form>
                        </details>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === "batches" && (
          <>
            <header className={styles.heading}>
              <h1>Retrieval batches</h1>
              <p>Group your assigned requests for a single pickup trip.</p>
            </header>

            <section className={styles.section} aria-labelledby="suggested-heading">
              <div className={styles.listHeading}>
                <h2 id="suggested-heading">Suggested <span>{suggestedBatches.length}</span></h2>
                <span>Up to 4 requests per trip</span>
              </div>
              {suggestedBatches.length === 0 ? (
                <div className={styles.empty}>
                  <h3>No batches to suggest</h3>
                  <p>Requests on the same floor with the same handover point will appear here when they can be grouped.</p>
                  <Link href="/staff?tab=queue">View requests</Link>
                </div>
              ) : (
                <div className="sa-queue-list">
                  {suggestedBatches.map((sb) => (
                    <article key={sb.key + sb.request_codes.join(",")} className={styles.request}>
                      <header className={styles.requestHeader}>
                        <h3>Floor {sb.floor_number} pickup</h3>
                        <span className={styles.priority}>{sb.total_items} {sb.total_items === 1 ? "item" : "items"}</span>
                      </header>
                      <dl className={styles.metadata}>
                        <div><dt>Handover</dt><dd>{sb.handover_location}</dd></div>
                        <div><dt>Sections</dt><dd>{sb.section_summary}</dd></div>
                      </dl>
                      <div className={styles.codes}>
                        <span>Requests</span>
                        <div>{sb.request_codes.map((code) => <span key={code}>{code}</span>)}</div>
                      </div>
                      <button type="button" className={`sa-btn sa-btn--green ${styles.cardButton}`} disabled={busy}
                        onClick={() => void postStaffAction({ action: "create_batch", request_ids: sb.request_ids })}>
                        {busy ? "Please wait…" : "Accept batch"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className={styles.section} aria-labelledby="recent-heading">
              <div className={styles.listHeading}><h2 id="recent-heading">Recent batches <span>{activeBatches.length}</span></h2></div>
              {activeBatches.length === 0 ? (
                <div className={styles.empty}><h3>No batches yet</h3><p>Accepted batches will appear here so you can track each trip.</p></div>
              ) : (
                <div className="sa-queue-list">
                  {activeBatches.map((b) => (
                    <article key={b.batch_id} className={styles.request}>
                      <header className={styles.requestHeader}>
                        <h3>Batch #{b.batch_id}</h3>
                        <span className={`sa-stage-pill ${b.batch_status === "Completed" ? "sa-stage-pill--active" : "sa-stage-pill--pending"} ${styles.status}`}>{b.batch_status}</span>
                      </header>
                      <dl className={styles.metadata}>
                        <div><dt>Pickup floor</dt><dd>Floor {b.floor_number}</dd></div>
                        <div><dt>Handover</dt><dd>{b.handover_location || "Not specified"}</dd></div>
                        <div><dt>Requests</dt><dd>{b.total_requests}</dd></div>
                        <div><dt>Assigned to</dt><dd>{b.staff_name || "Unassigned"}</dd></div>
                      </dl>
                      {b.section_summary && <p className={styles.note}><strong>Sections</strong>{b.section_summary}</p>}
                      {b.batch_status !== "Completed" && (
                        <button type="button" className={`sa-btn sa-btn--green ${styles.cardButton}`} disabled={busy}
                          onClick={() => void postStaffAction({ action: "complete_batch", batch_id: b.batch_id })}>
                          {busy ? "Please wait…" : "Mark completed"}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "assist" && (
          <>
            <header className={styles.heading}>
              <h1>Create a request</h1>
              <p>Submit a customer request to admin for review and assignment.</p>
            </header>

            <section className={styles.formCard} aria-label="Staff-assisted request">
              <form className={styles.assistForm}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await postStaffAction({
                    action: "staff_assisted_submit",
                    product_id: assistProductId,
                    quantity: assistQty,
                    service_point_id: assistSpId,
                    customer_name: assistName,
                    customer_note: assistNote,
                  });
                  if (res?.ok) {
                    setAssistName("");
                    setAssistNote("");
                    setAssistQty(1);
                    router.push("/staff?tab=queue");
                  }
                }}
              >
                <div className="sa-field">
                  <label className="sa-label" htmlFor="assist_prod">
                    Product
                  </label>
                  <select
                    id="assist_prod"
                    name="product_id"
                    className="sa-select"
                    value={assistProductId}
                    onChange={(e) => setAssistProductId(Number(e.target.value))}
                    required
                  >
                    {products.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.product_name}
                      </option>
                    ))}
                  </select>
                  <p className={styles.fieldHint}>
                    {products.find((p) => p.product_id === assistProductId)?.floor_label} · {products.find((p) => p.product_id === assistProductId)?.stock_quantity ?? 0} in stock
                  </p>
                </div>

                <div className="sa-field">
                  <label className="sa-label" htmlFor="assist_qty">
                    Quantity
                  </label>
                  <input
                    id="assist_qty"
                    type="number"
                    name="quantity"
                    min={1}
                    max={20}
                    className="sa-input"
                    value={assistQty}
                    onChange={(e) => setAssistQty(Math.max(1, Number(e.target.value)))}
                    required
                  />
                </div>

                <div className="sa-field">
                  <label className="sa-label" htmlFor="assist_sp">
                    Handover point
                  </label>
                  <select
                    id="assist_sp"
                    name="service_point_id"
                    className="sa-select"
                    value={assistSpId}
                    onChange={(e) => setAssistSpId(Number(e.target.value))}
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
                  <label className="sa-label" htmlFor="assist_name">
                    Customer name <span className={styles.optional}>Optional</span>
                  </label>
                  <input
                    id="assist_name"
                    type="text"
                    name="customer_name"
                    className="sa-input"
                    placeholder="e.g., Lola Carmen"
                    value={assistName}
                    onChange={(e) => setAssistName(e.target.value)}
                  />
                </div>

                <div className="sa-field">
                  <label className="sa-label" htmlFor="assist_note">
                    Assistance note <span className={styles.optional}>Optional</span>
                  </label>
                  <textarea
                    id="assist_note"
                    rows={3}
                    name="customer_note"
                    className="sa-input"
                    placeholder="Where to find the customer or how to help"
                    value={assistNote}
                    onChange={(e) => setAssistNote(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  className="sa-btn sa-btn--yellow"
                  disabled={busy || products.length === 0 || servicePoints.length === 0}
                >
                  {busy ? "Submitting…" : "Create request"}
                </button>
              </form>
            </section>
          </>
        )}

        {activeTab === "help" && (
          <>
            <header className={styles.heading}>
              <h1>Customer help calls</h1>
              <p>Find customers who need a helping hand in store.</p>
            </header>
            <div className={styles.listHeading}>
              <h2>Help calls <span>{helpCalls.length}</span></h2>
              <span>{kpiCounts.helpCount} open</span>
            </div>
            <div className="sa-queue-list">
              {helpCalls.length === 0 ? (
                <div className={styles.empty}><h3>No help calls yet</h3><p>When a customer asks for help at a kiosk, their call will appear here.</p></div>
              ) : (
                helpCalls.map((hc) => (
                  <article key={hc.help_id} className={styles.request}>
                    <header className={styles.requestHeader}>
                      <span className={styles.helpCode}>{hc.help_code}</span>
                      <span className={`sa-stage-pill ${hc.status === "open" ? "sa-stage-pill--pending" : "sa-stage-pill--active"} ${styles.status}`}>
                        {hc.status.charAt(0).toUpperCase() + hc.status.slice(1)}
                      </span>
                    </header>
                    <h2 className={styles.helpTopic}>{hc.topic}</h2>
                    <dl className={styles.metadata}>
                      <div><dt>Location</dt><dd>{hc.service_point_name}</dd></div>
                      <div><dt>Received</dt><dd>{formatDatetime(hc.created_at)}</dd></div>
                    </dl>
                    {hc.customer_note && <p className={styles.note}><strong>Customer note</strong>{hc.customer_note}</p>}
                  </article>
                ))
              )}
            </div>
          </>
        )}
      </main>
      </div>
    </>
  );
}
