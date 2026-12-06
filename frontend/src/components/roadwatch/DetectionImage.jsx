import { useState } from "react";
import { motion } from "framer-motion";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";
import { damageLabel } from "@/lib/roadwatch";

// Box colour follows severity (set by backend/scoring.py), so the photo itself shows what matters.
export const SEVERITY_COLORS = { high: "#ef4444", medium: "#f97316", low: "#eab308" };
const DEFAULT_COLOR = "#f3ead0";

function boxStyle(box, natural) {
  if (!box) return null;
  let { x, y, w, h } = box;
  if (box.unit === "pixel") {
    if (!natural || !natural.width || !natural.height) return null;
    x /= natural.width;
    y /= natural.height;
    w /= natural.width;
    h /= natural.height;
  }
  const clamp = (value) => Math.max(0, Math.min(1, value));
  return {
    left: `${clamp(x) * 100}%`,
    top: `${clamp(y) * 100}%`,
    width: `${clamp(w) * 100}%`,
    height: `${clamp(h) * 100}%`,
  };
}

/**
 * Photo with detection boxes.
 * Pass `activeIndex` / `onActiveChange` to link the boxes with a list: hovering or focusing a
 * box (or its list row) highlights it and dims the rest. Indexes refer to `detections`.
 */
export default function DetectionImage({
  imageUrl,
  detections = [],
  showBoxes = true,
  alt = "Road image",
  naturalSize = null,
  className = "",
  activeIndex = null,
  onActiveChange = null,
}) {
  const [natural, setNatural] = useState(naturalSize);
  const linked = typeof onActiveChange === "function";
  const hasActive = activeIndex !== null && activeIndex !== undefined;

  if (!imageUrl) {
    return (
      <div className={`flex aspect-[4/3] items-center justify-center rounded-[24px] bg-muted text-muted-foreground/60 ${className}`}>
        <EmptyRoad className="h-16 w-32" />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-[24px] bg-muted ${className}`}>
      <img
        src={imageUrl}
        alt={alt}
        onLoad={(event) =>
          setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
        }
        className="h-full w-full object-contain"
      />
      {/* Dim the photo slightly while one defect is in focus, so its box stands out. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-300 ${hasActive ? "opacity-25" : "opacity-0"}`}
      />
      {showBoxes &&
        detections.map((detection, index) => {
          if (!detection.box) return null;
          const style = boxStyle(detection.box, natural);
          if (!style) return null;
          const color = SEVERITY_COLORS[detection.severity] || DEFAULT_COLOR;
          const isActive = hasActive && activeIndex === index;
          const dimmed = hasActive && !isActive;
          const label = damageLabel(detection.type, detection.label);
          return (
            <motion.span
              key={detection.id || index}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: dimmed ? 0.3 : 1, scale: isActive ? 1.02 : 1 }}
              transition={{ duration: 0.3, delay: hasActive ? 0 : Math.min(index * 0.08, 0.5), ease: [0.22, 1, 0.36, 1] }}
              style={{
                ...style,
                borderColor: color,
                boxShadow: isActive ? `0 0 0 3px ${color}55, 0 0 24px ${color}88` : "none",
                zIndex: isActive ? 2 : 1,
              }}
              className={`absolute rounded-[8px] border-2 outline-none ${linked ? "cursor-pointer" : ""}`}
              tabIndex={linked ? 0 : undefined}
              role={linked ? "button" : undefined}
              aria-label={linked ? `${label}${detection.severity ? `, ${detection.severity} severity` : ""}` : undefined}
              onMouseEnter={linked ? () => onActiveChange(index) : undefined}
              onMouseLeave={linked ? () => onActiveChange(null) : undefined}
              onFocus={linked ? () => onActiveChange(index) : undefined}
              onBlur={linked ? () => onActiveChange(null) : undefined}
            >
              <span
                className={`absolute -top-6 left-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition-opacity duration-200 ${
                  dimmed ? "opacity-0" : "opacity-100"
                }`}
                style={{
                  background: color === DEFAULT_COLOR ? "hsl(var(--primary))" : color,
                  color: detection.severity === "low" ? "#2b2300" : "#fff",   // keep text readable on yellow
                }}
              >
                {label}
                {isActive && typeof detection.confidence === "number" ? ` · ${Math.round(detection.confidence * 100)}%` : ""}
              </span>
            </motion.span>
          );
        })}
    </div>
  );
}
