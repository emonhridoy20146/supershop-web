import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { SettingsIndex } from "@/features/settings/settings-nav";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Your business, branches, counters, people and access."
      />
      <SettingsIndex />
    </>
  );
}
