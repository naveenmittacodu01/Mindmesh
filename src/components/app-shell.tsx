import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { Logo, LogoMark } from "@/components/logo";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Library,
  BookOpen,
  Network,
  MessageSquare,
  Target,
  Layers,
  Brain,
  Calendar,
  FlaskConical,
  Briefcase,
  LineChart,
  Bell,
  Users,
  Settings,
  LogOut,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard };

const primaryNav: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/library", label: "Library", icon: Library },
  { to: "/subjects", label: "Subjects", icon: BookOpen },
  { to: "/knowledge-graph", label: "Knowledge Graph", icon: Network },
];

const studyNav: NavItem[] = [
  { to: "/tutor", label: "AI Tutor", icon: MessageSquare },
  { to: "/exams", label: "Exam Intelligence", icon: Target },
  { to: "/flashcards", label: "Flashcards", icon: Layers },
  { to: "/quiz", label: "Quiz", icon: Brain },
  { to: "/planner", label: "Planner", icon: Calendar },
];

const growthNav: NavItem[] = [
  { to: "/research", label: "Research", icon: FlaskConical },
  { to: "/career", label: "Career Hub", icon: Briefcase },
  { to: "/analytics", label: "Analytics", icon: LineChart },
  { to: "/community", label: "Community", icon: Users },
];

const footerNav: NavItem[] = [
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? null));
  }, []);

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="px-5 py-5">
          <Logo />
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
          <NavSection items={primaryNav} />
          <NavSection label="Study" items={studyNav} />
          <NavSection label="Grow" items={growthNav} />
        </nav>
        <div className="border-t border-sidebar-border px-3 py-3">
          <NavSection items={footerNav} />
          <div className="mt-3 flex items-center justify-between rounded-lg bg-sidebar-accent/50 px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-sidebar-foreground">
                {userEmail ?? "Loading…"}
              </div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Signed in</div>
            </div>
            <Button variant="ghost" size="icon" onClick={handleSignOut} title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border/60 bg-background/80 px-4 backdrop-blur md:px-6">
          <div className="md:hidden">
            <LogoMark />
          </div>
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search your knowledge…"
              className="h-9 border-border/60 bg-surface/60 pl-9"
            />
          </div>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

function NavSection({ items, label }: { items: NavItem[]; label?: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div>
      {label && (
        <div className="mb-1.5 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </div>
      )}
      <div className="space-y-0.5">
        {items.map((item) => {
          const active = pathname === item.to || pathname.startsWith(item.to + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 transition",
                active
                  ? "bg-sidebar-accent text-sidebar-foreground"
                  : "hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", active && "text-brand")} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}