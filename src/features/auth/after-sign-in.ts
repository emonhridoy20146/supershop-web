import type { LoginResultDto } from "@supershop/shared";
import { AUTHENTICATOR_SETUP_PATH, type Portal } from "./portals";

/**
 * Where a fresh sign-in goes: the password change first when a temporary password is in use
 * (AUTH-09), then the authenticator setup when a role requires it (OPS-10), else `next`.
 */
export function afterSignIn(
  me: {
    readonly user: Pick<LoginResultDto["user"], "mustChangePassword" | "totpEnrolmentRequired">;
  },
  next: string,
  portal: Portal | null,
): string {
  const resume = encodeURIComponent(next);
  if (me.user.mustChangePassword)
    return `${portal?.changePassword ?? "/change-password"}?next=${resume}`;
  if (me.user.totpEnrolmentRequired) return `${AUTHENTICATOR_SETUP_PATH}?next=${resume}`;
  return next;
}
