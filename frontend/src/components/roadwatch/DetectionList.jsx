import { motion } from "framer-motion";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import { SEVERITY_COLORS } from "@/components/roadwatch/DetectionImage";
import { formatConfidence } from "@/lib/roadwatch";

/**
 * List of detections. With `activeIndex` / `onActiveChange` it is linked to DetectionImage:
 * hovering or focusing a row highlights that defect's box on the photo.
 */
export default function DetectionList({
  detections = [],
  heading = "Detected damage",
  emptyText,
  activeIndex = null,
  onActiveChange = null,
}) {
  const linked = typeof onActiveChange === "function";
  return (
    <div>
      <p className="text-sm font-semibold">{heading}</p>
      {linked && detections.some((d) => d.box) ? (
        <p className="mt-1 text-xs text-muted-foreground">Point at a defect to find it on the photo.</p>
      ) : null}
      {detections.length ? (
        <ul className="mt-4 space-y-2">
          {detections.map((detection, index) => {
            const isActive = linked && activeIndex === index;
            const color = SEVERITY_COLORS[detection.severity];
            return (
              <motion.li
                key={detection.id || index}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: Math.min(index * 0.06, 0.4) }}
                tabIndex={linked ? 0 : undefined}
                onMouseEnter={linked ? () => onActiveChange(index) : undefined}
                onMouseLeave={linked ? () => onActiveChange(null) : undefined}
                onFocus={linked ? () => onActiveChange(index) : undefined}
                onBlur={linked ? () => onActiveChange(null) : undefined}
                className={`relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[16px] border px-4 py-3 outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring ${
                  isActive ? "border-primary/50 bg-accent" : "border-border/60"
                } ${linked ? "cursor-default" : ""}`}
              >
                {color ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1 transition-all duration-200"
                    style={{ background: color, width: isActive ? 6 : 4 }}
                  />
                ) : null}
                <span className="flex items-center gap-2">
                  <DamageBadge value={detection.type} fallback={detection.label} />
                  {detection.severity ? (
                    <span className="text-xs capitalize text-muted-foreground">{detection.severity} severity</span>
                  ) : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatConfidence(detection.confidence)
                    ? `Confidence ${formatConfidence(detection.confidence)}`
                    : "Confidence not returned"}
                </span>
              </motion.li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {emptyText || "No detections were returned for this record."}
        </p>
      )}
    </div>
  );
}
