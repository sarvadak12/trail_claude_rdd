import { RefreshCw } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import NotificationList from "@/components/roadwatch/NotificationList";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getNotifications } from "@/services/api";

export default function Notifications() {
  const { status, data, error, reload } = useApi(() => getNotifications(), []);
  const notifications = data || [];

  return (
    <PageShell>
      <PageIntro
        label="Notifications"
        title="What's happening on your roads."
        description="Every notification here comes from your RoadWatch backend."
        actions={
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-2 rounded-full border border-border px-6 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        }
      />

      <div className="mt-10">
        {notifications.length ? (
          <NotificationList notifications={notifications} />
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No notifications yet."
            emptyText="Updates about your reports and detections appear here as they are created."
          />
        )}
      </div>
    </PageShell>
  );
}