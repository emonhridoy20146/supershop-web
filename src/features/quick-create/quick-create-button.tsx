"use client";

import { Plus } from "lucide-react";
import { useContext, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import {
  QUICK_CREATE_NOUN,
  QuickCreateDepthContext,
  quickCreateVisible,
  type QuickCreateEntity,
} from "./core";
import type { QuickCreated } from "./entities";

type DialogComponent = (typeof import("./quick-create-dialog"))["QuickCreateDialog"];

export function QuickCreateDepth({ depth, children }: { depth: number; children: ReactNode }) {
  return (
    <QuickCreateDepthContext.Provider value={depth}>{children}</QuickCreateDepthContext.Provider>
  );
}

/**
 * The "+" next to a picker (05 §6a): opens the record's full create form in a dialog and hands
 * the new record back, so the picker selects it and nothing typed on the page is lost. Shown
 * only to people who may create that record.
 */
export function QuickCreateButton({
  entity,
  onCreated,
  initialText,
  className,
}: {
  entity: QuickCreateEntity;
  onCreated: (created: QuickCreated) => void;
  /** What the user typed in the picker, to start the new record with. */
  initialText?: string;
  className?: string;
}) {
  const { can } = useSession();
  const depth = useContext(QuickCreateDepthContext);
  // The dialog and every form in it load only when "+" is pressed (05 §11).
  const [Dialog, setDialog] = useState<ComponentType<Parameters<DialogComponent>[0]> | null>(null);
  const [loading, setLoading] = useState(false);
  if (!quickCreateVisible(entity, can, depth)) return null;
  const open = async () => {
    setLoading(true);
    try {
      const loaded = (await import("./quick-create-dialog")).QuickCreateDialog;
      setDialog(() => loaded);
    } finally {
      setLoading(false);
    }
  };
  const noun = QUICK_CREATE_NOUN[entity];
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`New ${noun}`}
        title={`New ${noun}`}
        aria-haspopup="dialog"
        aria-busy={loading}
        disabled={loading}
        onClick={() => void open()}
        className={cn("shrink-0", className)}
      >
        <Plus aria-hidden />
      </Button>
      {Dialog ? (
        <QuickCreateDepthContext.Provider value={depth + 1}>
          <Dialog
            entity={entity}
            initialText={initialText}
            onClose={() => setDialog(null)}
            onCreated={(created) => {
              setDialog(null);
              onCreated(created);
            }}
          />
        </QuickCreateDepthContext.Provider>
      ) : null}
    </>
  );
}
