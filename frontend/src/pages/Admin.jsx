import { Link } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import AdminPanel from "@/components/roadwatch/AdminPanel";

export default function Admin() {
  const { user } = useAuth();

  if (user?.role !== "admin") {
    return (
      <PageShell>
        <PageIntro
          label="Admin"
          title="Admin access is limited."
          description="This area is available to accounts with an admin role. Sign in with an admin account to review reports, detections, locations, users, analytics and notifications."
          actions={
            <Link
              to="/login"
              className="rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
            >
              Log in
            </Link>
          }
        />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageIntro
        label="Admin"
        title="RoadWatch admin"
        description="Reports, detections, locations, users, analytics and notifications — every value read from your RoadWatch data."
      />
      <div className="mt-10">
        <AdminPanel />
      </div>
    </PageShell>
  );
}