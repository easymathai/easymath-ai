"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import BrandLogo from "../brand-logo";
import { isSignedIn } from "@/lib/learn-client";

const NAV = [
  { href: "/", icon: "✨", label: "Solve" },
  { href: "/learn", icon: "📚", label: "Syllabus", active: true },
  { href: "/#practice", icon: "📝", label: "Practice" },
  { href: "/#workspace", icon: "🕘", label: "History" },
  { href: "/#progress", icon: "📈", label: "Progress" },
];

export default function LearnShell({ children }: { children: ReactNode }) {
  const [darkMode, setDarkMode] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    // Read the saved theme after mount (localStorage is not available during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDarkMode(localStorage.getItem("easymath-theme") === "dark");
    void isSignedIn().then(setSignedIn);
  }, []);

  function toggleTheme() {
    setDarkMode((value) => {
      const next = !value;
      localStorage.setItem("easymath-theme", next ? "dark" : "light");
      return next;
    });
  }

  return (
    <div className={"lr-root" + (darkMode ? " is-dark" : "")}>
      <div className="lr-shell">
        {navOpen && (
          <button type="button" aria-label="Close menu" className="lr-backdrop" onClick={() => setNavOpen(false)} />
        )}
        <aside id="lr-nav" className={"lr-side" + (navOpen ? " is-open" : "")} aria-label="Main">
          <Link href="/" className="lr-side-logo" aria-label="EasyMath Ai home">
            <BrandLogo variant={darkMode ? "dark" : "light"} size="sm" />
          </Link>
          <nav className="lr-nav">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={"lr-link" + (item.active ? " is-active" : "")}
                aria-current={item.active ? "page" : undefined}
                onClick={() => setNavOpen(false)}
              >
                <span className="lr-icon" aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            ))}
            <div className="lr-divider" />
            <Link href="/#plans" className="lr-link is-small">
              <span className="lr-icon" aria-hidden="true">💎</span>
              <span>Plans</span>
            </Link>
            <Link href="/support" className="lr-link is-small">
              <span className="lr-icon" aria-hidden="true">💬</span>
              <span>Support</span>
            </Link>
          </nav>
          <div className="lr-side-bottom">
            {signedIn ? (
              <Link href="/#progress" className="lr-btn lr-btn-ghost lr-btn-sm">📈 My progress</Link>
            ) : (
              <Link href="/?auth=login" className="lr-btn lr-btn-ghost lr-btn-sm">→ Log in to save progress</Link>
            )}
            <div className="lr-side-row">
              <button
                type="button"
                className="lr-icon-btn"
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                onClick={toggleTheme}
              >
                {darkMode ? "☀️" : "🌙"}
              </button>
              <span className="lr-credit">
                <Image src="/branding/zayir-ai-logo-purple-dark.png" alt="zayir.ai" width={18} height={18} style={{ borderRadius: 4 }} />
                by zayir.ai
              </span>
            </div>
          </div>
        </aside>
        <div className="lr-main">
          <div className="lr-topbar">
            <button
              type="button"
              className="lr-icon-btn"
              aria-label={navOpen ? "Close menu" : "Open menu"}
              aria-expanded={navOpen}
              aria-controls="lr-nav"
              onClick={() => setNavOpen((open) => !open)}
            >
              ☰
            </button>
            <BrandLogo variant={darkMode ? "dark" : "light"} size="sm" />
            <button
              type="button"
              className="lr-icon-btn"
              style={{ marginLeft: "auto" }}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              onClick={toggleTheme}
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
