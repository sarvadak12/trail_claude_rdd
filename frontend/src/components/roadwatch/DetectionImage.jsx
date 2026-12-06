import { useState } from "react";
import { motion } from "framer-motion";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";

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

export default function DetectionImage({ imageUrl, detections = [], showBoxes = true, alt = "Road image", naturalSize = null, className = "" }) {
  const [natural, setNatural] = useState(naturalSize);
  const boxes = showBoxes ? detections.filter((detection) => detection.box) : [];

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
      {boxes.map((detection, index) => {
        const style = boxStyle(detection.box, natural);
        if (!style) return null;
        return (
          <motion.span
            key={detection.id || index}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: Math.min(index * 0.08, 0.5), ease: [0.22, 1, 0.36, 1] }}
            style={style}
            className="absolute rounded-[8px] border-2 border-primary-foreground/90"
          >
            <span className="absolute -top-6 left-0 whitespace-nowrap rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
              {detection.label || "Damage"}
            </span>
          </motion.span>
        );
      })}
    </div>
  );
}