import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * GlassSelect — custom accessible dropdown with glassmorphism styling.
 * Drop-in replacement for <select> on the PageHero dark background.
 *
 * FIX: the option list is now rendered in a portal on document.body with
 * position: fixed. Previously it was position: absolute inside PageHero,
 * whose root has `overflow-hidden`, so every option below the hero's
 * bottom edge was clipped (damage types, statuses, roads, periods).
 *
 * Props:
 *   value, onChange, options [{value,label}], placeholder, aria-label, className
 */
export default function GlassSelect({
  value,
  onChange,
  options = [],
  placeholder = "Select…",
  "aria-label": ariaLabel,
  className = "",
  glass = false,          // frosted-glass option list (Reports page)
  triggerClassName,       // replaces the trigger's look, to match a page's existing fields
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0, maxH: 320, up: false });
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const listRef = useRef(null);

  /* Measure trigger and place the panel (flip upward if no room below) */
  const place = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 8;
    const margin = 12;
    const below = window.innerHeight - r.bottom - gap - margin;
    const above = r.top - gap - margin;
    const up = below < 200 && above > below;
    setPos({
      left: r.left,
      width: r.width,
      up,
      top: up ? r.top - gap : r.bottom + gap,
      maxH: Math.max(140, Math.min(320, up ? above : below)),
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  /* Keep panel attached while scrolling / resizing */
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  /* Close when clicking outside trigger AND portal panel */
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (wrapRef.current?.contains(e.target)) return;
      if (listRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, [open]);

  const all = [{ value: "", label: placeholder }, ...options];

  const handleKeyDown = (e) => {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((o) => !o); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const idx = Math.max(0, all.findIndex((o) => o.value === value));
      const next = e.key === "ArrowDown"
        ? all[Math.min(idx + 1, all.length - 1)]
        : all[Math.max(idx - 1, 0)];
      onChange(next.value);
    }
  };

  const selected = options.find((o) => o.value === value);
  const displayLabel = selected?.label ?? placeholder;

  const panel = (
    <AnimatePresence>
      {open && (
        <motion.ul
          ref={listRef}
          role="listbox"
          aria-label={ariaLabel}
          initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.97 }}
          transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "fixed",
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxH,
            ...(pos.up
              ? { bottom: window.innerHeight - pos.top }
              : { top: pos.top }),
            zIndex: 9999,
            /* Frosted glass: a dark green tint keeps white text readable even over the
               light page below the hero; the blur does the rest. */
            ...(glass
              ? {
                  background: "linear-gradient(160deg, hsla(151, 30%, 18%, .62), hsla(151, 32%, 10%, .72))",
                  backdropFilter: "blur(22px) saturate(160%)",
                  WebkitBackdropFilter: "blur(22px) saturate(160%)",
                }
              : { background: "hsl(151, 32%, 12%)" }),
          }}
          className={(glass
            ? ["overflow-y-auto overscroll-contain rounded-2xl p-1.5", "border border-white/20",
               "shadow-[0_18px_48px_-12px_rgba(0,0,0,.6),inset_0_1px_0_rgba(255,255,255,.18)]"]
            : ["overflow-y-auto overscroll-contain rounded-2xl py-1.5", "border border-white/20",
               "shadow-[0_8px_32px_rgba(0,0,0,.55),inset_0_0_0_1px_rgba(255,255,255,.08)]"]
          ).join(" ")}
        >
          {all.map((opt) => (
            <GlassOption
              key={opt.value === "" ? "__all__" : opt.value}
              label={opt.label}
              isSelected={opt.value === value}
              glass={glass}
              onClick={() => { onChange(opt.value); setOpen(false); btnRef.current?.focus(); }}
            />
          ))}
        </motion.ul>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={triggerClassName ? `flex w-full items-center justify-between gap-2 ${triggerClassName}` : [
          "flex w-full items-center justify-between gap-2",
          "rounded-full border border-white/25 bg-white/10 backdrop-blur-md",
          "px-5 py-3 text-sm text-white",
          "transition-all duration-200",
          "hover:border-white/40 hover:bg-white/15",
          "focus:outline-none focus:ring-2 focus:ring-white/30",
          open ? "border-white/40 bg-white/15 ring-2 ring-white/30" : "",
        ].join(" ")}
      >
        <span className={triggerClassName ? "" : value ? "text-white" : "text-white/60"}>{displayLabel}</span>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 ${triggerClassName ? "opacity-60" : "text-white/60"} transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {typeof document !== "undefined" ? createPortal(panel, document.body) : null}
    </div>
  );
}

function GlassOption({ label, isSelected, onClick, glass }) {
  return (
    <li
      role="option"
      aria-selected={isSelected}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick()}
      tabIndex={0}
      className={[
        "flex cursor-pointer items-center justify-between text-sm transition-colors duration-150 outline-none",
        glass ? "rounded-xl px-4 py-2.5" : "px-5 py-2.5",
        isSelected
          ? (glass ? "bg-white/20 text-white font-medium shadow-[inset_0_1px_0_rgba(255,255,255,.15)]" : "bg-white/15 text-white font-medium")
          : (glass ? "text-white/85 hover:bg-white/10 hover:text-white focus:bg-white/10" : "text-white/80 hover:bg-white/10 hover:text-white focus:bg-white/10"),
      ].join(" ")}
    >
      {label}
      {isSelected && <Check className="h-3.5 w-3.5 flex-shrink-0 text-secondary" aria-hidden="true" />}
    </li>
  );
}
