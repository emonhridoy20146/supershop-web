"use client";

import { uuidv7, type ShelfCameraDto } from "@supershop/shared";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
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
import { MultiPick } from "@/features/analytics/multi-pick";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useFixtureChoices } from "@/features/shelf/api";
import { useCameraMutation } from "./api";
import {
  bayOptions,
  cameraProblems,
  createBody,
  EMPTY_CAMERA,
  formFromCamera,
  patchBody,
  type CameraForm,
  type CameraProblems,
} from "./camera-form-model";

/** INT-17 (D-218): register a shelf camera at the pilot store, or change one. */
export function CameraDialog({
  camera,
  onClose,
  onSaved,
}: {
  camera: ShelfCameraDto | null;
  onClose: () => void;
  onSaved?: (camera: ShelfCameraDto) => void;
}) {
  const { activeBranch } = useSession();
  const branchId = camera?.branchId ?? activeBranch?.id ?? null;
  const fixtures = useFixtureChoices();
  const save = useCameraMutation<ShelfCameraDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<CameraForm>(() =>
    camera ? formFromCamera(camera) : EMPTY_CAMERA,
  );
  const [tried, setTried] = useState(false);
  const [apiProblems, setApiProblems] = useState<CameraProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const problems = { ...apiProblems, ...cameraProblems(form) };
  const shown = (key: keyof CameraForm) => (tried ? problems[key] : undefined);
  const submitLabel = camera ? "Save the camera" : "Add the camera";
  const fixture = (fixtures.data ?? []).find((choice) => choice.id === form.fixtureId);
  const set = (patch: Partial<CameraForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setApiProblems({});
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (Object.keys(cameraProblems(form)).length > 0) return;
    if (!branchId) {
      setFailure("Choose a branch first.");
      return;
    }
    save.mutate(
      camera
        ? { method: "patch", path: `/shelf-cameras/${camera.id}`, body: patchBody(form, camera) }
        : { method: "post", path: "/shelf-cameras", body: createBody(form, id, branchId) },
      {
        onSuccess: (saved) => {
          toast.success(camera ? `${saved.code} saved` : `${saved.code} added`);
          onSaved?.(saved);
          onClose();
        },
        onError: (error) => {
          setApiProblems(fieldErrorsOf(error));
          setFailure(errorMessage(error));
        },
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{camera ? `Change ${camera.code}` : "Add a shelf camera"}</DialogTitle>
            <DialogDescription>
              The camera watches one planogram fixture. Each picture is checked slot by slot against
              the planogram, the till&apos;s price and stock.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="camera-code"
              label="Code"
              required
              hint="Capitals, digits and dashes, e.g. CAM-1"
              error={shown("code")}
            >
              <Input
                {...describedBy("camera-code", shown("code"))}
                value={form.code}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono"
                onChange={(event) => set({ code: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field id="camera-name" label="Name" required error={shown("name")}>
              <Input
                {...describedBy("camera-name", shown("name"))}
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
              />
            </Field>
            <Field
              id="camera-vendor"
              label="Camera system"
              required
              hint="Whose system reads the pictures, e.g. the vendor's name"
              error={shown("vendor")}
            >
              <Input
                {...describedBy("camera-vendor", shown("vendor"))}
                value={form.vendor}
                onChange={(event) => set({ vendor: event.target.value })}
              />
            </Field>
            <Field id="camera-fixture" label="Fixture" required error={shown("fixtureId")}>
              <SelectControl
                id="camera-fixture"
                value={form.fixtureId}
                invalid={Boolean(shown("fixtureId"))}
                onChange={(fixtureId) => set({ fixtureId, bays: [] })}
                placeholder={fixtures.isPending ? "Loading…" : "Choose the fixture"}
                options={(fixtures.data ?? []).map((choice) => ({
                  value: choice.id,
                  label: `${choice.code} · ${choice.name}`,
                }))}
              />
            </Field>
            <Field
              id="camera-bays"
              label="Bays in view"
              hint="None chosen: the whole fixture."
              error={shown("bays")}
              className="sm:col-span-2"
            >
              <MultiPick
                id="camera-bays"
                label="Bays in view"
                noun={{ one: "bay", many: "bays" }}
                loading={fixtures.isPending}
                options={fixture ? bayOptions(fixture.bays) : []}
                value={form.bays}
                onChange={(bays) => set({ bays })}
              />
            </Field>
            <Field id="camera-note" label="Note" error={shown("note")} className="sm:col-span-2">
              <Textarea
                {...describedBy("camera-note", shown("note"))}
                value={form.note}
                rows={2}
                onChange={(event) => set({ note: event.target.value })}
              />
            </Field>
          </div>
          <FormError message={tried ? failure : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
