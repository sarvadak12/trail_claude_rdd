import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Bell } from "lucide-react";
import { formatDateTime } from "@/lib/roadwatch";

export default function NotificationList({ notifications = [], className = "" }) {
  return (
    <ul className={`space-y-3 ${className}`}>
      {notifications.map((item, index) => (
        <motion.li
          key={item.id || index}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.3) }}
          className={`flex gap-4 rounded-[24px] border bg-card px-5 py-4 text-card-foreground ${
            item.read === false ? "border-primary/40" : "border-border/60"
          }`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-semibold">{item.title}</p>
              {formatDateTime(item.createdAt) ? (
                <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
              ) : null}
              {item.read === false ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                  Unread
                </span>
              ) : null}
            </div>
            {item.message ? (
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.message}</p>
            ) : null}
            {item.link ? (
              item.link.startsWith("/") ? (
                <Link to={item.link} className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">
                  Open
                </Link>
              ) : (
                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-sm font-semibold text-primary hover:underline"
                >
                  Open
                </a>
              )
            ) : null}
          </div>
        </motion.li>
      ))}
    </ul>
  );
}