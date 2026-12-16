import React from "react";

export function CategoryIcon({ slug }: { slug: string }) {
  switch (slug) {
    case "pantry":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 14h16v24a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4V14Z" />
          <path d="M18 14v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" />
          <path d="M16 24h16" />
        </svg>
      );
    case "household":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 10h8v6l6 6v16a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4V22l6-6v-6Z" />
          <path d="M24 25c2.2 2.4 3.5 4.3 3.5 6a3.5 3.5 0 1 1-7 0c0-1.7 1.3-3.6 3.5-6Z" />
        </svg>
      );
    case "appliances":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="13" y="10" width="22" height="28" rx="4" />
          <circle cx="24" cy="20" r="3" />
          <path d="M18 30h12" />
          <path d="M19 38v2M29 38v2" />
        </svg>
      );
    case "hardware":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 38V12M32 38V12M16 18h16M16 25h16M16 32h16" />
        </svg>
      );
    case "baby-care":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="24" cy="24" r="12" />
          <path d="M19 22h.01M29 22h.01" />
          <path d="M20 28c1.2 1.5 2.6 2 4 2s2.8-.5 4-2" />
        </svg>
      );
    case "toys":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="12" y="20" width="11" height="11" rx="2" />
          <rect x="25" y="20" width="11" height="11" rx="2" />
          <rect x="18.5" y="10" width="11" height="10" rx="2" />
        </svg>
      );
    case "health-personal-care":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="11" y="13" width="26" height="22" rx="4" />
          <path d="M24 19v10M19 24h10" />
        </svg>
      );
    case "garden-outdoor":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M24 38V22" />
          <path d="M24 26c-7 0-11-4-11-11 7 0 11 4 11 11Z" />
          <path d="M24 22c0-7 4-11 11-11 0 7-4 11-11 11Z" />
        </svg>
      );
    case "pet-care":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="17" cy="18" r="2.5" />
          <circle cx="24" cy="15" r="2.5" />
          <circle cx="31" cy="18" r="2.5" />
          <path d="M16 30c0-4 3.5-7 8-7s8 3 8 7c0 3-2.5 5-5 5h-6c-2.5 0-5-2-5-5Z" />
        </svg>
      );
    case "office-school":
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 10h14l6 6v22H14V10Z" />
          <path d="M28 10v6h6M19 23h10M19 29h10" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="12" y="12" width="24" height="24" rx="4" />
          <path d="M12 20h24" />
        </svg>
      );
  }
}
