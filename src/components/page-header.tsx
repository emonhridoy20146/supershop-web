"use client";

import { ChevronRight, MoreHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface HeaderAction {
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly onSelect: () => void;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
}

/**
 * Title, breadcrumb and actions (05 §6). The primary action stays visible; other actions are
 * buttons from 1024 px and collapse into a menu below that.
 */
export function PageHeader({
  title,
  description,
  breadcrumbs = [],
  primaryAction,
  actions = [],
  meta,
}: {
  title: ReactNode;
  description?: ReactNode;
  breadcrumbs?: readonly { label: string; href?: string }[];
  primaryAction?: ReactNode;
  actions?: readonly HeaderAction[];
  meta?: ReactNode;
}) {
  const enabled = actions.filter((action) => action);
  return (
    <div className="flex flex-col gap-3 pb-6">
      {breadcrumbs.length > 0 ? (
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {breadcrumbs.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                {index > 0 ? <ChevronRight className="size-3.5" aria-hidden /> : null}
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className="inline-flex min-h-11 items-center hover:text-foreground hover:underline sm:min-h-0"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page">{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          {meta ? <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {enabled.length > 0 ? (
            <>
              <div className="hidden items-center gap-2 lg:flex">
                {enabled.map((action) => (
                  <Button
                    key={action.label}
                    variant={action.destructive ? "outline" : "outline"}
                    onClick={action.onSelect}
                    disabled={action.disabled}
                  >
                    {action.icon ? <action.icon aria-hidden /> : null}
                    {action.label}
                  </Button>
                ))}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="lg:hidden"
                    aria-label="More actions"
                  >
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {enabled.map((action) => (
                    <DropdownMenuItem
                      key={action.label}
                      onSelect={action.onSelect}
                      disabled={action.disabled}
                      destructive={action.destructive}
                    >
                      {action.icon ? <action.icon aria-hidden /> : null}
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : null}
          {primaryAction}
        </div>
      </div>
    </div>
  );
}
