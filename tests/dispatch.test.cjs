// Run real domain functions and route handlers against an isolated local store.
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const Module = require("node:module");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "smartassist-dispatch-"));
process.env.SMARTASSIST_DATA_FILE = path.join(folder, "store.json");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, parent, ...rest) {
  return resolve.call(this, name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : name, parent, ...rest);
};
require.extensions[".ts"] = function (module, filename) {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
};
let auth = null;
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "@/lib/session") return { getAuthUser: async () => auth };
  return load.call(this, name, ...args);
};
const db = require("../src/lib/db.ts");
const dispatch = require("../src/lib/dispatch.ts");
const repositories = require("../src/lib/repositories.ts");
const batching = require("../src/lib/algorithms/batchingEngine.ts");
const adminApi = require("../src/app/api/admin/route.ts");
const staffApi = require("../src/app/api/staff/route.ts");
const mapApi = require("../src/app/api/layout/route.ts");
const spatial = require("../src/lib/store-layout.ts");
const dispatchApi = require("../src/app/api/dispatch/route.ts");
const cache = require("../src/lib/cache.ts");
let store;
const request = (body) => new Request("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const staffUser = (id = 2) => ({ user_id: id, role: "Staff", username: "test", full_name: "Test Staff" });
function presence(id, floor = 1, section = "Pantry") {
  Object.assign(store.users.find((user) => user.user_id === id), { current_floor: floor, current_section: section, availability: "Available", location_updated_at: db.nowManilaSql() });
}
function addRequest(id = 501, staffId = null, status = "Pending", products = [1]) {
  const row = {
    request_id: id,
    request_code: `SA-${id}`,
    idempotency_key: null,
    kiosk_id: "KIOSK-TEST",
    customer_name: "Test Customer",
    customer_note: null,
    submitted_by_staff_id: null,
    product_id: products[0] ?? 1,
    assigned_staff_id: staffId,
    batch_id: null,
    quantity: products.length,
    handover_location: "Service Desk",
    service_point_id: 1,
    status,
    status_id: status === "Assigned" ? 2 : 1,
    validation_result: "Valid",
    cancellation_reason: null,
    submitted_at: db.nowManilaSql(),
    updated_at: db.nowManilaSql(),
    delivered_at: null,
  };
  store.requests.push(row);
  for (const productId of products) store.request_items.push({ request_id: id, product_id: productId, product_name_snapshot: "Test product", quantity: 1, unit_price: 10, subtotal: 10 });
  return row;
}
beforeEach(() => {
  auth = null;
  delete global.__smartAssistStore;
  if (fs.existsSync(process.env.SMARTASSIST_DATA_FILE)) fs.unlinkSync(process.env.SMARTASSIST_DATA_FILE);
  store = db.getStore();
  store.requests = []; store.request_items = []; store.batches = []; store.ml_records = []; store.audit_logs = [];
  store.users = [
    { user_id: 1, username: "admin", password_hash: "x", full_name: "Admin", email: null, contact_number: null, role: "Administrator", is_active: 1, created_at: "2026-11-20 08:00:00" },
    { user_id: 2, username: "marco", password_hash: "x", full_name: "Marco Santos", email: null, contact_number: null, role: "Staff", is_active: 1, created_at: "2026-11-20 08:00:00" },
    { user_id: 3, username: "elena", password_hash: "x", full_name: "Elena Cruz", email: null, contact_number: null, role: "Staff", is_active: 1, created_at: "2026-11-20 08:00:00" },
    { user_id: 4, username: "carlo", password_hash: "x", full_name: "Carlo Reyes", email: null, contact_number: null, role: "Staff", is_active: 1, created_at: "2026-11-20 08:00:00" },
  ];
  store.nextIds.user_id = 5;
  store.products = [1, 2].map((id, index) => ({
    product_id: id,
    sku: `SA-TEST-${id}`,
    product_name: `Test Product ${id}`,
    category: index === 0 ? "Pantry" : "Garden & Outdoor",
    category_slug: index === 0 ? "pantry" : "garden-outdoor",
    category_id: 1,
    brand: null,
    description: null,
    price: 10,
    stock_quantity: 100,
    low_stock_threshold: 5,
    availability_status: "Available",
    floor_number: index === 0 ? 1 : 3,
    floor_label: `Floor ${index === 0 ? 1 : 3}`,
    section: index === 0 ? "Pantry" : "Garden",
    aisle: "Aisle 1",
    shelf_height: "Middle Shelf",
    bin_location: null,
    location_note: null,
    image_path: null,
    is_active: 1,
  }));
  store.nextIds.product_id = 3;
  store.layout = {
    revision: 1,
    floors: [{ number: 1, label: "Floor 1", width_m: 100, height_m: 65 }, { number: 3, label: "Floor 3", width_m: 100, height_m: 65 }],
    areas: [
      { id: "pantry", floor: 1, name: "Pantry", section: "Pantry", kind: "section", x: 0, y: 0, width: 200, height: 200, access: { x: 200, y: 100 } },
      { id: "stairs1", floor: 1, name: "Stairs 1", section: "", kind: "stairs", x: 350, y: 50, width: 100, height: 100, access: { x: 400, y: 100 } },
      { id: "stairs3", floor: 3, name: "Stairs 3", section: "", kind: "stairs", x: 350, y: 50, width: 100, height: 100, access: { x: 400, y: 100 } },
      { id: "garden", floor: 3, name: "Garden", section: "Garden", kind: "section", x: 700, y: 0, width: 200, height: 200, access: { x: 800, y: 100 } },
    ],
    paths: [
      { id: "p1", from: "pantry", to: "stairs1", points: [{ x: 200, y: 100 }, { x: 400, y: 100 }], transition_m: null },
      { id: "p2", from: "stairs1", to: "stairs3", points: [], transition_m: 10 },
      { id: "p3", from: "stairs3", to: "garden", points: [{ x: 400, y: 100 }, { x: 800, y: 100 }], transition_m: null },
    ],
  };
});
after(() => {
  for (const file of fs.readdirSync(folder)) fs.unlinkSync(path.join(folder, file));
  fs.rmdirSync(folder);
});

test("new requests stay unassigned for admin and retries do not reserve stock twice", () => {
  const input = { sessionToken: "test-kiosk", basketMap: { 1: 1 }, servicePointId: store.service_points[0].id, submissionToken: "new-request-test" };
  const result = repositories.submitAssistanceRequest(input);
  assert.equal(result.ok, true);
  assert.equal(store.requests[0].assigned_staff_id, null);
  assert.equal(store.requests[0].status, "Pending");
  assert.equal(store.products[0].stock_quantity, 99);
  assert.equal(repositories.submitAssistanceRequest(input).duplicate, true);
  assert.equal(store.products[0].stock_quantity, 99);
});
test("no reported staff location means no invented recommendation", () => {
  addRequest(); assert.equal(dispatch.rankedStaff(501).length, 0);
});
test("nearby floor and section rank ahead of another floor", () => {
  addRequest(); presence(2, 3, "Garden"); presence(3, 1, "Pantry");
  assert.equal(dispatch.rankedStaff(501)[0].user_id, 3);
});
test("workload breaks equal location matches", () => {
  addRequest(); presence(2); presence(3); addRequest(502, 2, "Assigned");
  assert.equal(dispatch.rankedStaff(501)[0].user_id, 3);
});
test("busy, offline, disabled and expired staff are excluded", () => {
  addRequest(); presence(2); presence(3); presence(4);
  store.users.find((user) => user.user_id === 2).availability = "Busy";
  store.users.find((user) => user.user_id === 3).is_active = 0;
  store.users.find((user) => user.user_id === 4).location_updated_at = "2020-01-01 12:00:00";
  assert.equal(dispatch.rankedStaff(501).length, 0);
});
test("multi-floor recommendation accounts for every item", () => {
  addRequest(501, null, "Pending", [1, 2]); presence(2);
  const candidate = dispatch.rankedStaff(501)[0];
  assert.equal(candidate.route.total_distance_m, 70);
  assert.equal(dispatch.pickupStops(501).length, 2);
});
test("missing pickup locations prevent assignment", () => {
  addRequest(501, null, "Pending", [999]); presence(2);
  assert.equal(dispatch.rankedStaff(501).length, 0);
  assert.throws(() => dispatch.assignRequest(1, 501, 2, null, "Pending"), /pickup location/);
});
test("assignment updates status, persists, and records the admin decision", () => {
  const row = addRequest(); presence(2);
  dispatch.assignRequest(1, 501, 2, null, "Pending");
  assert.equal(row.status, "Assigned"); assert.equal(row.assigned_staff_id, 2);
  assert.equal(store.audit_logs.at(-1).action, "Dispatch Request");
  delete global.__smartAssistStore;
  assert.equal(db.getStore().requests[0].assigned_staff_id, 2);
});
test("stale admin decisions cannot overwrite a competing assignment", () => {
  addRequest(); presence(2); presence(3);
  dispatch.assignRequest(1, 501, 2, null, "Pending");
  assert.throws(() => dispatch.assignRequest(1, 501, 3, null, "Pending"), (error) => error.status === 409);
});
test("admin can reassign before retrieval but not during a trip", () => {
  const row = addRequest(); presence(2); presence(3);
  dispatch.assignRequest(1, 501, 2, null, "Pending"); dispatch.assignRequest(1, 501, 3, 2, "Assigned");
  row.status = "In Retrieval";
  assert.throws(() => dispatch.assignRequest(1, 501, 2, 3, "In Retrieval"), /reassigned/);
});
test("dispatch API denies both anonymous and staff access", async () => {
  assert.equal((await dispatchApi.GET()).status, 401);
  auth = staffUser();
  assert.equal((await dispatchApi.GET()).status, 401);
  assert.equal((await dispatchApi.POST(request({}))).status, 401);
});
test("staff feed only exposes that staff member's assignments", async () => {
  addRequest(501); addRequest(502, 2, "Assigned"); addRequest(503, 3, "Assigned");
  auth = staffUser(); const data = await (await staffApi.GET()).json();
  assert.deepEqual(data.openQueue.map((row) => row.request_id), [502]);
  assert.equal(data.kpiCounts.openCount, 1);
});
test("staff cannot self-assign or change another staff member's request", async () => {
  addRequest(501); addRequest(502, 3, "Assigned"); auth = staffUser();
  assert.equal((await staffApi.POST(request({ action: "update_status", request_id: 501, new_status: "Assigned" }))).status, 403);
  assert.equal((await staffApi.POST(request({ action: "update_status", request_id: 502, new_status: "In Retrieval" }))).status, 403);
});
test("assigned staff follow retrieval through handover to delivery", async () => {
  const row = addRequest(501, 2, "Assigned"); auth = staffUser();
  for (const status of ["In Retrieval", "En Route to Customer", "Delivered"]) assert.equal((await staffApi.POST(request({ action: "update_status", request_id: 501, new_status: status }))).status, 200);
  assert.equal(row.status, "Delivered"); assert.ok(row.delivered_at);
  assert.equal((await staffApi.POST(request({ action: "update_status", request_id: 501, new_status: "Assigned" }))).status, 409);
});
test("cancellation requires a reason and restores stock only once", async () => {
  addRequest(501, 2, "Assigned"); auth = staffUser();
  assert.equal((await staffApi.POST(request({ action: "update_status", request_id: 501, new_status: "Cancelled" }))).status, 422);
  const input = { action: "update_status", request_id: 501, new_status: "Cancelled", cancellation_reason: "Customer left" };
  assert.equal((await staffApi.POST(request(input))).status, 200);
  assert.equal(store.products[0].stock_quantity, 101);
  assert.equal((await staffApi.POST(request(input))).status, 409);
  assert.equal(store.products[0].stock_quantity, 101);
});
test("presence validation rejects an unknown section and accepts a real zone", () => {
  assert.throws(() => dispatch.updateStaffPresence(2, 1, "Imaginary section", "Available"), /valid floor/);
  dispatch.updateStaffPresence(2, 1, "Pantry", "Available");
  assert.equal(dispatch.staffRoster().find((staff) => staff.user_id === 2).eligible, true);
});
test("batches cannot bypass dispatch or mix staff or floors", () => {
  addRequest(501); addRequest(502); assert.throws(() => batching.createRetrievalBatch([501, 502], 2), /assigned/);
  store.requests[0].assigned_staff_id = 2; store.requests[0].status = "Assigned";
  store.requests[1].assigned_staff_id = 3; store.requests[1].status = "Assigned";
  assert.throws(() => batching.createRetrievalBatch([501, 502], 2), /assigned/);
  store.requests[1].assigned_staff_id = 2;
  const batch = batching.createRetrievalBatch([501, 502], 2);
  assert.equal(store.batches.find((row) => row.batch_id === batch).total_requests, 2);
});

test("staff with unfinished assignments cannot be disabled", async () => {
  addRequest(501, 2, "Assigned"); auth = { user_id: 1, role: "Administrator" };
  const response = await adminApi.POST(request({ action: "toggle_staff", user_id: 2, is_active: 0 }));
  assert.equal(response.status, 409);
  assert.equal(store.users.find((user) => user.user_id === 2).is_active, 1);
});
test("another staff member cannot complete an owned batch", async () => {
  addRequest(501, 2, "Assigned"); addRequest(502, 2, "Assigned");
  const batchId = batching.createRetrievalBatch([501, 502], 2); auth = staffUser(3);
  assert.equal((await staffApi.POST(request({ action: "complete_batch", batch_id: batchId }))).status, 403);
  auth = staffUser(2);
  assert.equal((await staffApi.POST(request({ action: "complete_batch", batch_id: batchId }))).status, 409);
});
test("assignment and locations are both saved in the durable snapshot", () => {
  addRequest(); presence(2); dispatch.assignRequest(1, 501, 2, null, "Pending");
  const saved = JSON.parse(fs.readFileSync(process.env.SMARTASSIST_DATA_FILE, "utf8"));
  assert.equal(saved.requests[0].assigned_staff_id, 2);
  assert.equal(saved.users.find((user) => user.user_id === 2).current_floor, 1);
  assert.equal(saved.requests[0].status, "Assigned");
});

test("map item lookup uses the same ranking as request dispatch", () => {
  addRequest(); presence(2, 3, "Garden"); presence(3, 1, "Pantry");
  const item = dispatch.mapCatalog().find((product) => product.product_id === 1);
  assert.equal(item.floor, 1);
  assert.equal(item.section, "Pantry");
  assert.equal(item.candidates[0].user_id, dispatch.rankedStaff(501)[0].user_id);
});
test("map reflects catalog location changes and omits inactive products", () => {
  store.products[0].floor_number = 3; store.products[0].floor_label = "Floor 3"; store.products[0].section = "Garden";
  store.products[1].is_active = 0;
  const items = dispatch.mapCatalog();
  assert.equal(items.length, 1);
  assert.equal(items[0].floor, 3);
  assert.equal(items[0].section, "Garden");
});
test("map never recommends staff with unknown or expired locations", () => {
  presence(2); store.users.find((user) => user.user_id === 2).location_updated_at = "2020-01-01 12:00:00";
  assert.equal(dispatch.mapCatalog()[0].candidates.length, 0);
});

test("a valid manually drawn map uses measured corridor and stair lengths", () => {
  spatial.validateLayout(store.layout);
  assert.equal(spatial.shortestPath(store.layout, "pantry", "garden").distance_m, 70);
  assert.equal(spatial.shortestPath(store.layout, "garden", "pantry").distance_m, 70);
});
test("disconnected areas cannot produce a nearest-staff recommendation", () => {
  addRequest(); presence(2, 3, "Garden"); store.layout.paths = [];
  assert.equal(dispatch.rankedStaff(501).length, 0);
});
test("unconfigured maps have no invented physical ranking", () => {
  addRequest(); presence(2); delete store.layout;
  assert.equal(dispatch.rankedStaff(501).length, 0);
});
test("actual walkways can make a geometrically closer staff member farther away", () => {
  const area = (id, x, y, section = "") => ({ id, floor: 1, name: id, section, kind: "section", x: x-20, y: y-20, width: 40, height: 40, access: { x, y } });
  store.layout = { revision: 1, floors: [{ number: 1, label: "Floor 1", width_m: 100, height_m: 65 }], areas: [area("pickup", 300,100,"Pantry"), area("staffA",100,100), area("staffB",300,400)], paths: [
    { id:"long", from:"staffA", to:"pickup", points:[{x:100,y:100},{x:100,y:500},{x:300,y:500},{x:300,y:100}], transition_m:null },
    { id:"short", from:"staffB", to:"pickup", points:[{x:300,y:400},{x:300,y:100}], transition_m:null },
  ] };
  presence(2); presence(3); store.users.find((user)=>user.user_id===2).current_area_id="staffA"; store.users.find((user)=>user.user_id===3).current_area_id="staffB";
  addRequest(); spatial.validateLayout(store.layout);
  const candidates=dispatch.rankedStaff(501);
  assert.equal(candidates[0].user_id,3); assert.equal(candidates[0].route.first_distance_m,30); assert.equal(candidates[1].route.first_distance_m,100);
});
test("invalid dimensions and disconnected path endpoints are rejected", () => {
  const invalid=structuredClone(store.layout); invalid.floors[0].width_m=0;
  assert.throws(()=>spatial.validateLayout(invalid),/dimensions|width/);
  const broken=structuredClone(store.layout); broken.paths[0].points[0].x=300;
  assert.throws(()=>spatial.validateLayout(broken),/access points/);
});
test("admin can place a staff member in a selected mapped area", async () => {
  auth={user_id:1,role:"Administrator"};
  const result=await mapApi.POST(request({action:"place_staff",user_id:2,area_id:"garden",availability:"Available"}));
  assert.equal(result.status,200);
  assert.equal(dispatch.staffRoster().find((user)=>user.user_id===2).area_id,"garden");
  assert.equal(store.audit_logs.at(-1).user_id,1);
});
test("map saving is admin-only and rejects stale revisions", async () => {
  auth=staffUser(); assert.equal((await mapApi.POST(request({action:"save",layout:store.layout}))).status,401);
  auth={user_id:1,role:"Administrator"}; const layout=structuredClone(store.layout);
  assert.equal((await mapApi.POST(request({action:"save",layout}))).status,200);
  assert.equal((await mapApi.POST(request({action:"save",layout}))).status,409);
});
test("staff account creation is idempotent across retries", async () => {
  auth={user_id:1,role:"Administrator"};
  const payload={action:"add_staff",username:"newstaff",full_name:"New Staff",password:"secret123",idempotency_key:"staff-key-1"};
  const first=await adminApi.POST(request(payload));
  assert.equal(first.status,200);
  assert.equal(store.users.filter((u)=>u.username==="newstaff").length,1);
  const retry=await adminApi.POST(request(payload));
  assert.equal(retry.status,200);
  const body=await retry.json();
  assert.equal(body.duplicate,true);
  assert.equal(store.users.filter((u)=>u.username==="newstaff").length,1);
});
test("cache stores entries and saveStore invalidates cache and bumps ETag", () => {
  let loads=0;
  const load=()=>({count:++loads});
  const first=cache.getCached("test:items",30000,load,["products"]);
  const second=cache.getCached("test:items",30000,load,["products"]);
  assert.equal(first.count,1);
  assert.equal(second.count,1);
  const etagBefore=cache.buildEtag("products","all");
  db.saveStore();
  const etagAfter=cache.buildEtag("products","all");
  assert.notEqual(etagBefore,etagAfter);
  const third=cache.getCached("test:items",30000,load,["products"]);
  assert.equal(third.count,2);
});
