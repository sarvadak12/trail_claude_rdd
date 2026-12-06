import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, ClipboardList } from "lucide-react";
import RoadStrip from "@/components/roadwatch/RoadStrip";
import StateBlock from "@/components/roadwatch/StateBlock";
import CommunityFlowRail from "@/components/roadwatch/CommunityFlowRail";
import CommunityReportPreview from "@/components/roadwatch/CommunityReportPreview";
import CommunityReportRow from "@/components/roadwatch/CommunityReportRow";
import useApi from "@/hooks/useApi";
import { getRoadReports } from "@/services/api";
import { formatNumber } from "@/lib/roadwatch";

const PREVIEW_LIMIT = 3;

const columnVariants = {
  hidden: { opacity: 0, y: 22 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

function PreviewSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading community reports">
      <div className="h-64 animate-pulse rounded-[22px] bg-muted" />
      <div className="h-[88px] animate-pulse rounded-[18px] bg-muted" />
    </div>
  );
}

export default function CommunitySection() {
  const { status, data, error, reload } = useApi(() => getRoadReports({ limit: PREVIEW_LIMIT }), []);

  const reports = data?.items || [];
  const [lead, ...others] = reports;
  const total = typeof data?.total === "number" ? data.total : null;
  const countLabel =
    total === null
      ? null
      : `${formatNumber(total) ?? String(total)} ${total === 1 ? "community report" : "community reports"}`;

  return (
    <section id="community" className="bg-background px-5 py-24 sm:px-8 lg:py-32">
      <div className="mx-auto max-w-7xl">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: false, amount: 0.2 }}
          className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16"
        >
          <motion.div variants={columnVariants}>
            <p className="text-sm font-semibold">Community reports</p>
            <h2 className="mt-6 text-5xl font-medium tracking-[-.04em] sm:text-6xl">
              The roads people are talking about.
            </h2>
            <p className="mt-6 max-w-lg section-subtitle leading-relaxed text-muted-foreground">
              See what people are reporting on the roads around them, check what&rsquo;s still there, and discover how
              road conditions are changing over time.
            </p>

            {countLabel ? (
              <p className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                {countLabel}
              </p>
            ) : null}

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                to="/reports"
                className="inline-flex items-center gap-3 rounded-full bg-primary px-7 py-4 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
              >
                Explore Community Reports
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/report-road-damage"
                className="inline-flex items-center gap-2 rounded-full border border-primary/30 px-6 py-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
              >
                Report a road problem
              </Link>
            </div>
          </motion.div>

          <motion.div variants={columnVariants}>
            <div className="overflow-hidden rounded-[28px] border border-border/60 bg-card">
              <div className="px-5 pt-5 sm:px-7 sm:pt-7">
                <RoadStrip />
              </div>

              <div className="px-5 pb-6 sm:px-7 sm:pb-7">
                <CommunityFlowRail />

                <div className="mt-6 space-y-4">
                  {status === "loading" ? <PreviewSkeleton /> : null}

                  {status === "error" ? (
                    <StateBlock
                      status="error"
                      error={error}
                      onRetry={reload}
                      rows={2}
                      errorTitle="Community reports couldn't be loaded."
                    />
                  ) : null}

                  {status === "success" && reports.length === 0 ? (
                    <StateBlock
                      status="success"
                      rows={2}
                      emptyTitle="No community reports yet."
                      emptyText="Be the first to report a road problem and help others know what to expect."
                      emptyAction={
                        <Link
                          to="/report-road-damage"
                          className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
                        >
                          Report Road Damage
                        </Link>
                      }
                    />
                  ) : null}

                  {status === "success" && lead ? <CommunityReportPreview report={lead} index={0} /> : null}

                  {status === "success"
                    ? others.slice(0, 2).map((report, index) => (
                        <CommunityReportRow
                          key={report.id || `community-${index}`}
                          report={report}
                          index={index + 1}
                        />
                      ))
                    : null}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}