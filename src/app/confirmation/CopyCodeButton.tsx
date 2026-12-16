"use client";

import React from "react";
import { useAccessibility } from "@/components/AccessibilityProvider";

export function CopyCodeButton({ code }: { code: string }) {
  const { showToast } = useAccessibility();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied ${code} to clipboard`, "success");
    } catch {
      showToast(`Request code: ${code}`, "info");
    }
  }

  return (
    <button
      type="button"
      className="sa-btn sa-btn--outline sa-btn--sm"
      onClick={handleCopy}
    >
      Copy request code
    </button>
  );
}
