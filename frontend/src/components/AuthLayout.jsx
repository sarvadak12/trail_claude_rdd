import React from "react";
import { motion } from "framer-motion";
import AuthVideoPanel from "@/components/auth/AuthVideoPanel";

/**
 * AuthLayout
 * Left side  → clean form card (same design as before)
 * Right side → full-height video panel with dynamic text
 *
 * @param {string}    mode    "login" | "register"  — controls video-side copy
 * @param {ReactNode} icon    lucide icon for the card header
 * @param {string}    title
 * @param {string}    subtitle
 * @param {ReactNode} footer
 * @param {ReactNode} children
 */
export default function AuthLayout({ mode = "login", icon: Icon, title, subtitle, footer, children }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* grid: form on left, video on right (on desktop) */}
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">

        {/* ── left: form ── */}
        <div className="flex items-center justify-center px-5 py-10 sm:px-8 lg:px-12 lg:py-16">
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md"
          >
            {/* Mobile-only logo — hidden on desktop because the video panel has it */}
            <div className="mb-6 flex items-center gap-2 lg:hidden">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
              </span>
              <span className="text-base font-semibold tracking-[-0.02em]">RoadWatch</span>
            </div>

            <div className="relative rounded-[28px] border border-border bg-card p-6 shadow-[0_34px_80px_-52px_hsl(var(--foreground)/0.55)] sm:p-8">
              <header className="mb-7 flex items-start gap-4">
                {Icon ? (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                ) : null}
                <div>
                  <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
                  {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
                </div>
              </header>

              {children}

              {footer ? <p className="mt-7 text-center text-sm text-muted-foreground">{footer}</p> : null}
            </div>
          </motion.div>
        </div>

        {/* ── right: video panel ── */}
        <AuthVideoPanel mode={mode} />
      </div>
    </div>
  );
}
