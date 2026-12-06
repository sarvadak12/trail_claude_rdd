import { motion } from "framer-motion";
import { Check } from "lucide-react";

export default function AuthSuccess({ show, label = "Signed in. Taking you in…" }) {
  if (!show) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      role="status"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-[28px] bg-card/95 backdrop-blur-sm"
    >
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Check className="h-6 w-6" aria-hidden="true" />
      </motion.span>
      <p className="text-sm font-medium text-foreground">{label}</p>
    </motion.div>
  );
}