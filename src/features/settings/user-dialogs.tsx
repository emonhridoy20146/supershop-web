"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { passwordSchema, pinSchema, type UserDto } from "@supershop/shared";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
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
import { PasswordInput } from "@/features/auth/password-input";
import { useResetPassword, useUserMutation } from "./api";
import { errorMessage } from "./common";

// Only this page clears an authenticator, so the hook stays out of the shared settings hooks (05 §11).

const pinFormSchema = z
  .object({ pin: pinSchema, confirmPin: z.string() })
  .refine((values) => values.pin === values.confirmPin, {
    error: "The two PINs do not match",
    path: ["confirmPin"],
  });
type PinValues = z.input<typeof pinFormSchema>;

export function SetPinDialog({
  user,
  open,
  onOpenChange,
}: {
  user: UserDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useUserMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PinValues>({
    resolver: zodResolver(pinFormSchema),
    defaultValues: { pin: "", confirmPin: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const close = (next: boolean) => {
    if (!next) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(next);
  };
  const onSubmit = form.handleSubmit(async ({ pin }) => {
    setFormError(null);
    try {
      await mutation.mutateAsync({ id: user.id, kind: "pin", body: { pin } });
      toast.success(`PIN set for ${user.name}`);
      close(false);
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ["pin"]));
    }
  });
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Set a PIN for {user.name}</DialogTitle>
            <DialogDescription>
              Used to unlock the POS and to approve overrides. Tell them the PIN in person; they can
              change it under My account.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <Field
            id="user-pin"
            label="New PIN"
            required
            hint="4 to 6 digits. Avoid repeated or sequential digits such as 1111 or 1234."
            error={errors.pin?.message}
          >
            <Input
              {...describedBy("user-pin", errors.pin?.message)}
              {...form.register("pin")}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <Field
            id="user-pin-confirm"
            label="Repeat the PIN"
            required
            error={errors.confirmPin?.message}
          >
            <Input
              {...describedBy("user-pin-confirm", errors.confirmPin?.message)}
              {...form.register("confirmPin")}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? "Saving…" : "Set PIN"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
  onSecret,
}: {
  user: UserDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSecret: (secret: string) => void;
}) {
  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const close = (next: boolean) => {
    if (!next) {
      setPassword("");
      setError(null);
    }
    onOpenChange(next);
  };
  const submit = async () => {
    setError(null);
    if (password !== "") {
      const checked = passwordSchema.safeParse(password);
      if (!checked.success) {
        setError(checked.error.issues[0]?.message ?? "Choose another password");
        return;
      }
    }
    try {
      const result = await reset.mutateAsync({ id: user.id, password: password || undefined });
      const ended = `${result.endedSessions} session${result.endedSessions === 1 ? "" : "s"} ended`;
      toast.success(`Password reset. ${ended}.`);
      close(false);
      if (result.temporaryPassword) onSecret(result.temporaryPassword);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Reset the password of {user.name}?</DialogTitle>
            <DialogDescription>
              They are signed out everywhere and must choose their own password at the next sign-in.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="reset-password"
            label="New password"
            hint="Leave empty to get a temporary password, shown once."
            error={error ?? undefined}
          >
            <PasswordInput
              {...describedBy("reset-password", error ?? undefined)}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={reset.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={reset.isPending}
              aria-busy={reset.isPending}
            >
              {reset.isPending ? "Resetting…" : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
