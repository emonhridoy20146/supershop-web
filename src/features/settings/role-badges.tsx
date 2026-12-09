import type { RoleListItemDto } from "@supershop/shared";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";

/** A role's kind: archived, always full access, built in or custom. Its own module for 8.5. */
export function RoleBadges({ role }: { role: RoleListItemDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      {role.isActive ? null : <StatusBadge status="archived" />}
      {role.locked ? (
        <StatusBadge status="locked" label="Always full access" />
      ) : role.isSystem ? (
        <StatusBadge status="system" label="Built in" />
      ) : (
        <Badge tone="outline">Custom</Badge>
      )}
    </span>
  );
}
