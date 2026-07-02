import { createFileRoute } from "@tanstack/react-router";
import { ModulePage, EmptyState } from "@/components/module-page";
import { LineChart } from "lucide-react";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({ meta: [{ title: "Analytics — MindMesh" }] }),
  component: () => (
    <ModulePage eyebrow="Insight" title="Analytics" description="Study time, quiz accuracy, weak topics, learning curve, streaks." icon={LineChart}>
      <EmptyState title="Not enough data yet." body="Study for a bit and MindMesh will show your patterns here." />
    </ModulePage>
  ),
});
