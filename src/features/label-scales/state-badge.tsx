import { LABEL_SCALE_STATE_LABELS, type LabelScaleDto } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { STATE_TONES } from "./model";

/** INT-12: a label scale's state, as a word in its tone. */
export function ScaleStateBadge({ scale }: { scale: Pick<LabelScaleDto, "state"> }) {
  return <Badge tone={STATE_TONES[scale.state]}>{LABEL_SCALE_STATE_LABELS[scale.state]}</Badge>;
}
