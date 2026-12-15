import type { SignageScreenDto } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { SCREEN_STATE_LABELS, SCREEN_STATE_TONES, screenState } from "./screens-model";

/** Whether a screen is playing (ADS-01). Apart from the list so a screen's page loads light. */
export function ScreenStateBadge({
  screen,
}: {
  screen: Pick<SignageScreenDto, "isActive" | "silent" | "lastSeenAt">;
}) {
  const state = screenState(screen);
  return <Badge tone={SCREEN_STATE_TONES[state]}>{SCREEN_STATE_LABELS[state]}</Badge>;
}
