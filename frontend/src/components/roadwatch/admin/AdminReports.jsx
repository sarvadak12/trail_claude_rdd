import { useState } from "react";
import { RefreshCw } from "lucide-react";
import ReportCard from "@/components/roadwatch/ReportCard";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getRoadReports } from "@/services/api";

const STATUSES = [
  { value: "", label: "All statuses" },
  { value: "new", label: "New" },
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "rejected", label: "Rejected" },
];

export default function AdminReports() {
  const [status, setStatus] = useState("");
  const { status: state, data, error, reload } = useApi(() => getRoadReports({ status, limit: 24 }), [status]);
  const reports = data?.items || [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Filter reports by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-full border border-border bg-card px-5 py-3 text-sm"
        >
          {STATUSES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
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
        {state === "success" && reports.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {reports.map((report, index) => (
              <ReportCard key={report.id || index} report={report} index={index} />
            ))}
          </div>
        ) : (
          <StateBlock
            status={state}
            error={error}
            onRetry={reload}
            emptyTitle="No reports have been recorded yet."
            emptyText="Reports submitted through RoadWatch appear here."
          />
        )}
      </div>
    </div>
  );
}