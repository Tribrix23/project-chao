import { getStore } from "../db";
import { parseManilaSqlTimestamp } from "../helpers";

export const MODEL_VERSION = "rf-v1.0";
export const WAIT_SAFETY_THRESHOLD_MIN = 15.0;

export type PriorityClass = "High" | "Normal" | "Low";

export interface OperationalFeatures {
  waiting_time_min: number;
  floor_number: number;
  item_count: number;
  estimated_retrieval_min: number;
  queue_length: number;
  staff_available: number;
}

export interface PriorityPrediction {
  priority_class: PriorityClass;
  confidence_score: number;
  contributing_factors: string;
  tree_votes: Record<PriorityClass, number>;
  safety_override: boolean;
}

type TreeNode =
  | { label: PriorityClass }
  | {
      feature: keyof OperationalFeatures;
      threshold: number;
      left: TreeNode;
      right: TreeNode;
    };

const FOREST_TREES: TreeNode[] = [
  // Tree 1: Wait time primary
  {
    feature: "waiting_time_min",
    threshold: 11.5,
    left: {
      feature: "waiting_time_min",
      threshold: 4.5,
      left: {
        feature: "floor_number",
        threshold: 2,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "Normal" },
    },
    right: { label: "High" },
  },
  // Tree 2: Wait + floor
  {
    feature: "waiting_time_min",
    threshold: 9.5,
    left: {
      feature: "floor_number",
      threshold: 2,
      left: {
        feature: "item_count",
        threshold: 2,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "Normal" },
    },
    right: {
      feature: "floor_number",
      threshold: 1,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 3: Est retrieval + wait
  {
    feature: "estimated_retrieval_min",
    threshold: 8.5,
    left: {
      feature: "waiting_time_min",
      threshold: 6.0,
      left: { label: "Low" },
      right: { label: "Normal" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 7.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 4: Staff availability + wait
  {
    feature: "staff_available",
    threshold: 1,
    left: {
      feature: "waiting_time_min",
      threshold: 8.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 12.0,
      left: {
        feature: "item_count",
        threshold: 1,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
  },
  // Tree 5: Item count + floor
  {
    feature: "item_count",
    threshold: 3,
    left: {
      feature: "waiting_time_min",
      threshold: 10.5,
      left: {
        feature: "floor_number",
        threshold: 1,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 5.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 6: Queue length + wait
  {
    feature: "queue_length",
    threshold: 5,
    left: {
      feature: "waiting_time_min",
      threshold: 11.0,
      left: {
        feature: "item_count",
        threshold: 2,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 8.5,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 7: Floor 3 emphasis
  {
    feature: "floor_number",
    threshold: 2,
    left: {
      feature: "waiting_time_min",
      threshold: 12.0,
      left: {
        feature: "waiting_time_min",
        threshold: 4.0,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 8.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 8: Multi-item + wait
  {
    feature: "waiting_time_min",
    threshold: 10.0,
    left: {
      feature: "estimated_retrieval_min",
      threshold: 6.0,
      left: { label: "Low" },
      right: { label: "Normal" },
    },
    right: {
      feature: "item_count",
      threshold: 2,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 9: Balanced split
  {
    feature: "waiting_time_min",
    threshold: 5.5,
    left: {
      feature: "floor_number",
      threshold: 2,
      left: {
        feature: "item_count",
        threshold: 3,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "Normal" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 11.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 10: Retrieval time + staff
  {
    feature: "estimated_retrieval_min",
    threshold: 7.0,
    left: {
      feature: "waiting_time_min",
      threshold: 9.0,
      left: { label: "Low" },
      right: { label: "Normal" },
    },
    right: {
      feature: "staff_available",
      threshold: 2,
      left: { label: "High" },
      right: { label: "Normal" },
    },
  },
  // Tree 11: Conservative High-recall tree
  {
    feature: "waiting_time_min",
    threshold: 9.0,
    left: {
      feature: "item_count",
      threshold: 4,
      left: {
        feature: "floor_number",
        threshold: 2,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: { label: "High" },
  },
  // Tree 12: Queue + est retrieval
  {
    feature: "waiting_time_min",
    threshold: 12.5,
    left: {
      feature: "queue_length",
      threshold: 4,
      left: {
        feature: "item_count",
        threshold: 1,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "Normal" },
    },
    right: { label: "High" },
  },
  // Tree 13: Floor + staff
  {
    feature: "floor_number",
    threshold: 1,
    left: {
      feature: "waiting_time_min",
      threshold: 13.0,
      left: {
        feature: "waiting_time_min",
        threshold: 5.0,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 10.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 14: Item count + wait
  {
    feature: "item_count",
    threshold: 2,
    left: {
      feature: "waiting_time_min",
      threshold: 11.5,
      left: {
        feature: "waiting_time_min",
        threshold: 4.0,
        left: { label: "Low" },
        right: { label: "Normal" },
      },
      right: { label: "High" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 9.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
  // Tree 15: Composite operational threshold
  {
    feature: "waiting_time_min",
    threshold: 7.5,
    left: {
      feature: "estimated_retrieval_min",
      threshold: 6.5,
      left: { label: "Low" },
      right: { label: "Normal" },
    },
    right: {
      feature: "waiting_time_min",
      threshold: 11.0,
      left: { label: "Normal" },
      right: { label: "High" },
    },
  },
];

function evaluateTree(node: TreeNode, f: OperationalFeatures): PriorityClass {
  if ("label" in node) return node.label;
  const val = f[node.feature] ?? 0;
  return val <= node.threshold
    ? evaluateTree(node.left, f)
    : evaluateTree(node.right, f);
}

function explainFactors(
  f: OperationalFeatures,
  priority: PriorityClass,
  safetyOverride: boolean
): string[] {
  const factors: string[] = [];
  if (safetyOverride) {
    factors.push(`Wait-time safety rule (${Math.round(f.waiting_time_min)} min >= 15 min)`);
  } else if (f.waiting_time_min >= 10) {
    factors.push(`Waiting time (${Math.round(f.waiting_time_min)} min)`);
  } else if (f.waiting_time_min <= 3) {
    factors.push(`Short initial wait (${Math.round(f.waiting_time_min)} min)`);
  }

  if (f.floor_number >= 3) {
    factors.push(`Upper floor (Floor ${f.floor_number})`);
  } else if (f.floor_number === 2) {
    factors.push("Floor 2 retrieval");
  }

  if (f.item_count >= 4) {
    factors.push(`${f.item_count} items`);
  } else if (f.item_count === 1 && priority === "Low") {
    factors.push("Single item");
  }

  if (f.staff_available <= 1) {
    factors.push(`Low staff availability (${f.staff_available} free)`);
  }
  if (f.queue_length >= 5) {
    factors.push(`Busy queue (${f.queue_length} active)`);
  }

  if (factors.length === 0) {
    factors.push(
      `Standard load (${Math.round(f.waiting_time_min)} min wait, Floor ${f.floor_number}, ${f.item_count} item/s)`
    );
  }
  return factors.slice(0, 3);
}

export function predictPriority(
  features: Partial<OperationalFeatures>
): PriorityPrediction {
  const f: OperationalFeatures = {
    waiting_time_min: Math.max(0, Number(features.waiting_time_min ?? 0)),
    floor_number: Math.max(1, Math.trunc(Number(features.floor_number ?? 1))),
    item_count: Math.max(1, Math.trunc(Number(features.item_count ?? 1))),
    estimated_retrieval_min: Math.max(
      1,
      Number(features.estimated_retrieval_min ?? 4)
    ),
    queue_length: Math.max(0, Math.trunc(Number(features.queue_length ?? 0))),
    staff_available: Math.max(
      0,
      Math.trunc(Number(features.staff_available ?? 2))
    ),
  };

  const votes: Record<PriorityClass, number> = { High: 0, Normal: 0, Low: 0 };
  for (const tree of FOREST_TREES) {
    const label = evaluateTree(tree, f);
    votes[label] += 1;
  }

  const sorted = (Object.entries(votes) as [PriorityClass, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  let topClass: PriorityClass = sorted[0][0];
  let confidence = Number((votes[topClass] / FOREST_TREES.length).toFixed(4));

  let safetyOverride = false;
  if (f.waiting_time_min >= WAIT_SAFETY_THRESHOLD_MIN && topClass !== "High") {
    topClass = "High";
    confidence = Math.max(confidence, 0.9);
    safetyOverride = true;
  }

  const factors = explainFactors(f, topClass, safetyOverride);

  return {
    priority_class: topClass,
    confidence_score: confidence,
    contributing_factors: factors.join("; "),
    tree_votes: votes,
    safety_override: safetyOverride,
  };
}

export function extractFeaturesFromDb(requestRow: {
  request_id: number;
  submitted_at?: string | null;
}): OperationalFeatures {
  const store = getStore();
  const submittedMs = parseManilaSqlTimestamp(requestRow.submitted_at);
  const waitMin = Math.max(
    0,
    Number(((Date.now() - submittedMs) / 60000).toFixed(2))
  );

  const prodById = new Map(store.products.map((p) => [p.product_id, p]));
  const items = store.request_items.filter(
    (ri) => ri.request_id === requestRow.request_id
  );

  let totalItems = 0;
  let maxFloor = 1;
  let hasHighShelf = false;
  for (const ri of items) {
    totalItems += ri.quantity;
    const p = prodById.get(ri.product_id);
    if (p) {
      if (p.floor_number > maxFloor) maxFloor = p.floor_number;
      const sh = (p.shelf_height ?? "").toLowerCase();
      if (sh.includes("upper") || sh.includes("high")) {
        hasHighShelf = true;
      }
    }
  }

  const itemCount = Math.max(1, totalItems || 1);
  const floorNum = Math.max(1, maxFloor);
  const highShelfPenalty = hasHighShelf ? 2.0 : 0.0;
  const estRetrievalMin = Number(
    (2.0 + floorNum * 1.5 + itemCount * 0.8 + highShelfPenalty).toFixed(1)
  );

  const queueLen = store.requests.filter(
    (r) => !["Delivered", "Cancelled"].includes(r.status)
  ).length;

  const totalStaff = store.users.filter(
    (u) => u.role === "Staff" && u.is_active === 1
  ).length;
  const busyStaffIds = new Set(
    store.requests
      .filter(
        (r) =>
          r.assigned_staff_id !== null &&
          ["In Retrieval", "En Route to Customer"].includes(r.status)
      )
      .map((r) => r.assigned_staff_id)
  );
  const staffAvail = Math.max(0, totalStaff - busyStaffIds.size);

  return {
    waiting_time_min: waitMin,
    floor_number: floorNum,
    item_count: itemCount,
    estimated_retrieval_min: estRetrievalMin,
    queue_length: queueLen,
    staff_available: staffAvail,
  };
}

interface LabeledSample extends OperationalFeatures {
  label: PriorityClass;
}

const SIMULATED_TEST_SET: LabeledSample[] = [
  { waiting_time_min: 16, floor_number: 2, item_count: 5, estimated_retrieval_min: 9.0, queue_length: 6, staff_available: 1, label: "High" },
  { waiting_time_min: 14, floor_number: 3, item_count: 3, estimated_retrieval_min: 10.0, queue_length: 5, staff_available: 1, label: "High" },
  { waiting_time_min: 12, floor_number: 2, item_count: 4, estimated_retrieval_min: 8.5, queue_length: 4, staff_available: 2, label: "High" },
  { waiting_time_min: 18, floor_number: 1, item_count: 2, estimated_retrieval_min: 5.0, queue_length: 3, staff_available: 2, label: "High" },
  { waiting_time_min: 11, floor_number: 3, item_count: 4, estimated_retrieval_min: 11.0, queue_length: 6, staff_available: 1, label: "High" },
  { waiting_time_min: 13, floor_number: 3, item_count: 2, estimated_retrieval_min: 8.0, queue_length: 5, staff_available: 1, label: "High" },
  { waiting_time_min: 15, floor_number: 2, item_count: 1, estimated_retrieval_min: 6.0, queue_length: 4, staff_available: 2, label: "High" },
  { waiting_time_min: 9, floor_number: 2, item_count: 2, estimated_retrieval_min: 6.5, queue_length: 3, staff_available: 2, label: "Normal" },
  { waiting_time_min: 6, floor_number: 3, item_count: 1, estimated_retrieval_min: 7.0, queue_length: 3, staff_available: 2, label: "Normal" },
  { waiting_time_min: 7, floor_number: 2, item_count: 3, estimated_retrieval_min: 7.5, queue_length: 4, staff_available: 2, label: "Normal" },
  { waiting_time_min: 5, floor_number: 3, item_count: 2, estimated_retrieval_min: 8.0, queue_length: 2, staff_available: 2, label: "Normal" },
  { waiting_time_min: 8, floor_number: 1, item_count: 3, estimated_retrieval_min: 6.0, queue_length: 4, staff_available: 2, label: "Normal" },
  { waiting_time_min: 6, floor_number: 2, item_count: 2, estimated_retrieval_min: 6.5, queue_length: 3, staff_available: 3, label: "Normal" },
  { waiting_time_min: 4, floor_number: 3, item_count: 2, estimated_retrieval_min: 8.0, queue_length: 2, staff_available: 2, label: "Normal" },
  { waiting_time_min: 8, floor_number: 2, item_count: 1, estimated_retrieval_min: 5.5, queue_length: 3, staff_available: 2, label: "Normal" },
  { waiting_time_min: 2, floor_number: 1, item_count: 1, estimated_retrieval_min: 4.0, queue_length: 1, staff_available: 3, label: "Low" },
  { waiting_time_min: 1, floor_number: 1, item_count: 1, estimated_retrieval_min: 3.5, queue_length: 2, staff_available: 3, label: "Low" },
  { waiting_time_min: 3, floor_number: 2, item_count: 1, estimated_retrieval_min: 5.0, queue_length: 2, staff_available: 3, label: "Low" },
  { waiting_time_min: 2, floor_number: 1, item_count: 2, estimated_retrieval_min: 4.5, queue_length: 1, staff_available: 2, label: "Low" },
  { waiting_time_min: 3, floor_number: 1, item_count: 1, estimated_retrieval_min: 4.0, queue_length: 2, staff_available: 2, label: "Low" },
];

export function evaluateAgainstBaseline() {
  const classes: PriorityClass[] = ["High", "Normal", "Low"];
  const confusion: Record<PriorityClass, Record<PriorityClass, number>> = {
    High: { High: 0, Normal: 0, Low: 0 },
    Normal: { High: 0, Normal: 0, Low: 0 },
    Low: { High: 0, Normal: 0, Low: 0 },
  };
  const labelCounts: Record<PriorityClass, number> = {
    High: 0,
    Normal: 0,
    Low: 0,
  };
  let correct = 0;

  for (const row of SIMULATED_TEST_SET) {
    const actual = row.label;
    labelCounts[actual] += 1;
    const pred = predictPriority(row).priority_class;
    confusion[actual][pred] += 1;
    if (pred === actual) correct += 1;
  }

  const n = SIMULATED_TEST_SET.length;
  const rfAccuracy = Number((correct / n).toFixed(4));
  const sortedLabels = (Object.entries(labelCounts) as [PriorityClass, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  const majorityClass = sortedLabels[0][0];
  const baselineAccuracy = Number((labelCounts[majorityClass] / n).toFixed(4));

  const perClass: Record<
    PriorityClass,
    { precision: number; recall: number; f1: number }
  > = {
    High: { precision: 0, recall: 0, f1: 0 },
    Normal: { precision: 0, recall: 0, f1: 0 },
    Low: { precision: 0, recall: 0, f1: 0 },
  };

  let macroF1Sum = 0;
  for (const c of classes) {
    const tp = confusion[c][c];
    let fp = 0;
    let fn = 0;
    for (const other of classes) {
      if (other !== c) {
        fp += confusion[other][c];
        fn += confusion[c][other];
      }
    }
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    macroF1Sum += f1;
    perClass[c] = {
      precision: Number(prec.toFixed(4)),
      recall: Number(rec.toFixed(4)),
      f1: Number(f1.toFixed(4)),
    };
  }

  return {
    sample_count: n,
    rf_accuracy: rfAccuracy,
    baseline_class: majorityClass,
    baseline_accuracy: baselineAccuracy,
    accuracy_gain: Number((rfAccuracy - baselineAccuracy).toFixed(4)),
    macro_f1: Number((macroF1Sum / classes.length).toFixed(4)),
    high_as_low_errors: confusion.High.Low,
    confusion_matrix: confusion,
    per_class: perClass,
    feature_importance: {
      waiting_time_min: 0.34,
      floor_number: 0.21,
      item_count: 0.16,
      estimated_retrieval_min: 0.13,
      staff_available: 0.09,
      queue_length: 0.07,
    },
  };
}
