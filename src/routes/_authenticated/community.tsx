import { createFileRoute } from "@tanstack/react-router";
import { ModulePage, EmptyState } from "@/components/module-page";
import { Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/community")({
  head: () => ({ meta: [{ title: "Community — MindMesh" }] }),
  component: () => (
    <ModulePage eyebrow="Together" title="Community" description="Study groups, shared decks, and public knowledge graphs." icon={Users}>
      <EmptyState title="Community is opening soon." body="We're building shared decks, study groups, and public graphs. Stay tuned." />
    </ModulePage>
  ),
});
