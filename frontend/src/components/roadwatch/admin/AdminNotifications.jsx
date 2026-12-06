import { RefreshCw } from "lucide-react";
import NotificationList from "@/components/roadwatch/NotificationList";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getNotifications } from "@/services/api";

export default function AdminNotifications() {
  const { status, data, error, reload } = useApi(() => getNotifications(), []);
  const notifications = data || [];

  return (
    <div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="mt-6">
        {status === "success" && notifications.length ? (
          <NotificationList notifications={notifications} />
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No notifications have been sent yet."
            emptyText="Platform notifications appear here as your backend creates them."
          />
        )}
      </div>
    </div>
  );
}