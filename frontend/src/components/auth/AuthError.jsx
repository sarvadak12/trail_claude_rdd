import { motion } from "framer-motion";
import { AlertCircle } from "lucide-react";

export default function AuthError({ message }) {
  if (!message) return null;

  return (
    <motion.div
      key={message}
      role="alert"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0, x: [0, -7, 7, -4, 4, 0] }}
      transition={{ duration: 0.5, ease: "easeInOut" }}
      className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </motion.div>
  );
}