import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function ModulePage({
  eyebrow,
  title,
  description,
  icon: Icon,
  children,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  icon?: LucideIcon;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-10 md:px-10">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          {eyebrow && (
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-brand">
              {eyebrow}
            </div>
          )}
          <h1 className="flex items-center gap-3 font-display text-4xl leading-tight md:text-5xl">
            {Icon && (
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <Icon className="h-5 w-5" />
              </span>
            )}
            {title}
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <div className="mt-10">{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border/70 bg-surface/30 p-12 text-center">
      <h3 className="font-display text-2xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}