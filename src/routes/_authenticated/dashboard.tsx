import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { Library, MessageSquare, Layers, Target, ArrowUpRight, FileText, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — MindMesh" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const [name, setName] = useState<string>("");
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const meta = data.user?.user_metadata as { full_name?: string; name?: string } | undefined;
      const first = (meta?.full_name ?? meta?.name ?? data.user?.email ?? "").split(" ")[0].split("@")[0];
      setName(first);
    });
  }, []);

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const [{ count: docCount }, { count: convoCount }] = await Promise.all([
        supabase.from("documents").select("*", { count: "exact", head: true }).eq("is_trashed", false),
        supabase.from("conversations").select("*", { count: "exact", head: true }),
      ]);
      return { documents: docCount ?? 0, conversations: convoCount ?? 0 };
    },
  });

  const { data: recent } = useQuery({
    queryKey: ["recent-documents"],
    queryFn: async () => {
      const { data } = await supabase
        .from("documents")
        .select("id, title, doc_type, updated_at")
        .eq("is_trashed", false)
        .order("updated_at", { ascending: false })
        .limit(5);
      return data ?? [];
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 md:px-10">
      <div className="mb-2 text-xs font-medium uppercase tracking-wider text-brand">
        {greeting()}
      </div>
      <h1 className="font-display text-4xl leading-tight md:text-5xl">
        Welcome back{name ? `, ${name}` : ""}.
      </h1>
      <p className="mt-2 text-muted-foreground">Pick up where you left off, or start something new.</p>

      <div className="mt-8 grid gap-4 md:grid-cols-4">
        <StatCard label="Documents" value={stats?.documents ?? 0} icon={FileText} />
        <StatCard label="Conversations" value={stats?.conversations ?? 0} icon={MessageSquare} />
        <StatCard label="Flashcards" value={0} icon={Layers} />
        <StatCard label="Study streak" value={"0d"} icon={Sparkles} />
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionHeader title="Recent files" href="/library" />
          <div className="rounded-2xl border border-border/60 bg-surface/40">
            {recent && recent.length > 0 ? (
              <ul className="divide-y divide-border/60">
                {recent.map((doc) => (
                  <li key={doc.id} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-surface/70">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{doc.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.doc_type.toUpperCase()} · {new Date(doc.updated_at).toLocaleDateString()}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-8 text-center">
                <div className="font-display text-xl">Your library is empty.</div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Upload your first PDF or notes to get started.
                </p>
                <Link
                  to="/library"
                  className="mt-4 inline-flex items-center gap-1 text-sm text-brand hover:underline"
                >
                  Go to Library <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>

        <div>
          <SectionHeader title="Jump in" />
          <div className="space-y-2">
            <QuickAction to="/library" icon={Library} title="Upload files" subtitle="PDFs, slides, notes" />
            <QuickAction to="/tutor" icon={MessageSquare} title="Ask your tutor" subtitle="Chat with your library" />
            <QuickAction to="/flashcards" icon={Layers} title="Generate flashcards" subtitle="From any document" />
            <QuickAction to="/exams" icon={Target} title="Exam intelligence" subtitle="Predict, plan, prepare" />
          </div>
        </div>
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Late night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function StatCard({ label, value, icon: Icon }: { label: string; value: number | string; icon: typeof FileText }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-surface/40 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="mt-3 font-display text-4xl">{value}</div>
    </div>
  );
}

function SectionHeader({ title, href }: { title: string; href?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      {href && (
        <Link to={href} className="text-xs text-muted-foreground hover:text-foreground">
          View all →
        </Link>
      )}
    </div>
  );
}

function QuickAction({
  to, icon: Icon, title, subtitle,
}: { to: string; icon: typeof FileText; title: string; subtitle: string }) {
  return (
    <Link
      to={to}
      className={cn(
        "group flex items-center gap-3 rounded-xl border border-border/60 bg-surface/40 p-3.5 transition hover:border-brand/40 hover:bg-surface/70",
      )}
    >
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{subtitle}</div>
      </div>
      <ArrowUpRight className="h-4 w-4 text-muted-foreground transition group-hover:text-brand" />
    </Link>
  );
}
