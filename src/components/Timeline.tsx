import React from "react";
import type { RequestStatusRecord } from "@/lib/repositories";

export function Timeline({
  allStatuses,
  currentStageOrder,
}: {
  allStatuses: RequestStatusRecord[];
  currentStageOrder: number;
}) {
  return (
    <ol className="sa-timeline" aria-label="Request progress stages">
      {allStatuses.map((stage) => {
        const order = stage.stage_order;
        let stateClass = "";
        if (order < currentStageOrder) stateClass = "is-done";
        else if (order === currentStageOrder) stateClass = "is-current";

        return (
          <li
            key={stage.id}
            className={`sa-timeline__step ${stateClass}`.trim()}
            aria-current={order === currentStageOrder ? "step" : undefined}
          >
            <span className="sa-timeline__circle" aria-hidden="true">
              {order < currentStageOrder ? "✓" : order}
            </span>
            <span className="sa-timeline__label">{stage.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
