import { createFileRoute } from "@tanstack/react-router";
import { ModulePage, EmptyState } from "@/components/module-page";
import { Briefcase } from "lucide-react";

export const Route = createFileRoute("/_authenticated/career")({
  head: () => ({ meta: [{ title: "Career Hub — MindMesh" }] }),
  component: () => (
    <ModulePage eyebrow="Beyond class" title="Career Hub" description="Resume, projects, interviews, roadmaps — grounded in what you've actually learned." icon={Briefcase}>
      <EmptyState title="Get started." body="Build a resume, get project ideas, or start an interview-prep roadmap." />
    </ModulePage>
  ),
});
