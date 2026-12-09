"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
          <TabsList>
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
            {timeline ? (
              <TabsTrigger value="activity" className="xl:hidden">
                Activity
              </TabsTrigger>
            ) : null}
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
