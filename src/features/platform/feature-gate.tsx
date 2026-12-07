"use client";

import type { FeatureFlagKey } from "@supershop/shared";
import { FEATURE_FLAG_CATALOGUE } from "@supershop/shared";
import { ToggleLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useFeature } from "./api";

/**
 * OPS-05: a screen behind a `client` feature flag. When the flag is off at the branch being
 * worked in, the screen says so and offers somewhere useful instead.
 */
export function FeatureGate({
  feature,
  fallback,
  children,
}: {
  feature: FeatureFlagKey;
  fallback: { readonly href: string; readonly label: string };
  children: ReactNode;
}) {
  const on = useFeature(feature);
  if (on) return <>{children}</>;
  return (
    <EmptyState
      as="h1"
      icon={ToggleLeft}
      title={`${FEATURE_FLAG_CATALOGUE[feature].label} is switched off`}
      description="It is turned off for this branch in Settings › Feature flags."
      action={
        <Button asChild variant="outline">
          <Link href={fallback.href}>{fallback.label}</Link>
        </Button>
      }
    />
  );
}
