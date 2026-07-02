import { createFileRoute } from "@tanstack/react-router";
import { ModulePage, EmptyState } from "@/components/module-page";
import { BookOpen } from "lucide-react";

export const Route = createFileRoute("/_authenticated/subjects")({
  head: () => ({ meta: [{ title: "Subjects — MindMesh" }] }),
  component: () => (
    <ModulePage eyebrow="Courses" title="Subjects" description="Group your library by course or subject." icon={BookOpen}>
      <EmptyState title="No subjects yet." body="Create a subject to organize documents, flashcards, and quizzes together." />
    </ModulePage>
  ),
});
