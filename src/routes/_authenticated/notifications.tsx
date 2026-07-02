import { createFileRoute } from "@tanstack/react-router";
import { ModulePage, EmptyState } from "@/components/module-page";
import { Bell } from "lucide-react";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({ meta: [{ title: "Notifications — MindMesh" }] }),
  component: () => (
    <ModulePage eyebrow="Inbox" title="Notifications" description="Exam reminders, study nudges, assignment deadlines." icon={Bell}>
      <EmptyState title="You're all caught up." body="We'll notify you here when there's something worth your attention." />
    </ModulePage>
  ),
});
