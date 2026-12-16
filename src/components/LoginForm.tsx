"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./login.module.css";
import { useRouter } from "next/navigation";
import { useAccessibility } from "./AccessibilityProvider";

export function LoginForm({
  role,
  eyebrow,
  title,
  subtitle,
  usernameLabel,
  submitLabel,
}: {
  role: "Staff" | "Administrator";
  eyebrow: string;
  title: string;
  subtitle: string;
  usernameLabel: string;
  submitLabel: string;
}) {
  const router = useRouter();
  const { showToast } = useAccessibility();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setUsername("");
    setPassword("");
    setShowPassword(false);
    setError(null);
  }, [role]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      const data = await res.json();
      if (data.ok && data.redirect) {
        setUsername("");
        setPassword("");
        showToast(`Welcome, ${data.user?.full_name ?? username}!`, "success");
        router.push(data.redirect);
        router.refresh();
      } else {
        setError(data.message || "Invalid credentials.");
      }
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  const isAdmin = role === "Administrator";

  return (
    <main className={`sa-page-wrap sa-page-wrap--narrow ${styles.login}`} role="main">
      <div className={`${styles.roleBadge} ${isAdmin ? styles.adminBadge : styles.staffBadge}`}>
        {isAdmin ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        )}
        <span>{eyebrow}</span>
      </div>
      <h1 className="sa-title">{title}</h1>
      <p className="sa-subtitle" style={{ marginBottom: "1.25rem" }}>
        {subtitle}
      </p>

      {error && (
        <div className="sa-alert sa-alert--error" role="alert">
          {error}
        </div>
      )}

      <section className={`sa-card ${isAdmin ? styles.adminCard : styles.staffCard}`}>
        <form onSubmit={handleSubmit} autoComplete="off" style={{ display: "grid", gap: "1rem" }}>
          <div className="sa-field">
            <label className="sa-label" htmlFor="username">
              {usernameLabel}
            </label>
            <input
              className="sa-input"
              id="username"
              name="username"
              type="text"
              required
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="password">
              Password
            </label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <input
                className="sa-input"
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ paddingRight: "2.75rem", width: "100%" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
                style={{
                  position: "absolute",
                  right: "0.5rem",
                  background: "transparent",
                  border: 0,
                  cursor: "pointer",
                  padding: "0.35rem",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--sa-text-muted)",
                }}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button type="submit" className={`sa-btn ${isAdmin ? "sa-btn--yellow" : "sa-btn--green"}`} disabled={loading}>
              {loading ? "Signing in..." : submitLabel}
            </button>
            <Link href="/" className="sa-btn sa-btn--outline">
              Back to Kiosk
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
