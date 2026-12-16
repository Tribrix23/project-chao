"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./admin.module.css";
import { DispatchBoard } from "./DispatchBoard";
import type { DispatchFeed } from "@/lib/dispatch";
import { PortalSidebar } from "@/components/PortalSidebar";
import { useRouter } from "next/navigation";
import { formatDatetime } from "@/lib/helpers";
import type { CategoryRecord } from "@/lib/repositories";
import type { AuthUser } from "@/lib/session";
import { useAccessibility } from "@/components/AccessibilityProvider";

export interface AdminAnalyticsData {
  kpis: {
    totalRequests: number;
    deliveredCount: number;
    avgWaitMin: number;
    highPrioCount: number;
    batchesCount: number;
  };
  prioMatrix: Record<string, Record<string, number>>;
  floorHeatmap: Array<{
    floor_number: number;
    High: number;
    Normal: number;
    Low: number;
    total: number;
  }>;
  dailyRows: Array<{ day: string; total: number }>;
  peakHours: Array<{ hr: string; total: number }>;
  trendingProducts: Array<{
    product_name: string;
    total_qty: number;
    req_count: number;
  }>;
  staffWorkload: Array<{
    full_name: string;
    assigned_count: number;
    delivered_count: number;
  }>;
}

export interface AdminModelEval {
  sample_count: number;
  rf_accuracy: number;
  baseline_class: string;
  baseline_accuracy: number;
  accuracy_gain: number;
  macro_f1: number;
  high_as_low_errors: number;
  confusion_matrix: Record<string, Record<string, number>>;
  feature_importance: Record<string, number>;
}

export interface AdminCatalogProduct {
  product_id: number;
  product_name: string;
  brand: string | null;
  category: string;
  stock_quantity: number;
  availability_status: string;
  floor_number: number;
  section: string;
  aisle: string;
  shelf_height: string;
  image_path: string | null;
}

export interface AdminStaffAccount {
  user_id: number;
  username: string;
  full_name: string;
  email: string | null;
  contact_number: string | null;
  is_active: number;
}

export interface AdminAuditRow {
  log_id: number;
  created_at: string;
  full_name: string | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  details: string | null;
}

export function AdminClient({
  authUser,
  dispatch,
  activeTab,
  dateFrom,
  dateTo,
  prodQ,
  analytics,
  evalData,
  catalogProducts,
  categories,
  staffAccounts,
  auditRows,
}: {
  authUser: AuthUser;
  dispatch: DispatchFeed;
  activeTab: string;
  dateFrom: string;
  dateTo: string;
  prodQ: string;
  analytics: AdminAnalyticsData | null;
  evalData: AdminModelEval | null;
  catalogProducts: AdminCatalogProduct[];
  categories: CategoryRecord[];
  staffAccounts: AdminStaffAccount[];
  auditRows: AdminAuditRow[];
}) {
  const router = useRouter();
  const { showToast } = useAccessibility();
  const [busy, setBusy] = useState(false);
  const [dispatchInfo, setDispatchInfo] = useState(dispatch);
  useEffect(() => setDispatchInfo(dispatch), [dispatch]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeTab]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // Date filter state
  const [fromInput, setFromInput] = useState(dateFrom);
  const [toInput, setToInput] = useState(dateTo);

  // Catalog search & add product state
  const [pqInput, setPqInput] = useState(prodQ);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newProdName, setNewProdName] = useState("");
  const [newProdBrand, setNewProdBrand] = useState("");
  const [newProdCat, setNewProdCat] = useState(categories[0]?.slug ?? "pantry");
  const [newProdPrice, setNewProdPrice] = useState("100");
  const [newProdStock, setNewProdStock] = useState("20");
  const [newProdFloor, setNewProdFloor] = useState("1");
  const [newProdSection, setNewProdSection] = useState("");
  const [newProdAisle, setNewProdAisle] = useState("");
  const [newProdShelf, setNewProdShelf] = useState("Middle Shelf");
  const [newProdImage, setNewProdImage] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  // Inline product edit state
  const [prodEdits, setProdEdits] = useState<
    Record<
      number,
      {
        stock_quantity: number;
        add_stock: number;
        floor_number: number;
        section: string;
        aisle: string;
        shelf_height: string;
        image_path: string;
      }
    >
  >({});

  // Add staff state
  const [staffUsername, setStaffUsername] = useState("");
  const [staffFullName, setStaffFullName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffContact, setStaffContact] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffIdempotencyKey, setStaffIdempotencyKey] = useState(() => crypto.randomUUID());
  const [editingStaff, setEditingStaff] = useState<{
    user_id: number;
    username: string;
    full_name: string;
    email: string;
    contact_number: string;
    password: string;
  } | null>(null);

  useEffect(() => {
    if (!addProductOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddProductOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addProductOpen]);

  useEffect(() => {
    const es = new EventSource("/api/realtime");
    const onUpdate = () => {
      router.refresh();
    };
    es.addEventListener("update", onUpdate);
    return () => {
      es.removeEventListener("update", onUpdate);
      es.close();
    };
  }, [router]);

  async function uploadProductImage(file: File): Promise<string | null> {
    setUploadingImage(true);
    setUploadError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const msg = data.message || "Could not upload image.";
        setUploadError(msg);
        showToast(msg, "error");
        return null;
      }
      showToast("Image uploaded.", "success");
      return data.url as string;
    } catch {
      const msg = "Image upload failed.";
      setUploadError(msg);
      showToast(msg, "error");
      return null;
    } finally {
      setUploadingImage(false);
    }
  }

  async function postAdminAction(payload: Record<string, unknown>) {
    if (busy) return { ok: false };
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(data.message || "Saved.", "success");
        router.refresh();
      } else {
        showToast(data.message || "Action failed.", "error");
      }
      return data;
    } catch {
      showToast("Network error while saving changes.", "error");
      return { ok: false };
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="sa-topbar">
        <div className={`sa-topbar__inner ${styles.topbar}`}>
          <div className={styles.brand}>
            <button type="button" className="sa-topbar-menu-btn" aria-label="Open admin navigation" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
              <span aria-hidden="true">☰</span>
            </button>
            <Link href="/admin">SmartAssist <span>Admin</span></Link>
          </div>
          <span className={styles.user}>{authUser.full_name}</span>
        </div>
      </header>
      <div className={`sa-portal-shell ${styles.shell} ${activeTab === "dispatch" ? styles.dispatchShell : ""}`}>
      <PortalSidebar
        user={authUser}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        items={[
          { href: "/admin?tab=dispatch", label: "Dispatch", active: activeTab === "dispatch", count: dispatchInfo.counts.waiting },
          { href: "/admin?tab=analytics", label: "Dashboard", active: activeTab === "analytics" },
          { href: "/admin?tab=catalog", label: "Products & locations", active: activeTab === "catalog" },
          { href: "/admin?tab=staff", label: "Staff accounts", active: activeTab === "staff" },
          { href: "/admin?tab=audit", label: "Audit history", active: activeTab === "audit" },
        ]}
      />

      <main className={`sa-portal-main ${styles.main}`} role="main">
        {activeTab === "dispatch" && <DispatchBoard initialFeed={dispatch} onUpdate={setDispatchInfo} />}
        {activeTab === "analytics" && analytics && (
          <>
            <header className={styles.heading}>
              <p>Store overview</p>
              <h1>Admin dashboard</h1>
              <span>Track customer assistance and keep store operations moving.</span>
            </header>
            <Link href="/admin?tab=dispatch" className={styles.dispatchCallout}><span><strong>{dispatchInfo.counts.waiting} requests awaiting assignment</strong><small>Review pickup locations and choose available staff.</small></span><span aria-hidden="true">↗</span></Link>
            <form className={styles.filters} onSubmit={(e) => {
              e.preventDefault();
              if (fromInput > toInput) { showToast("Start date must be before the end date.", "error"); return; }
              router.push(`/admin?tab=analytics&from=${encodeURIComponent(fromInput)}&to=${encodeURIComponent(toInput)}`);
            }}>
              <div><label htmlFor="from">From</label><input id="from" type="date" value={fromInput} max={toInput} required onChange={(e) => setFromInput(e.target.value)} /></div>
              <div><label htmlFor="to">To</label><input id="to" type="date" value={toInput} min={fromInput} required onChange={(e) => setToInput(e.target.value)} /></div>
              <button type="submit" className="sa-btn sa-btn--green sa-btn--sm">Apply dates</button>
              <Link href="/admin?tab=analytics" className={styles.textLink}>Reset</Link>
            </form>
            <section className={styles.metrics} aria-label="Request summary">
              {[
                ["Total requests", analytics.kpis.totalRequests, "In selected period"],
                ["Delivered", analytics.kpis.deliveredCount, "Completed handovers"],
                ["High priority", analytics.kpis.highPrioCount, "Requests needing attention"],
                ["Batches created", analytics.kpis.batchesCount, "Grouped retrieval trips"],
              ].map(([label, value, hint]) => <div key={label} className={styles.metric}><span>{label}</span><strong>{value}</strong><small>{hint}</small></div>)}
            </section>
            <div className={styles.dashboardGrid}>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Request activity</h2><span>Latest 7 days with requests</span></header>
                {analytics.dailyRows.length === 0 ? <p className={styles.empty}>No requests in this date range. Select a different period to see activity.</p> : (
                  <div className={styles.activity}>
                    {[...analytics.dailyRows].reverse().map((day) => (
                      <div key={day.day} className={styles.barRow}>
                        <span>{new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day.day}T00:00:00Z`))}</span>
                        <div className={styles.barTrack}><div className={styles.barFill} style={{ width: `${day.total / Math.max(1, ...analytics.dailyRows.map((row) => row.total)) * 100}%` }} /></div>
                        <strong>{day.total}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <div className={styles.wait}><span>Average wait <strong>{analytics.kpis.avgWaitMin.toLocaleString()} min</strong></span><small>From submission to delivery, or now for undelivered requests.</small></div>
              </section>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Manage your store</h2><span>Administration shortcuts</span></header>
                <div className={styles.shortcuts}>
                  <Link href="/admin?tab=catalog"><span><strong>Products &amp; locations</strong><small>Update stock and shelf details</small></span><span aria-hidden="true">↗</span></Link>
                  <Link href="/admin?tab=staff"><span><strong>Staff accounts</strong><small>Manage your store team</small></span><span aria-hidden="true">↗</span></Link>
                  <Link href="/admin?tab=audit"><span><strong>Audit history</strong><small>Review account and system activity</small></span><span aria-hidden="true">↗</span></Link>
                  <a href={`/api/admin?from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`}><span><strong>Download report</strong><small>Export this period as CSV</small></span><span aria-hidden="true">↓</span></a>
                </div>
              </section>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Requests by priority</h2><span>Status across the selected period</span></header>
                <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Priority and status report">
                  <table><thead><tr><th scope="col">Priority</th><th scope="col">Pending</th><th scope="col">Active</th><th scope="col">Delivered</th><th scope="col">Cancelled</th></tr></thead>
                    <tbody>{["High", "Normal", "Low"].map((priority) => <tr key={priority}><th scope="row">{priority}</th>{["Pending", "Active", "Delivered", "Cancelled"].map((status) => <td key={status}>{analytics.prioMatrix[priority]?.[status] ?? 0}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              </section>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Staff workload</h2><span>Assignments in this period</span></header>
                {analytics.staffWorkload.length === 0 ? <p className={styles.empty}>No staff accounts available.</p> : <div className={styles.workload}>{analytics.staffWorkload.map((staff) => <div key={staff.full_name}><span>{staff.full_name}<small>{staff.delivered_count} delivered</small></span><strong>{staff.assigned_count}<small>assigned</small></strong></div>)}</div>}
              </section>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Floor activity</h2><span>Requests by pickup floor</span></header>
                {analytics.floorHeatmap.length === 0 ? <p className={styles.empty}>No floor activity in this date range.</p> : <div className={styles.workload}>{analytics.floorHeatmap.map((floor) => <div key={floor.floor_number}><span>Floor {floor.floor_number}<small>{floor.High} high priority</small></span><strong>{floor.total}<small>requests</small></strong></div>)}</div>}
              </section>
              <section className={styles.panel}>
                <header className={styles.panelHeading}><h2>Most requested products</h2><span>Ranked by quantity requested</span></header>
                {analytics.trendingProducts.length === 0 ? <p className={styles.empty}>Products will appear here as customers submit requests.</p> : <div className={styles.workload}>{analytics.trendingProducts.map((product) => <div key={product.product_name}><span>{product.product_name}<small>{product.req_count} requests</small></span><strong>{product.total_qty}<small>items</small></strong></div>)}</div>}
              </section>
            </div>
          </>
        )}

        {activeTab === "model" && evalData && (
          <>
            <p className="sa-eyebrow">MODEL EVALUATION (OBJECTIVE 5 &amp; 7)</p>
            <h1 className="sa-title">
              Random Forest Priority vs. Majority-Class Baseline
            </h1>
            <p className="sa-subtitle" style={{ marginBottom: "1.25rem" }}>
              Evaluated on {evalData.sample_count} held-out simulated store scenarios using operational features only (zero personal data).
            </p>

            <section className="sa-kpi-grid">
              <div className="sa-kpi-card">
                <div className="sa-kpi-card__label">RF Accuracy</div>
                <div className="sa-kpi-card__value">
                  {(evalData.rf_accuracy * 100).toFixed(1)}%
                </div>
              </div>
              <div className="sa-kpi-card">
                <div className="sa-kpi-card__label">
                  Majority Baseline ({evalData.baseline_class})
                </div>
                <div className="sa-kpi-card__value">
                  {(evalData.baseline_accuracy * 100).toFixed(1)}%
                </div>
              </div>
              <div className="sa-kpi-card">
                <div className="sa-kpi-card__label">Accuracy Gain</div>
                <div className="sa-kpi-card__value">
                  +{(evalData.accuracy_gain * 100).toFixed(1)}%
                </div>
              </div>
              <div className="sa-kpi-card">
                <div className="sa-kpi-card__label">Macro F1</div>
                <div className="sa-kpi-card__value">
                  {evalData.macro_f1.toFixed(3)}
                </div>
              </div>
              <div className="sa-kpi-card">
                <div className="sa-kpi-card__label">High-as-Low Errors</div>
                <div className="sa-kpi-card__value">
                  {evalData.high_as_low_errors}
                </div>
              </div>
            </section>

            <div className="sa-admin-grid">
              <section className="sa-card">
                <h2 style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
                  Confusion Matrix (Actual &times; Predicted)
                </h2>
                <table
                  className="sa-heatmap-table"
                  style={{ marginTop: "0.65rem" }}
                >
                  <thead>
                    <tr>
                      <th>Actual \ Pred</th>
                      <th>High</th>
                      <th>Normal</th>
                      <th>Low</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(["High", "Normal", "Low"] as const).map((act) => (
                      <tr key={act}>
                        <td>
                          <strong>{act}</strong>
                        </td>
                        <td>{evalData.confusion_matrix[act]?.High ?? 0}</td>
                        <td>{evalData.confusion_matrix[act]?.Normal ?? 0}</td>
                        <td>{evalData.confusion_matrix[act]?.Low ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="sa-card">
                <h2 style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
                  Operational Feature Importance
                </h2>
                {Object.entries(evalData.feature_importance).map(([feat, imp]) => (
                  <div key={feat} className="sa-bar-row">
                    <span>{feat}</span>
                    <div className="sa-bar-track">
                      <div
                        className="sa-bar-fill"
                        style={{ width: `${Math.round(imp * 100)}%` }}
                      />
                    </div>
                    <strong>{Math.round(imp * 100)}%</strong>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}

        {activeTab === "catalog" && (
          <>
            <header className={styles.heading}><h1>Products &amp; locations</h1><span>Keep pickup locations accurate so admin can match requests with nearby staff.</span></header>
            <div className={styles.catalogToolbar}>
              <form className={styles.filters} onSubmit={(event) => { event.preventDefault(); router.push(`/admin?tab=catalog&pq=${encodeURIComponent(pqInput)}`); }}>
                <div><label htmlFor="product-search">Find a product</label><input id="product-search" type="search" placeholder="Product or section" value={pqInput} onChange={(event) => setPqInput(event.target.value)} /></div>
                <button type="submit" className="sa-btn sa-btn--green sa-btn--sm">Search</button><Link href="/admin?tab=catalog" className={styles.textLink}>Reset</Link>
              </form>
              <button type="button" className="sa-btn sa-btn--green" onClick={() => { setUploadError(""); setAddProductOpen(true); }}>+ Add product</button>
            </div>
            {addProductOpen && (
              <div
                className={styles.modalBackdrop}
                role="presentation"
                onClick={(event) => {
                  if (event.target === event.currentTarget) setAddProductOpen(false);
                }}
              >
                <div className={styles.modalDialog} role="dialog" aria-modal="true" aria-labelledby="add-product-modal-title">
                  <div className={styles.modalHeader}>
                    <div>
                      <h2 id="add-product-modal-title">Add product</h2>
                      <p>Enter its stock and exact pickup location.</p>
                    </div>
                    <button type="button" className={styles.modalClose} aria-label="Close add product dialog" onClick={() => setAddProductOpen(false)}>×</button>
                  </div>
                  <form className={styles.staffForm}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await postAdminAction({
                        action: "add_product",
                        product_name: newProdName,
                        brand: newProdBrand,
                        category_slug: newProdCat,
                        price: Number(newProdPrice),
                        stock_quantity: Number(newProdStock),
                        floor_number: Number(newProdFloor),
                        section: newProdSection,
                        aisle: newProdAisle,
                        shelf_height: newProdShelf,
                        image_path: newProdImage || null,
                      });
                      if (res?.ok) {
                        setNewProdName("");
                        setNewProdBrand("");
                        setNewProdImage("");
                        setUploadError("");
                        setAddProductOpen(false);
                      }
                    }}
                  >
                    <div><label htmlFor="new-newProdName">Product name</label><input id="new-newProdName" type="text" value={newProdName} onChange={(event) => setNewProdName(event.target.value)} required /></div>
                    <div><label htmlFor="new-newProdBrand">Brand</label><input id="new-newProdBrand" type="text" value={newProdBrand} onChange={(event) => setNewProdBrand(event.target.value)} /></div>
                    <div><label htmlFor="new-newProdPrice">Price (₱)</label><input id="new-newProdPrice" type="number" value={newProdPrice} onChange={(event) => setNewProdPrice(event.target.value)} min="1" step="0.01" required /></div>
                    <div><label htmlFor="new-newProdStock">Stock</label><input id="new-newProdStock" type="number" value={newProdStock} onChange={(event) => setNewProdStock(event.target.value)} min="0" step="1" required /></div>
                    <div><label htmlFor="new-newProdSection">Section</label><input id="new-newProdSection" type="text" value={newProdSection} onChange={(event) => setNewProdSection(event.target.value)} required /></div>
                    <div><label htmlFor="new-newProdAisle">Aisle</label><input id="new-newProdAisle" type="text" value={newProdAisle} onChange={(event) => setNewProdAisle(event.target.value)} required /></div>
                    <div><label htmlFor="new-newProdShelf">Shelf</label><input id="new-newProdShelf" type="text" value={newProdShelf} onChange={(event) => setNewProdShelf(event.target.value)} required /></div>
                    <div><label htmlFor="new-category">Category</label><select id="new-category" value={newProdCat} onChange={(event) => setNewProdCat(event.target.value)}>{categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}</select></div>
                    <div><label htmlFor="new-floor">Floor</label><select id="new-floor" value={newProdFloor} onChange={(event) => setNewProdFloor(event.target.value)}>{[1,2,3,4,5].map((floor) => <option key={floor} value={floor}>Floor {floor}</option>)}</select></div>
                    <div>
                      <label htmlFor="new-prod-image">Product image</label>
                      <input id="new-prod-image" type="file" accept="image/*" disabled={uploadingImage} onChange={async (event) => { const file = event.target.files?.[0]; if (file) { const url = await uploadProductImage(file); if (url) setNewProdImage(url); } }} />
                      {uploadingImage && <small>Uploading image...</small>}
                      {uploadError && <span className={styles.uploadError}>{uploadError}</span>}
                      {newProdImage && <img src={newProdImage} alt="Preview" className={styles.productThumb} style={{ marginTop: "0.4rem" }} />}
                    </div>
                    <div className={styles.modalActions}>
                      <button type="button" className="sa-btn sa-btn--outline" onClick={() => setAddProductOpen(false)}>Cancel</button>
                      <button type="submit" className="sa-btn sa-btn--green" disabled={busy || uploadingImage}>{uploadingImage ? "Uploading..." : "Add product"}</button>
                    </div>
                  </form>
                </div>
              </div>
            )}
            <div className={styles.staffListHeading}><h2>Catalog <span>{catalogProducts.length}</span></h2><span>Pickup locations</span></div>
            <div className={styles.staffList}>
              {catalogProducts.length === 0 && <div className={styles.panel}><h2 className={styles.emptyTitle}>No matching products</h2><p className={styles.empty}>Try another search or add a product above.</p></div>}
              {catalogProducts.map((product) => {
                const edit = prodEdits[product.product_id] ?? { stock_quantity: product.stock_quantity, add_stock: 0, floor_number: product.floor_number, section: product.section, aisle: product.aisle, shelf_height: product.shelf_height, image_path: product.image_path ?? "" };
                const showPhoto = Boolean(product.image_path) && !brokenImages[product.product_id];
                return <article key={product.product_id} className={styles.staffCard}>
                  <header className={styles.staffCardHeader}>
                    <div><h3>{product.product_name}</h3><span>{[product.brand, product.category].filter(Boolean).join(" · ")}</span></div>
                    {showPhoto ? (
                      <img
                        src={product.image_path!}
                        alt={product.product_name}
                        className={styles.productThumb}
                        onError={() => setBrokenImages((prev) => ({ ...prev, [product.product_id]: true }))}
                      />
                    ) : (
                      <div className={styles.productThumbPlaceholder}>No photo</div>
                    )}
                  </header>
                  <dl className={styles.staffContact}><div><dt>Stock</dt><dd>{product.stock_quantity} units · {product.availability_status}</dd></div><div><dt>Pickup location</dt><dd>{[`Floor ${product.floor_number}`, product.section, product.aisle, product.shelf_height].filter(Boolean).join(" · ")}</dd></div></dl>
                  <details className={styles.productEdit}><summary>Edit stock &amp; location</summary><form className={styles.staffForm} onSubmit={async (event) => {
                    event.preventDefault(); const result = await postAdminAction({ action: "update_product", product_id: product.product_id, ...edit });
                    if (result?.ok) {
                      setBrokenImages((prev) => { const next = { ...prev }; delete next[product.product_id]; return next; });
                      setProdEdits((previous) => { const next = { ...previous }; delete next[product.product_id]; return next; });
                    }
                  }}>
                    {([ ["Current stock", "stock_quantity", "number"], ["Add stock", "add_stock", "number"], ["Section", "section", "text"], ["Aisle", "aisle", "text"], ["Shelf", "shelf_height", "text"] ] as const).map(([label, field, type]) => <div key={field}><label htmlFor={`product-${product.product_id}-${field}`}>{label}</label><input id={`product-${product.product_id}-${field}`} type={type} min={type === "number" ? 0 : undefined} required value={edit[field]} onChange={(event) => setProdEdits((previous) => ({ ...previous, [product.product_id]: { ...edit, [field]: type === "number" ? Number(event.target.value) : event.target.value } }))} /></div>)}
                    <div><label htmlFor={`product-${product.product_id}-floor`}>Floor</label><select id={`product-${product.product_id}-floor`} value={edit.floor_number} onChange={(event) => setProdEdits((previous) => ({ ...previous, [product.product_id]: { ...edit, floor_number: Number(event.target.value) } }))}>{[1,2,3,4,5].map((floor) => <option key={floor} value={floor}>Floor {floor}</option>)}</select></div>
                    <div>
                      <label htmlFor={`product-${product.product_id}-image`}>Product image</label>
                      <input id={`product-${product.product_id}-image`} type="file" accept="image/*" disabled={uploadingImage} onChange={async (event) => { const file = event.target.files?.[0]; if (file) { const url = await uploadProductImage(file); if (url) setProdEdits((previous) => ({ ...previous, [product.product_id]: { ...edit, image_path: url } })); } }} />
                      {edit.image_path && <img src={edit.image_path} alt="Preview" className={styles.productThumb} style={{ marginTop: "0.4rem" }} />}
                    </div>
                    <button type="submit" className="sa-btn sa-btn--green" disabled={busy || uploadingImage}>{uploadingImage ? "Uploading..." : "Save changes"}</button>
                  </form></details>
                </article>;
              })}
            </div>
          </>
        )}

        {activeTab === "staff" && (
          <>
            <header className={styles.heading}>
              <h1>Staff accounts</h1>
              <span>Manage the team helping customers in your store.</span>
            </header>

            <details className={styles.createStaff}>
              <summary>Create staff account</summary>
              <p>Add a staff member who can sign in to the staff portal.</p>
              <form className={styles.staffForm} onSubmit={async (e) => {
                e.preventDefault();
                const res = await postAdminAction({ action: "add_staff", username: staffUsername, full_name: staffFullName, email: staffEmail, contact_number: staffContact, password: staffPassword, idempotency_key: staffIdempotencyKey });
                if (res?.ok) {
                  setStaffUsername(""); setStaffFullName(""); setStaffEmail(""); setStaffContact(""); setStaffPassword("");
                  setStaffIdempotencyKey(crypto.randomUUID());
                }
              }}>
                <div><label htmlFor="staff-full-name">Full name</label><input id="staff-full-name" type="text" autoComplete="off" value={staffFullName} onChange={(e) => setStaffFullName(e.target.value)} required /></div>
                <div><label htmlFor="staff-username">Username</label><input id="staff-username" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={staffUsername} onChange={(e) => setStaffUsername(e.target.value)} required /></div>
                <div><label htmlFor="staff-email">Email <span>Optional</span></label><input id="staff-email" type="email" autoComplete="off" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} /></div>
                <div><label htmlFor="staff-contact">Contact number <span>Optional</span></label><input id="staff-contact" type="tel" autoComplete="off" value={staffContact} onChange={(e) => setStaffContact(e.target.value)} /></div>
                <div className={styles.passwordField}><label htmlFor="staff-password">Password</label><input id="staff-password" type="password" autoComplete="new-password" minLength={6} aria-describedby="staff-password-hint" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} required /><small id="staff-password-hint">Use at least 6 characters.</small></div>
                <button type="submit" className="sa-btn sa-btn--green" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
              </form>
            </details>

            <div className={styles.staffListHeading}>
              <h2>Store team <span>{staffAccounts.length}</span></h2>
              <span>{staffAccounts.filter((staff) => staff.is_active === 1).length} active</span>
            </div>
            <div className={styles.staffList}>
              {staffAccounts.length === 0 ? <div className={styles.panel}><h2 className={styles.emptyTitle}>No staff accounts yet</h2><p className={styles.empty}>Create an account above to add your first team member.</p></div> : staffAccounts.map((staff) => (
                <article key={staff.user_id} className={styles.staffCard}>
                  <header className={styles.staffCardHeader}>
                    <div><h3>{staff.full_name}</h3><span>@{staff.username}</span></div>
                    <span className={`${styles.accountStatus} ${staff.is_active === 1 ? styles.accountActive : styles.accountDisabled}`}>{staff.is_active === 1 ? "Active" : "Disabled"}</span>
                  </header>
                  <dl className={styles.staffContact}>
                    <div><dt>Email</dt><dd>{staff.email || "Not provided"}</dd></div>
                    <div><dt>Contact number</dt><dd>{staff.contact_number || "Not provided"}</dd></div>
                  </dl>
                  <footer className={styles.staffCardFooter}>
                    <span>{staff.is_active === 1 ? "Can sign in to staff portal" : "Staff portal access disabled"}</span>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="sa-btn sa-btn--outline sa-btn--sm"
                        disabled={busy}
                        onClick={() =>
                          setEditingStaff({
                            user_id: staff.user_id,
                            username: staff.username,
                            full_name: staff.full_name,
                            email: staff.email ?? "",
                            contact_number: staff.contact_number ?? "",
                            password: "",
                          })
                        }
                      >
                        Edit
                      </button>
                      <button type="button" className="sa-btn sa-btn--outline sa-btn--sm" disabled={busy}
                        aria-label={`${staff.is_active === 1 ? "Disable" : "Activate"} account for ${staff.full_name}`}
                        onClick={() => void postAdminAction({ action: "toggle_staff", user_id: staff.user_id, is_active: staff.is_active === 1 ? 0 : 1 })}>
                        {staff.is_active === 1 ? "Disable" : "Activate"}
                      </button>
                      <button
                        type="button"
                        className="sa-btn sa-btn--outline sa-btn--sm"
                        style={{ color: "var(--sa-red)", borderColor: "var(--sa-red-border)" }}
                        disabled={busy}
                        aria-label={`Delete account for ${staff.full_name}`}
                        onClick={() => {
                          if (window.confirm(`Delete staff account "${staff.full_name}" (@${staff.username})? This cannot be undone.`)) {
                            void postAdminAction({ action: "delete_staff", user_id: staff.user_id });
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </footer>
                </article>
              ))}
            </div>
            {editingStaff && (
              <div
                className={styles.modalBackdrop}
                role="presentation"
                onClick={(event) => {
                  if (event.target === event.currentTarget) setEditingStaff(null);
                }}
              >
                <div className={styles.modalDialog} role="dialog" aria-modal="true" aria-labelledby="edit-staff-modal-title">
                  <div className={styles.modalHeader}>
                    <div>
                      <h2 id="edit-staff-modal-title">Edit staff account</h2>
                      <p>@{editingStaff.username}</p>
                    </div>
                    <button type="button" className={styles.modalClose} aria-label="Close edit staff dialog" onClick={() => setEditingStaff(null)}>×</button>
                  </div>
                  <form
                    className={styles.staffForm}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await postAdminAction({
                        action: "update_staff",
                        user_id: editingStaff.user_id,
                        full_name: editingStaff.full_name,
                        email: editingStaff.email,
                        contact_number: editingStaff.contact_number,
                        password: editingStaff.password,
                      });
                      if (res?.ok) setEditingStaff(null);
                    }}
                  >
                    <div><label htmlFor="edit-staff-full-name">Full name</label><input id="edit-staff-full-name" type="text" value={editingStaff.full_name} onChange={(e) => setEditingStaff({ ...editingStaff, full_name: e.target.value })} required /></div>
                    <div><label htmlFor="edit-staff-email">Email <span>Optional</span></label><input id="edit-staff-email" type="email" value={editingStaff.email} onChange={(e) => setEditingStaff({ ...editingStaff, email: e.target.value })} /></div>
                    <div><label htmlFor="edit-staff-contact">Contact number <span>Optional</span></label><input id="edit-staff-contact" type="tel" value={editingStaff.contact_number} onChange={(e) => setEditingStaff({ ...editingStaff, contact_number: e.target.value })} /></div>
                    <div><label htmlFor="edit-staff-password">New password <span>Optional</span></label><input id="edit-staff-password" type="password" minLength={6} placeholder="Leave blank to keep current" value={editingStaff.password} onChange={(e) => setEditingStaff({ ...editingStaff, password: e.target.value })} /></div>
                    <div className={styles.modalActions}>
                      <button type="button" className="sa-btn sa-btn--outline" onClick={() => setEditingStaff(null)}>Cancel</button>
                      <button type="submit" className="sa-btn sa-btn--green" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === "audit" && (
          <>
            <header className={styles.heading}><h1>Audit history</h1><span>Recent assignments, staff updates, account changes, and store activity.</span></header>
            <div className={styles.auditList}>
              {auditRows.length === 0 && <div className={styles.panel}><h2 className={styles.emptyTitle}>No activity yet</h2><p className={styles.empty}>Assignments and account changes will be recorded here.</p></div>}
              {auditRows.map((entry) => <article key={entry.log_id} className={styles.panel}>
                <header><h2>{entry.action}</h2><time>{formatDatetime(entry.created_at)}</time></header>
                <span>{entry.full_name || "System / Kiosk"}{entry.entity_type ? ` · ${entry.entity_type}${entry.entity_id ? ` #${entry.entity_id}` : ""}` : ""}</span>
                {entry.details && <p>{entry.details}</p>}
              </article>)}
            </div>
          </>
        )}
      </main>
    </div>
    </>
  );
}
