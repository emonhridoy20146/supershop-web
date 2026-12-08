"use client";

import { uuidv7, type LabelScaleDto, type LabelScaleFeedDto } from "@supershop/shared";
import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { downloadPluFile, useScaleMutation } from "./api";
import {
  checksumText,
  emptyLoad,
  loadBody,
  loadProblems,
  pluCountText,
  type LoadForm,
} from "./model";

const STATUS_OPTIONS = [
  { value: "loaded", label: "Loaded: the scale holds the whole list" },
  { value: "failed", label: "Failed: the scale did not take it" },
];

/**
 * INT-12 (D-217): the cloud cannot reach a scale on the shop's network. A bridge sends the list
 * by itself; without one, the PLU file is imported with the scale's own software and the result
 * recorded here, so the platform knows which prices the scale prints.
 */
export function SendToScaleDialog({
  scale,
  feed,
  onClose,
}: {
  scale: LabelScaleDto;
  feed: LabelScaleFeedDto;
  onClose: () => void;
}) {
  const { can } = useSession();
  const record = can("label_scale.sync");
  const save = useScaleMutation<unknown>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<LoadForm>(() => emptyLoad(feed));
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const problems = loadProblems(form, feed);
  const shown = (key: keyof LoadForm) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<LoadForm>) => setForm((current) => ({ ...current, ...patch }));
  const download = async () => {
    setDownloading(true);
    try {
      await downloadPluFile(scale);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (Object.keys(problems).length > 0) return;
    save.mutate(
      { method: "post", path: `/label-scales/${scale.id}/loads`, body: loadBody(form, feed, id) },
      {
        onSuccess: () => {
          toast.success(
            form.status === "loaded" ? `${scale.code} holds today's list` : "Failed load recorded",
          );
          onClose();
        },
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Send to {scale.code}</DialogTitle>
            <DialogDescription>
              {scale.host
                ? "The bridge on the shop's network sends the list by itself. Use this only when it cannot."
                : "Import the file with the scale's own software, replacing every PLU on it, then record how it went."}
            </DialogDescription>
          </DialogHeader>
          <section aria-labelledby="send-file" className="flex flex-col gap-2">
            <h3 id="send-file" className="text-sm font-semibold">
              1. The PLU file
            </h3>
            <p className="text-sm text-muted-foreground">
              {pluCountText(feed.pluCount)} at the till&apos;s regular price, CSV with prices in
              taka. List <span className="font-mono">{checksumText(feed.checksum)}</span>.
            </p>
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={downloading}
              onClick={() => void download()}
            >
              <Download aria-hidden />
              {downloading ? "Preparing…" : "Download the PLU file"}
            </Button>
          </section>
          <section aria-labelledby="send-result" className="flex flex-col gap-3">
            <h3 id="send-result" className="text-sm font-semibold">
              2. How the load went
            </h3>
            {record ? (
              <>
                <Field id="load-status" label="Result" required>
                  <SelectControl
                    id="load-status"
                    value={form.status}
                    onChange={(status) =>
                      set({ status: status === "failed" ? "failed" : "loaded" })
                    }
                    options={STATUS_OPTIONS}
                    placeholder="Choose"
                  />
                </Field>
                <Field
                  id="load-count"
                  label="PLUs on the scale now"
                  required
                  error={shown("pluCount")}
                >
                  <Input
                    {...describedBy("load-count", shown("pluCount"))}
                    value={form.pluCount}
                    inputMode="numeric"
                    onChange={(event) => set({ pluCount: event.target.value })}
                  />
                </Field>
                {form.status === "failed" ? (
                  <Field id="load-error" label="What went wrong" required error={shown("error")}>
                    <Textarea
                      {...describedBy("load-error", shown("error"))}
                      value={form.error}
                      rows={2}
                      onChange={(event) => set({ error: event.target.value })}
                    />
                  </Field>
                ) : null}
              </>
            ) : (
              <Alert tone="info" title="Someone with the scale sync right records the load">
                Until a load is recorded the scale counts as printing its last list.
              </Alert>
            )}
          </section>
          <FormError message={tried ? failure : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {record ? "Cancel" : "Close"}
            </Button>
            {record ? (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Recording…" : "Record the load"}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
