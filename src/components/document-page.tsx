"use client";

import { ChevronDown } from "lucide-react";
import dynamic from "next/dynamic";
import { lazy, Suspense, useState, useSyncExternalStore, type ReactNode } from "react";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { splitTabs } from "./section-tabs-model";

/** How many of a record's tabs show at this width; the rest go under "More" (05 §6b). */
function subscribeWidth(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
function tabRoom(): number {
  if (window.matchMedia?.("(min-width: 1280px)").matches) return 6;
  if (window.matchMedia?.("(min-width: 640px)").matches) return 4;
  return 3;
}

const TabsMoreMenu = lazy(async () => ({
  default: (await import("./document-tabs-more")).DocumentTabsMore,
}));

/**
 * Code-split (05 §11): the activity panel brings the audit labels, comments, attachments and the
 * workflow model, which the record itself does not need to show.
 */
const ActivityTimeline = dynamic(
  () => import("@/components/activity-timeline").then((m) => m.ActivityTimeline),
  { loading: () => <Skeleton className="h-24 w-full" /> },
);

/** The address does not change under a page without a navigation, which re-renders it. */
const noSubscription = () => () => undefined;

/**
 * The document page pattern (05 §6a): header with title, status and key facts and actions;
 * tabs for the parts of the record; the activity timeline on the right from 1280 px and as a
 * tab below that. A `?tab=<value>` in the address opens that tab (links from notifications).
 */
export function DocumentPage({
  title,
  breadcrumbs,
  status,
  facts = [],
  primaryAction,
  actions,
  tabs,
  timeline,
}: {
  title: ReactNode;
  breadcrumbs: readonly { label: string; href?: string }[];
  status?: ReactNode;
  facts?: readonly { label: string; value: ReactNode }[];
  primaryAction?: ReactNode;
  actions?: readonly HeaderAction[];
  tabs: readonly { value: string; label: string; content: ReactNode }[];
  timeline?: { entityType: string; entityId: string };
}) {
  const first = tabs[0]?.value ?? "details";
  const search = useSyncExternalStore(
    noSubscription,
    () => window.location.search,
    () => "",
  );
  const wanted = new URLSearchParams(search).get("tab");
  const [picked, setPicked] = useState<string | null>(null);
  const tab = picked ?? (wanted && tabs.some((entry) => entry.value === wanted) ? wanted : first);
  const room = useSyncExternalStore(subscribeWidth, tabRoom, () => 6);
  // Below 1280 px the activity panel is a tab of its own, the last one.
  const all = [
    ...tabs,
    ...(timeline && room < 6 ? [{ value: "activity", label: "Activity" }] : []),
  ];
  const { shown, more } = splitTabs(
    all,
    all.findIndex((entry) => entry.value === tab),
    room,
  );
  return (
    <>
      <PageHeader
        title={title}
        breadcrumbs={breadcrumbs}
        primaryAction={primaryAction}
        actions={actions ?? []}
        meta={
          status || facts.length > 0 ? (
            <>
              {status}
              {facts.map((fact) => (
                <span key={fact.label} className="text-sm text-muted-foreground">
                  {fact.label}: <span className="text-foreground">{fact.value}</span>
                </span>
              ))}
            </>
          ) : undefined
        }
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Tabs value={tab} onValueChange={setPicked} className="min-w-0 xl:col-span-2">
          <TabsList className="overflow-visible">
            {shown.map((entry) => (
              <TabsTrigger key={entry.value} value={entry.value}>
                {entry.label}
              </TabsTrigger>
            ))}
            {more.length > 0 ? <MoreTabs tabs={more} onPick={setPicked} /> : null}
          </TabsList>
          {tabs.map((tab) => (
            <TabsContent key={tab.value} value={tab.value}>
              {tab.content}
            </TabsContent>
          ))}
          {timeline ? (
            <TabsContent value="activity" className="xl:hidden">
              <ActivityTimeline {...timeline} />
            </TabsContent>
          ) : null}
        </Tabs>
        {timeline ? (
          <Card className="hidden self-start xl:block">
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <ActivityTimeline {...timeline} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}

function MoreTabs({
  tabs,
  onPick,
}: {
  tabs: readonly { value: string; label: string }[];
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger className="-mb-px inline-flex min-h-11 shrink-0 items-center gap-1 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9">
        More
        <ChevronDown className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      {open ? (
        <Suspense fallback={null}>
          <TabsMoreMenu tabs={tabs} onPick={onPick} />
        </Suspense>
      ) : null}
    </DropdownMenu>
  );
}
