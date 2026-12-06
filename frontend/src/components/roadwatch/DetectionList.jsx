import { motion } from "framer-motion";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import { formatConfidence } from "@/lib/roadwatch";

export default function DetectionList({ detections = [], heading = "Detected damage", emptyText }) {
  return (
    <div>
      <p className="text-sm font-semibold">{heading}</p>
      {detections.length ? (
        <ul className="mt-4 space-y-2">
          {detections.map((detection, index) => (
            <motion.li
              key={detection.id || index}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: Math.min(index * 0.06, 0.4) }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border/60 px-4 py-3"
            >
              <DamageBadge value={detection.type} fallback={detection.label} />
              <span className="text-sm text-muted-foreground">
                {formatConfidence(detection.confidence)
                  ? `Confidence ${formatConfidence(detection.confidence)}`
                  : "Confidence not returned"}
              </span>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {emptyText || "No detections were returned for this record."}
        </p>
      )}
    </div>
  );
}