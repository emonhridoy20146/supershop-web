import {
  PERMISSIONS,
  permissionInfo,
  withRequiredPermissions,
  type Permission,
} from "@supershop/shared";

/** Every permission that cannot be held without `permission` (transitively). */
export function dependantsOf(permission: Permission): Permission[] {
  const found = new Set<Permission>([permission]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const candidate of PERMISSIONS) {
      if (found.has(candidate)) continue;
      if (permissionInfo(candidate).requires.some((required) => found.has(required))) {
        found.add(candidate);
        grew = true;
      }
    }
  }
  found.delete(permission);
  return [...found];
}

export interface ToggleResult {
  readonly next: ReadonlySet<Permission>;
  /** Other permissions that were switched along with the one asked for. */
  readonly alsoChanged: readonly Permission[];
}

/**
 * Ticks or unticks permissions keeping the set closed under `requires` (docs/06-security §3):
 * ticking adds what the permission needs; unticking drops what needs it.
 */
export function togglePermissions(
  current: ReadonlySet<Permission>,
  permissions: readonly Permission[],
  checked: boolean,
): ToggleResult {
  const next = new Set(current);
  if (checked) {
    for (const permission of withRequiredPermissions(permissions)) next.add(permission);
  } else {
    for (const permission of permissions) {
      next.delete(permission);
      for (const dependant of dependantsOf(permission)) next.delete(dependant);
    }
  }
  const asked = new Set(permissions);
  const alsoChanged = PERMISSIONS.filter(
    (permission) => !asked.has(permission) && current.has(permission) !== next.has(permission),
  );
  return { next, alsoChanged };
}

/** What differs between two permission sets, in catalogue order. */
export function permissionDiff(
  from: ReadonlySet<string>,
  to: ReadonlySet<string>,
): { added: Permission[]; removed: Permission[] } {
  return {
    added: PERMISSIONS.filter((permission) => to.has(permission) && !from.has(permission)),
    removed: PERMISSIONS.filter((permission) => from.has(permission) && !to.has(permission)),
  };
}
