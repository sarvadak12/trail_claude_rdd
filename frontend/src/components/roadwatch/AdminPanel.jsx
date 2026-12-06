import { useState } from "react";
import { BarChart3, BellRing, Camera, ClipboardList, MapPin, Users } from "lucide-react";
import AdminReports from "@/components/roadwatch/admin/AdminReports";
import AdminDetections from "@/components/roadwatch/admin/AdminDetections";
import AdminLocations from "@/components/roadwatch/admin/AdminLocations";
import AdminUsers from "@/components/roadwatch/admin/AdminUsers";
import AdminAnalytics from "@/components/roadwatch/admin/AdminAnalytics";
import AdminNotifications from "@/components/roadwatch/admin/AdminNotifications";

const TABS = [
  { value: "reports", label: "Reports", Icon: ClipboardList },
  { value: "detections", label: "Detections", Icon: Camera },
  { value: "locations", label: "Locations", Icon: MapPin },
  { value: "users", label: "Users", Icon: Users },
  { value: "analytics", label: "Analytics", Icon: BarChart3 },
  { value: "notifications", label: "Notifications", Icon: BellRing },
];

export default function AdminPanel() {
  const [tab, setTab] = useState("reports");

  return (
    <>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admin sections">
        {TABS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors ${
              tab === value
                ? "bg-primary text-primary-foreground"
                : "border border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {tab === "reports" ? <AdminReports /> : null}
        {tab === "detections" ? <AdminDetections /> : null}
        {tab === "locations" ? <AdminLocations /> : null}
        {tab === "users" ? <AdminUsers /> : null}
        {tab === "analytics" ? <AdminAnalytics /> : null}
        {tab === "notifications" ? <AdminNotifications /> : null}
      </div>
    </>
  );
}