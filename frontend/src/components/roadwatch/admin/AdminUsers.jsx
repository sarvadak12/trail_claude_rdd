import { RefreshCw } from "lucide-react";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getUsers } from "@/services/api";
import { formatDate, formatNumber } from "@/lib/roadwatch";

export default function AdminUsers() {
  const { status, data, error, reload } = useApi(() => getUsers(), []);
  const users = data || [];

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
        {status === "success" && users.length ? (
          <ul className="space-y-3">
            {users.map((user, index) => (
              <li
                key={user.id || index}
                className="flex flex-wrap items-center gap-4 rounded-[24px] border border-border/60 bg-card px-5 py-4 text-card-foreground"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {(user.name || user.email || "?").trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-40 font-semibold">{user.name || "Unnamed user"}</span>
                <span className="min-w-48 text-sm text-muted-foreground">{user.email || "Email not returned"}</span>
                <span className="text-sm text-muted-foreground">{user.role || "Role not returned"}</span>
                <span className="text-sm text-muted-foreground">{user.status || "Status not returned"}</span>
                <span className="ml-auto text-sm text-muted-foreground">
                  {typeof user.reports === "number" ? `${formatNumber(user.reports)} reports` : ""}
                </span>
                <span className="text-sm text-muted-foreground">{formatDate(user.createdAt) || ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No users are available yet."
            emptyText="Users returned by your RoadWatch backend appear here."
          />
        )}
      </div>
    </div>
  );
}