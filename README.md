# SmartAssist — Intelligent Accessibility Assistance & Product Retrieval System

Web-based in-store assistance kiosk, staff retrieval queue, and administrator analytics portal designed for **Persons with Disabilities (PWDs)** and **Senior Citizens** in a multi-level commercial establishment, built with **Next.js (App Router + TypeScript)** and a **local persistent JSON store**.

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start the development server:**
   ```bash
   npm run dev
   ```
3. **Open in browser:**
   - **Customer Kiosk:** `http://localhost:3000` (no login required)
   - **Staff Portal:** `http://localhost:3000/login` → `marco` / `Staff@2026`
   - **Administrator Console:** `http://localhost:3000/admin-login` → `admin` / `Admin@2026`

## Production Build

```bash
npm run build
npm run start
```

---

## Architecture

- **Frontend & Routing:** Next.js App Router (`src/app/`) with React Server Components, Client Components, and Route Handlers (`src/app/api/`)
- **Storage:** `src/lib/db.ts` seeds from `src/lib/seedData.json` and atomically saves changes to `data/smartassist.json`. The runtime data file is ignored by Git. Set `SMARTASSIST_DATA_FILE` to use another local path. This is a single-process store for a local installation, not shared storage for multiple server instances.
- **Core Algorithms (`src/lib/algorithms/`):**
  - `validationEngine.ts` — stock, quantity caps, duplicate detection, cooldown, active-request cap, and throttling
  - `randomForestPriority.ts` — 15-tree operational-only classifier + R11 wait-time safety guard + baseline evaluation
  - `batchingEngine.ts` — floor + handover grouping (max 4 requests per batch)
- **Accessibility (`src/components/AccessibilityProvider.tsx`, `src/styles/accessibility.css`):**
  - Large text mode, WCAG AAA high-contrast mode, Okabe-Ito colorblind-safe mode, and TalkBack-style Text-to-Speech

## Admin dispatch workflow

1. Customer submits a request; stock is reserved and the request stays Pending with no assigned staff.
2. Staff sign in at `/login`, open **My availability**, and confirm their floor, section, and availability.
3. Admin signs in at `/admin-login`; **Request dispatch** is the landing page. Every pickup item shows its floor, section, aisle, and shelf.
4. Available staff with confirmed mapped areas are ranked by walking routes from the saved floor plan. Distances are derived from administrator-entered dimensions and paths, not GPS.
5. Admin selects a recommended staff member or another available candidate and assigns the request. Requests with missing item locations or no available staff remain pending.
6. Staff see only their assigned requests. They progress from Assigned → In Retrieval → En Route to Customer → Delivered. Cancellation needs a reason and restores reserved stock once.
7. Only the assigned staff member may change the request. Admin may reassign before retrieval starts. Conflicting stale assignment decisions are rejected and audited.
8. Requests spanning several floors show every pickup stop; they stay with one staff member and are excluded from single-floor batches. Eligible batches group 2–4 of the same staff member's assigned requests with the same pickup floor and handover point.

**Dashboard** retains analytics, report export, staff workload, and product trends. **Products & locations**, **Staff accounts**, and **Audit history** use responsive cards and labelled forms.

## Verification

```bash
npm test
npm run typecheck
npm run build
```

Tests use an isolated temporary store. They cover request intake, duplicate submission, location ranking and expiry, multi-floor items, admin-only dispatch, stale decisions, staff isolation, status progression, stock restoration, persistence, and batching restrictions.

## Working store floor plan

The admin dispatch workspace uses an editable floor plan. No demo layout is installed.

1. Open **Edit floor plan**, enter a floor's actual width and height in metres, and apply the dimensions.
2. Drag with **Draw area**, or use **Add area** and its percentage bounds. Name the area, choose its type, and link the correct catalog section. Set its access point to the side reachable from the corridor.
3. Use **Draw walkway**: click the start area, click each corridor turn, then click the destination area. Only these saved connections are traversable. Use Select to remove and redraw a path.
4. For floor changes, create stairs or lift areas on each floor, then use **Connect another floor** with the measured travel distance. Unconnected floors remain unreachable.
5. Save the floor plan. Draft edits do not affect dispatch. Concurrent map edits are detected through a revision number.
6. Select an area and a staff member, set availability, then **Confirm staff in this area**. Staff can also select their mapped area in **My availability**. Locations remain manual, expire after 4 hours, and do not imply sensor tracking.
7. Incoming requests automatically highlight mapped pickup areas. Nearest staff are ranked using shortest walking distance to the nearest pickup, then active workload and collection-route distance. Subsequent pickups use a nearest-next itinerary; this is not a claim of a globally optimal multi-stop tour.

Routing requires mapped item sections, confirmed staff areas, and connected corridors. Missing data produces no route rather than a fabricated distance. The plan, positions, assignments, and audit history persist in the local data file. Use **Discard** to leave editor drafts without saving.
