import { createFileRoute } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Brain, FileText, GraduationCap, MessageSquare, Network, Sparkles, Target, Zap } from "lucide-react";
import { Logo } from "@/components/logo";

export const Route = createFileRoute("/")({
  component: Landing,
});

function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-0 grid-fade opacity-60" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-brand/20 blur-[120px]" />

      {/* Nav */}
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <Logo />
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#features" className="transition hover:text-foreground">Features</a>
          <a href="#modules" className="transition hover:text-foreground">Modules</a>
          <a href="#how" className="transition hover:text-foreground">How it works</a>
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/auth">Sign in</Link>
          </Button>
          <Button asChild size="sm" variant="brand">
            <Link to="/auth">Get started</Link>
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto max-w-5xl px-6 pt-20 pb-24 text-center">
        <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-4 py-1.5 text-xs text-muted-foreground backdrop-blur">
          <Sparkles className="h-3.5 w-3.5 text-brand" />
          The AI Academic Operating System
        </div>
        <h1 className="font-display text-6xl leading-[1.02] tracking-tight md:text-8xl">
          Your knowledge,{" "}
          <span className="gradient-brand-text italic">connected.</span>
        </h1>
        <p className="mx-auto mt-8 max-w-2xl text-lg text-muted-foreground md:text-xl">
          Upload your PDFs, notes, and past papers. MindMesh reads everything, links the concepts,
          and becomes your personal AI tutor — with citations, page numbers, and receipts.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" variant="brand" className="h-12 px-7 text-base">
            <Link to="/auth">
              Start learning free <ArrowRight className="ml-1 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="ghost" className="h-12 px-6 text-base">
            <a href="#features">See how it works</a>
          </Button>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">
          No credit card. Sign in with Google or email.
        </p>
      </section>

      {/* Feature cards */}
      <section id="features" className="relative z-10 mx-auto max-w-6xl px-6 pb-24">
        <div className="grid gap-4 md:grid-cols-3">
          <FeatureCard
            icon={FileText}
            title="Every file, understood."
            body="Drop in PDFs, slides, notes, papers, past exams. MindMesh reads, indexes, and remembers page by page."
          />
          <FeatureCard
            icon={MessageSquare}
            title="Chat with citations."
            body="Ask any question across your entire library. Every answer cites the exact source and page it came from."
          />
          <FeatureCard
            icon={Network}
            title="A living knowledge graph."
            body="Subjects, definitions, formulas, and examples wire themselves together as you upload. Search anything."
          />
          <FeatureCard
            icon={Target}
            title="Exam intelligence."
            body="Past papers become insight: expected topics, question frequency, difficulty maps, readiness score."
          />
          <FeatureCard
            icon={Brain}
            title="Flashcards & quizzes."
            body="Auto-generated from your own material. Spaced repetition tuned to what you actually need to know."
          />
          <FeatureCard
            icon={GraduationCap}
            title="Career-ready."
            body="Resume builder, project ideas, interview prep, and roadmaps built on what you've already learned."
          />
        </div>
      </section>

      {/* How */}
      <section id="how" className="relative z-10 mx-auto max-w-5xl px-6 pb-32">
        <div className="mb-14 text-center">
          <h2 className="font-display text-4xl md:text-6xl">Three steps to a smarter semester.</h2>
        </div>
        <div className="grid gap-8 md:grid-cols-3">
          <Step n="01" title="Upload" body="Drag every file for your course — notes, textbook PDFs, slides, past papers." />
          <Step n="02" title="Connect" body="MindMesh parses, embeds, and builds a private knowledge graph just for you." />
          <Step n="03" title="Learn" body="Chat, quiz, flashcard, revise — anywhere in your library, with real citations." />
        </div>
      </section>

      {/* CTA */}
      <section className="relative z-10 mx-auto max-w-4xl px-6 pb-32 text-center">
        <div className="rounded-3xl border border-border/60 bg-surface/60 p-12 backdrop-blur">
          <Zap className="mx-auto mb-4 h-6 w-6 text-brand" />
          <h2 className="font-display text-4xl md:text-5xl">Stop searching. Start knowing.</h2>
          <p className="mx-auto mt-4 max-w-lg text-muted-foreground">
            Join students turning stacks of PDFs into a mind that answers back.
          </p>
          <Button asChild size="lg" variant="brand" className="mt-8 h-12 px-8 text-base">
            <Link to="/auth">Create your MindMesh</Link>
          </Button>
        </div>
      </section>

      <footer className="relative z-10 border-t border-border/40 py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} MindMesh. Built for students who ask better questions.
      </footer>
    </div>
  );
}

function FeatureCard({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="group rounded-2xl border border-border/60 bg-surface/40 p-6 transition hover:border-brand/40 hover:bg-surface/70">
      <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand/10 text-brand transition group-hover:bg-brand/20">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="font-display text-2xl">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div>
      <div className="mb-3 font-display text-sm text-brand">{n}</div>
      <h3 className="font-display text-3xl">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}
