"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { AccessibilityPrefs } from "@/lib/session";

interface ToastItem {
  id: number;
  message: string;
  type: "info" | "success" | "error";
}

interface ConfirmOptions {
  title: string;
  message: string;
  onConfirm: () => void;
}

interface AccessibilityContextValue extends AccessibilityPrefs {
  basketCount: number;
  setBasketCount: (count: number) => void;
  toggleTextSize: () => void;
  toggleContrast: () => void;
  toggleColorblind: () => void;
  toggleTts: () => void;
  showToast: (message: string, type?: "info" | "success" | "error") => void;
  confirmAction: (opts: ConfirmOptions) => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

export function useAccessibility() {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) {
    throw new Error("useAccessibility must be used inside AccessibilityProvider");
  }
  return ctx;
}

function normalizeSpeechText(text: string): string {
  return String(text || "")
    .replace(/₱\s?([\d,]+(?:\.\d{2})?)/g, "$1 pesos")
    .replace(/\s+/g, " ")
    .trim();
}

function speakText(text: string, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = normalizeSpeechText(text);
  if (!clean) {
    onEnd?.();
    return;
  }
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "en-US";
  utter.rate = 0.98;
  utter.onend = () => onEnd?.();
  utter.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utter);
}

function describeElementForTts(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  const aria = el.getAttribute("aria-label");
  if (aria) {
    if (tag === "a") return `${aria}. Link.`;
    if (tag === "button") return `${aria}. Button.`;
    return aria;
  }

  const card = el.closest(".sa-product-card");
  if (card && (tag === "a" || tag === "button")) {
    const titleEl = card.querySelector(".sa-product-card__title");
    const priceEl = card.querySelector(".sa-product-card__price");
    const locEl = card.querySelector(".sa-product-card__loc");
    const badgeEl = card.querySelector(".sa-status-badge");
    const parts: string[] = [];
    if (tag === "button") {
      parts.push(el.textContent?.trim() || "Button");
    }
    if (titleEl) parts.push(titleEl.textContent?.trim() || "");
    if (badgeEl) parts.push(badgeEl.textContent?.trim() || "");
    if (priceEl) parts.push(priceEl.textContent?.trim() || "");
    if (locEl) parts.push(locEl.textContent?.trim() || "");
    if (parts.length > 0) return parts.join(". ");
  }

  if (tag === "input" || tag === "select" || tag === "textarea") {
    const id = el.getAttribute("id");
    const lbl = id ? document.querySelector(`label[for="${id}"]`) : null;
    const labelText = lbl
      ? lbl.textContent?.trim() || ""
      : el.getAttribute("placeholder") || el.getAttribute("name") || "Input field";
    if (tag === "select") {
      const sel = el as HTMLSelectElement;
      const opt = sel.options[sel.selectedIndex]?.text || "";
      return `${labelText}. Selected: ${opt}`;
    }
    return labelText;
  }

  const txt = (el.innerText || el.textContent || "").trim();
  return txt || (tag === "a" ? "Link" : "Button");
}

export function AccessibilityProvider({
  initialPrefs,
  initialBasketCount,
  children,
}: {
  initialPrefs: AccessibilityPrefs;
  initialBasketCount: number;
  children: React.ReactNode;
}) {
  const [textSize, setTextSize] = useState<"normal" | "large">(initialPrefs.textSize);
  const [highContrast, setHighContrast] = useState<boolean>(initialPrefs.highContrast);
  const [colorblindMode, setColorblindMode] = useState<boolean>(initialPrefs.colorblindMode);
  const [ttsMode, setTtsMode] = useState<boolean>(initialPrefs.ttsMode);
  const [basketCount, setBasketCount] = useState<number>(initialBasketCount);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);

  const armedElRef = useRef<HTMLElement | null>(null);
  const armedTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);

  const showToast = useCallback(
    (message: string, type: "info" | "success" | "error" = "info") => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Sync HTML attributes & localStorage
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-text-size", textSize);
    root.setAttribute("data-contrast", highContrast ? "high" : "normal");
    root.setAttribute("data-colorblind", colorblindMode ? "on" : "off");
    root.setAttribute("data-tts", ttsMode ? "on" : "off");
    try {
      localStorage.setItem("sa_text_size", textSize);
      localStorage.setItem("sa_contrast", highContrast ? "high" : "normal");
      localStorage.setItem("sa_colorblind", colorblindMode ? "on" : "off");
      localStorage.setItem("sa_tts", ttsMode ? "on" : "off");
    } catch {
      // ignore storage errors
    }
  }, [textSize, highContrast, colorblindMode, ttsMode]);

  const persistPref = useCallback(async (setting: string, value: string) => {
    try {
      await fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setting, value }),
      });
    } catch {
      // ignore network error
    }
  }, []);

  const toggleTextSize = useCallback(() => {
    setTextSize((prev) => {
      const next = prev === "large" ? "normal" : "large";
      void persistPref("text_size", next);
      showToast(next === "large" ? "Large text enabled" : "Normal text enabled");
      return next;
    });
  }, [persistPref, showToast]);

  const toggleContrast = useCallback(() => {
    setHighContrast((prev) => {
      const next = !prev;
      void persistPref("high_contrast", next ? "1" : "0");
      showToast(next ? "Higher contrast enabled" : "Standard contrast enabled");
      return next;
    });
  }, [persistPref, showToast]);

  const toggleColorblind = useCallback(() => {
    setColorblindMode((prev) => {
      const next = !prev;
      void persistPref("colorblind", next ? "1" : "0");
      showToast(
        next
          ? "Colorblind-safe palette enabled (Okabe-Ito)"
          : "Standard palette enabled"
      );
      return next;
    });
  }, [persistPref, showToast]);

  const toggleTts = useCallback(() => {
    setTtsMode((prev) => {
      const next = !prev;
      void persistPref("tts", next ? "1" : "0");
      if (next) {
        speakText(
          "Text to speech mode enabled. Tap any button or item once to hear it, and tap twice to open."
        );
        showToast("TTS On — tap once to hear, twice to activate", "success");
      } else {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        showToast("TTS Off");
      }
      return next;
    });
  }, [persistPref, showToast]);

  // TalkBack-style TTS click interceptor
  useEffect(() => {
    if (!ttsMode) {
      if (armedElRef.current) {
        armedElRef.current.classList.remove("sa-tts-focused");
        armedElRef.current = null;
      }
      return;
    }

    const clearArmed = () => {
      if (armedElRef.current) {
        armedElRef.current.classList.remove("sa-tts-focused");
        armedElRef.current = null;
      }
      if (armedTimerRef.current !== null) {
        window.clearTimeout(armedTimerRef.current);
        armedTimerRef.current = null;
      }
    };

    const onClick = (ev: MouseEvent) => {
      const target = (ev.target as HTMLElement | null)?.closest(
        "a, button, input, select, textarea, .sa-card, .sa-kpi-card, .sa-alert"
      ) as HTMLElement | null;
      if (!target) return;

      if (target.hasAttribute("data-toggle-tts")) {
        clearArmed();
        return;
      }

      const isInteractive = ["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(
        target.tagName
      );
      if (isInteractive) {
        if (armedElRef.current === target) {
          clearArmed();
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        clearArmed();
        armedElRef.current = target;
        target.classList.add("sa-tts-focused");
        speakText(`${describeElementForTts(target)}. Tap again to activate.`);
        armedTimerRef.current = window.setTimeout(clearArmed, 4000);
      } else {
        clearArmed();
        speakText(describeElementForTts(target));
      }
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearArmed();
    };
  }, [ttsMode]);

  const confirmAction = useCallback((opts: ConfirmOptions) => {
    setConfirmState(opts);
  }, []);

  return (
    <AccessibilityContext.Provider
      value={{
        textSize,
        highContrast,
        colorblindMode,
        ttsMode,
        basketCount,
        setBasketCount,
        toggleTextSize,
        toggleContrast,
        toggleColorblind,
        toggleTts,
        showToast,
        confirmAction,
      }}
    >
      {children}

      <div className="sa-toast-region" aria-live="polite" aria-atomic="true">
        {toasts.map((t) => (
          <div key={t.id} className={`sa-toast sa-toast--${t.type}`}>
            {t.message}
          </div>
        ))}
      </div>

      {confirmState && (
        <div
          className="sa-modal-backdrop is-open"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sa-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmState(null);
          }}
        >
          <div className="sa-modal">
            <h2 id="sa-confirm-title" className="sa-modal__title">
              {confirmState.title}
            </h2>
            <p className="sa-modal__desc">{confirmState.message}</p>
            <div className="sa-modal__actions">
              <button
                type="button"
                className="sa-btn sa-btn--outline sa-btn--sm"
                onClick={() => setConfirmState(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sa-btn sa-btn--danger-outline sa-btn--sm"
                onClick={() => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  fn();
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </AccessibilityContext.Provider>
  );
}
