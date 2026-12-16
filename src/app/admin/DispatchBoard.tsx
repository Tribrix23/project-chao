"use client";

import { useCallback, useEffect, useState } from "react";
import type { DispatchFeed } from "@/lib/dispatch";
import { formatDatetime } from "@/lib/helpers";
import { useAccessibility } from "@/components/AccessibilityProvider";
import { StoreMap } from "./StoreMap";
import styles from "./dispatch.module.css";

export function DispatchBoard({ initialFeed, onUpdate }: { initialFeed: DispatchFeed; onUpdate: (data: DispatchFeed) => void }) {
  const [feed, setFeed] = useState(initialFeed), [view, setView] = useState("waiting"), [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState(initialFeed.requests[0]?.request_id ?? 0);
  const [mapEditing, setMapEditing] = useState(false);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const { showToast } = useAccessibility();
  const receive = useCallback((data: DispatchFeed) => { setFeed(data); onUpdate(data); }, [onUpdate]);
  const refresh = useCallback(async () => {
    try { const response = await fetch("/api/dispatch", { cache: "no-store" }); if (!response.ok) throw new Error("Unable to refresh dispatch. Check your connection or sign in again."); receive(await response.json()); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Unable to refresh dispatch."); }
  }, [receive]);
  useEffect(() => { const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 10000); return () => window.clearInterval(timer); }, [refresh]);
  useEffect(() => {
    const es = new EventSource("/api/realtime");
    const onUpdate = () => { void refresh(); };
    es.addEventListener("update", onUpdate);
    return () => {
      es.removeEventListener("update", onUpdate);
      es.close();
    };
  }, [refresh]);
  const visible = feed.requests.filter((request) => (view === "all" || (view === "waiting" ? request.assigned_staff_id === null : request.assigned_staff_id !== null)) && `${request.request_code} ${request.customer_name ?? ""} ${request.items.map((item) => item.product_name_snapshot).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const selected = feed.requests.find((request) => request.request_id === targetId) ?? visible[0];
  const choice = selected ? choices[selected.request_id] ?? String(selected.candidates[0]?.user_id ?? "") : "";
  const candidate = selected?.candidates.find((staff) => String(staff.user_id) === choice);
  const canAssign = selected && ["Pending", "Assigned"].includes(selected.status) && selected.batch_id === null;
  const autoAssignable = feed.requests.filter(
    (request) => request.assigned_staff_id === null && request.status === "Pending" && request.batch_id === null && request.candidates.length > 0
  );
  async function autoAssignNearest() {
    if (busy || autoAssignable.length === 0) return;
    setBusy(true);
    setError("");
    let assignedCount = 0;
    try {
      for (const req of autoAssignable) {
        const nearest = req.candidates[0];
        if (!nearest) continue;
        const response = await fetch("/api/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            request_id: req.request_id,
            staff_id: nearest.user_id,
            expected_staff_id: req.assigned_staff_id,
            expected_status: req.status,
          }),
        });
        const result = await response.json();
        if (response.ok && result.ok) {
          receive(result);
          assignedCount++;
        }
      }
      if (assignedCount > 0) {
        showToast(`Auto-assigned ${assignedCount} request${assignedCount === 1 ? "" : "s"} to nearest staff.`, "success");
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not auto-assign requests.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (busy || autoAssignable.length === 0) return;
    void autoAssignNearest();
    // Automatically assign waiting requests as soon as a nearest reachable staff member is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAssignable.length, busy]);

  return <>
    <header className={styles.heading}><div><h1>Dispatch center</h1><p>Review incoming requests. Nearest available team members are assigned automatically.</p></div><div className={styles.summary}><span><strong>{feed.counts.waiting}</strong> waiting</span><span><strong>{feed.counts.assigned}</strong> assigned</span><span><strong>{feed.counts.available}</strong> mapped &amp; available</span><button type="button" onClick={() => { setError(""); void refresh(); }}>Refresh</button></div></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={`${styles.workbench} ${mapEditing ? styles.mapEditing : ""}`}>
      <aside className={styles.inbox} aria-label="Dispatch inbox">
        <header><h2>Requests</h2><span>{feed.requests.length} open</span></header>
        <div className={styles.tabs} role="group" aria-label="Assignment view">{[["waiting", "Waiting"], ["assigned", "Assigned"], ["all", "All"]].map(([value, label]) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}</div>
        <label className={styles.search}>Search requests<input type="search" placeholder="Code, customer, item" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className={styles.requestList}>{visible.length === 0 && <p className={styles.empty}>No requests in this view.</p>}{visible.map((request) => <button key={request.request_id} type="button" aria-pressed={selected?.request_id === request.request_id} onClick={() => setTargetId(request.request_id)}><div><strong>{request.request_code}</strong><span className={request.priority_class === "High" ? styles.high : ""}>{request.priority_class}</span></div><p>{request.customer_name || "Customer"}</p><small>{request.total_items} {request.total_items === 1 ? "item" : "items"} · {request.assigned_staff_name || "Unassigned"}</small></button>)}</div>
        {selected && <section className={styles.details} aria-label={`Request ${selected.request_code}`}><h3>{selected.request_code}</h3><p>{selected.status} · {formatDatetime(selected.created_at)}</p><h4>Pickups</h4>{selected.stops.map((stop) => <div className={styles.item} key={stop.product_id}><strong>{stop.quantity} × {stop.name}</strong><span>{[stop.floor_label, stop.section, stop.aisle, stop.shelf].filter(Boolean).join(" · ")}</span></div>)}<h4>Handover</h4><p>{selected.service_point_name}</p>{selected.customer_note && <p>{selected.customer_note}</p>}{selected.assigned_staff_name && <p>Assigned to <strong>{selected.assigned_staff_name}</strong></p>}
          {canAssign ? <form className={styles.assignment} onSubmit={async (event) => {
            event.preventDefault(); if (!candidate || busy) return; setBusy(true); setError("");
            try { const response = await fetch("/api/dispatch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request_id: selected.request_id, staff_id: candidate.user_id, expected_staff_id: selected.assigned_staff_id, expected_status: selected.status }) }); const result = await response.json(); if (!response.ok || !result.ok) { await refresh(); throw new Error(result.message || "Assignment failed."); } receive(result); showToast(result.message, "success"); }
            catch (problem) { setError(problem instanceof Error ? problem.message : "Could not confirm assignment. Refresh before retrying."); } finally { setBusy(false); }
          }}>{selected.candidates.length ? <><label htmlFor="dispatch-assignee">Available staff with a walking route</label><select id="dispatch-assignee" value={candidate ? choice : ""} onChange={(event) => setChoices((previous) => ({ ...previous, [selected.request_id]: event.target.value }))} required>{!candidate && <option value="">Select staff</option>}{selected.candidates.map((staff, index) => <option key={staff.user_id} value={staff.user_id}>{staff.full_name} · {staff.route.first_distance_m.toFixed(1)} m{index === 0 ? " · closest" : ""}</option>)}</select>{candidate && <p>{candidate.reason} · {candidate.active_requests} active requests.</p>}<button type="submit" disabled={busy || !candidate || candidate.user_id === selected.assigned_staff_id}>{busy ? "Assigning…" : candidate?.user_id === selected.assigned_staff_id ? "Currently assigned" : selected.assigned_staff_id === null ? "Assign request" : "Reassign request"}</button></> : <p className={styles.notice}>No mapped, available staff can reach every pickup. Configure the floor plan and place staff in their current areas.</p>}</form> : <p className={styles.notice}>Assignment is locked while this trip is underway.</p>}
        </section>}
      </aside>
      <StoreMap feed={feed} target={selected ? `request:${selected.request_id}` : ""} onUpdate={receive} onEditingChange={setMapEditing} />
    </div>
  </>;
}
