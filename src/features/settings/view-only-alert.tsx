"use client";

import { permissionInfo, type Permission } from "@supershop/shared";
import { Alert } from "@/components/ui/alert";

/** The view-only notice itself; screens load it through `view-only-notice.tsx`. */
export function ViewOnlyAlert({ permission }: { permission: Permission }) {
  return (
    <Alert tone="info" title="View only">
      Changing this needs the “{permissionInfo(permission).label}” permission.
    </Alert>
  );
}

/** "<lead> the “<permission label>” permission." */
export function PermissionNeededText({
  lead,
  permission,
}: {
  lead: string;
  permission: Permission;
}) {
  return (
    <>
      {lead} the “{permissionInfo(permission).label}” permission.
    </>
  );
}
