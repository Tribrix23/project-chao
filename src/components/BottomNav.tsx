"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccessibility } from "./AccessibilityProvider";

export function BottomNav({
  backHref = "/",
  activeRequestsCount,
}: {
  backHref?: string;
  activeRequestsCount: number;
}) {
  const pathname = usePathname();
  const {
    textSize,
    highContrast,
    colorblindMode,
    ttsMode,
    toggleTextSize,
    toggleContrast,
    toggleColorblind,
    toggleTts,
  } = useAccessibility();

  return (
    <nav
      className="sa-bottom-nav"
      aria-label="Kiosk navigation and accessibility controls"
    >
      <div className="sa-bottom-nav__inner">
        <Link href={backHref} className="sa-bottom-nav__item" aria-label="Go back">
          <span aria-hidden="true">&larr;</span>
          <span>Back</span>
        </Link>

        <Link
          href="/help"
          className={`sa-bottom-nav__item${pathname === "/help" ? " is-active" : ""}`}
        >
          <span aria-hidden="true">?</span>
          <span>Help</span>
        </Link>

        <Link
          href="/active-requests"
          className={`sa-bottom-nav__item${
            pathname === "/active-requests" ? " is-active" : ""
          }`}
        >
          <span aria-hidden="true">&#128337;</span>
          <span>Active requests ({activeRequestsCount})</span>
        </Link>

        <button
          type="button"
          className={`sa-bottom-nav__item${textSize === "large" ? " is-active" : ""}`}
          data-toggle-text-size
          aria-pressed={textSize === "large"}
          onClick={toggleTextSize}
        >
          Text: {textSize === "large" ? "Large" : "Normal"}
        </button>

        <button
          type="button"
          className={`sa-bottom-nav__item${highContrast ? " is-active" : ""}`}
          data-toggle-contrast
          aria-pressed={highContrast}
          onClick={toggleContrast}
        >
          Higher contrast: {highContrast ? "On" : "Off"}
        </button>

        <button
          type="button"
          className={`sa-bottom-nav__item${colorblindMode ? " is-active" : ""}`}
          data-toggle-colorblind
          aria-pressed={colorblindMode}
          onClick={toggleColorblind}
        >
          Colorblind: {colorblindMode ? "On" : "Off"}
        </button>

        <button
          type="button"
          className={`sa-bottom-nav__item${ttsMode ? " is-active" : ""}`}
          data-toggle-tts
          aria-pressed={ttsMode}
          title="When On: first tap reads aloud, second tap activates"
          onClick={toggleTts}
        >
          &#128266; TTS: {ttsMode ? "On" : "Off"}
        </button>
      </div>
    </nav>
  );
}
