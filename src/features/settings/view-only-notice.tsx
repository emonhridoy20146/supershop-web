"use client";

import { permissionInfo, type Permission } from "@supershop/shared";
import { Alert } from "@/components/ui/alert";

/**
 * Shown on edit screens to people who may look but not change. Its own module (8.5): `permissionInfo` loads the permission catalogue, so keeping this out of
 * `common.tsx` keeps the catalogue off the hundreds of screens that use only the common helpers.
 */
export function ViewOnlyNotice({ permission }: { permission: Permission }) {
  return (
    <Alert tone="info" title="View only">
      Changing this needs the “{permissionInfo(permission).label}” permission.
    </Alert>
  );
}
