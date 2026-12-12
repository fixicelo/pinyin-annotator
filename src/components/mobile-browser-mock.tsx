import React, { useEffect, useRef, useState } from "react"
import iconUrl from "url:~/assets/icon.png"

import { t } from "~lib/i18n"

import { Pointer } from "./browser-mock"

/** A store listing the guide recommends alongside this extension. */
interface Promo {
  href: string
  icon: string
  label: string
}

interface MobileBrowserMockProps {
  /** Which Firefox for Android surface the step is about. */
  mode: "menu" | "extensions" | "popup"
  url: string
  href: string
  /** Tapping the window moves on to the next step. */
  onAdvance?: () => void
  promo?: Promo
  children: React.ReactNode
}

const Chevron: React.FC = () => (
  <svg
    className="phone-chevron"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true">
    <path d="m9 6 6 6-6 6" />
  </svg>
)

const Puzzle: React.FC = () => (
  <svg
    className="phone-menu-glyph"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true">
    <path d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v4h1.5a2.5 2.5 0 0 0 0 5H2v4a2 2 0 0 0 2 2h4v-1.5a2.5 2.5 0 0 1 5 0V22h4a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5Z" />
  </svg>
)

const MenuGlyph: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg
    className="phone-menu-glyph"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true">
    {children}
  </svg>
)

/**
 * The menu a Firefox for Android user opens to reach an extension. Only the
 * extension row is written out: the rest keep Firefox's own icons but no
 * labels, so the drawing does not invent a translation of its menu.
 */
const AndroidMenuSheet: React.FC = () => (
  <div className="phone-menu-sheet" aria-hidden="true">
    <div className="phone-menu-row">
      <MenuGlyph>
        <path d="M6 3.5h12v17l-6-4-6 4z" />
      </MenuGlyph>
      <span className="phone-menu-placeholder" style={{ width: "42%" }} />
    </div>
    <div className="phone-menu-row">
      <MenuGlyph>
        <circle cx="12" cy="12" r="8.2" />
        <path d="M12 7.5V12l3 2" />
      </MenuGlyph>
      <span className="phone-menu-placeholder" style={{ width: "54%" }} />
    </div>
    <div className="phone-menu-row">
      <MenuGlyph>
        <path d="M12 3.5v11" />
        <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
        <path d="M5 20h14" />
      </MenuGlyph>
      <span className="phone-menu-placeholder" style={{ width: "36%" }} />
    </div>
    <div className="phone-menu-sep" />
    <div className="phone-menu-row is-active">
      <Puzzle />
      <span className="phone-menu-label">{t("welcomeMenuExtensions")}</span>
      <Chevron />
    </div>
  </div>
)

/** The Extensions screen: this extension, then the sibling one being recommended. */
const AndroidExtensionsSheet: React.FC<{ promo?: Promo }> = ({ promo }) => (
  <div className="phone-sheet">
    <div className="phone-sheet-head">
      <span>{t("welcomeMenuExtensions")}</span>
      <span className="phone-sheet-manage">{t("welcomeManageExtensions")}</span>
    </div>
    <div className="phone-ext-row is-active">
      <img className="phone-ext-icon" src={iconUrl} alt="" />
      <span className="phone-ext-name">{t("welcomeBrand")}</span>
      <Chevron />
      <Pointer />
    </div>
    {promo && (
      <a
        className="phone-ext-row"
        href={promo.href}
        target="_blank"
        rel="noopener"
        aria-label={t("welcomePromoAria", promo.label)}>
        <img className="phone-ext-icon is-round" src={promo.icon} alt="" />
        <span className="phone-ext-name">{promo.label}</span>
        <svg
          className="phone-external"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true">
          <path d="M7 17 17 7" />
          <path d="M9 7h8v8" />
        </svg>
      </a>
    )}
  </div>
)

/**
 * A Firefox for Android window, for the steps that describe the phone browser.
 *
 * The desktop guide points at a puzzle piece and a pin; neither exists on the
 * phone, where an extension lives behind the menu's Extensions row. Drawing the
 * same decoration in both places would teach the wrong gesture.
 */
export const MobileBrowserMock: React.FC<MobileBrowserMockProps> = ({
  mode,
  url,
  href,
  onAdvance,
  promo,
  children
}) => {
  const mockRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const mock = mockRef.current
    if (!mock) {
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.2 }
    )
    observer.observe(mock)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={mockRef}
      className={`phone-mock${inView ? " in-view" : ""}`}
      data-phone={mode}
      data-advance={onAdvance ? "" : undefined}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) {
          return
        }
        onAdvance?.()
      }}>
      <div className="phone-statusbar" aria-hidden="true">
        <span>9:41</span>
        <span className="phone-status-icons">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M2 17.5h3v3H2zm5-3h3v6H7zm5-4h3v10h-3zm5-4h3v14h-3z" />
          </svg>
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 18.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Zm0-4.2c-1.8 0-3.4.7-4.6 1.9l1.7 1.7a4.1 4.1 0 0 1 5.8 0l1.7-1.7a6.5 6.5 0 0 0-4.6-1.9Zm0-4.4c-3 0-5.7 1.2-7.7 3.2l1.7 1.7A8.6 8.6 0 0 1 12 12.4c2.3 0 4.4.9 6 2.5l1.7-1.7a10.9 10.9 0 0 0-7.7-3.2Z" />
          </svg>
          <svg viewBox="0 0 24 24" fill="currentColor">
            <rect x="2" y="7" width="18" height="10" rx="2.4" opacity=".35" />
            <rect x="4" y="9" width="12" height="6" rx="1.2" />
            <path d="M21 10v4a2 2 0 0 0 0-4Z" />
          </svg>
        </span>
      </div>

      <div className="phone-toolbar" aria-hidden="true">
        <span className="phone-tab-count">2</span>
        <div className="phone-omnibox">
          <svg
            className="phone-lock"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true">
            <path d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5Zm-3 8V6a3 3 0 1 1 6 0v3H9Z" />
          </svg>
          <a
            className="address-text"
            href={href}
            target="_blank"
            rel="noopener"
            tabIndex={-1}>
            {url}
          </a>
        </div>
        <span
          className={`phone-menu-btn${mode === "menu" ? " is-target" : ""}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5" r="1.7" />
            <circle cx="12" cy="12" r="1.7" />
            <circle cx="12" cy="19" r="1.7" />
          </svg>
          {mode === "menu" && <Pointer />}
        </span>
      </div>

      <div className="phone-view">
        {children}
        {mode === "menu" && <AndroidMenuSheet />}
        {mode === "extensions" && <AndroidExtensionsSheet promo={promo} />}
      </div>
    </div>
  )
}
