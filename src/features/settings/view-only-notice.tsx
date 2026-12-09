"use client";

import type { Permission } from "@supershop/shared";
import dynamic from "next/dynamic";

/**
 * Shown on edit screens to people who may look but not change. Loaded when shown (8.5): the
 * permission's label comes from the permission catalogue, which no screen otherwise needs, and
 * most people who open these screens may change them.
 */
export const ViewOnlyNotice = dynamic<{ permission: Permission }>(
  async () => (await import("./view-only-alert")).ViewOnlyAlert,
);

/** A sentence naming the permission something needs, loaded when shown (as above). */
export const PermissionNeeded = dynamic<{ lead: string; permission: Permission }>(
  async () => (await import("./view-only-alert")).PermissionNeededText,
);
