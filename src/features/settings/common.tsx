"use client";

import {
  ERROR_HTTP_STATUS,
  permissionInfo,
  type BranchDto,
  type Permission,
  type RoleListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Eye } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import { fetchAllPages } from "./api";

export const STATUS_FILTER_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
] as const;

/** Every branch (for pickers and filters), in code order. */
export function useAllBranches(status: "active" | "all" = "all") {
  return useQuery({
    queryKey: queryKeys.branches({ every: status }),
    queryFn: () => fetchAllPages<BranchDto>("/branches", { status, sort: "code" }),
    staleTime: 60_000,
  });
}

/** Every role (for pickers and filters), by name. `enabled` false skips it (no `role.view`). */
export function useEveryRole(status: "active" | "all" = "active", enabled = true) {
  return useQuery({
    queryKey: queryKeys.roles({ every: status }),
    queryFn: () => fetchAllPages<RoleListItemDto>("/roles", { status, sort: "name" }),
    staleTime: 60_000,
    enabled,
  });
}

/** Someone else saved the record after this screen loaded it (409 STALE, 04 §6). */
export function isStale(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === ERROR_HTTP_STATUS.CONFLICT &&
    error.reason === "STALE"
  );
}

/** API field errors by path, the first message for each. */
export function fieldErrorsOf(failure: unknown): Record<string, string> {
  if (!(failure instanceof ApiError)) return {};
  return failure.fieldErrors.reduce<Record<string, string>>(
    (fields, issue) => (issue.path in fields ? fields : { ...fields, [issue.path]: issue.message }),
    {},
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** Shown on edit screens to people who may look but not change. */
export function ViewOnlyNotice({ permission }: { permission: Permission }) {
  return (
    <Alert tone="info" title="View only">
      Changing this needs the “{permissionInfo(permission).label}” permission.
    </Alert>
  );
}

/**
 * A secret shown exactly once, with copy: a temporary password (AUTH-08), an API key or a webhook
 * signing secret (INT-05). Never stored by the web app.
 */
export function SecretDialog({
  open,
  onOpenChange,
  title,
  description,
  secret,
  what = "password",
  advice = "Give it to the person directly. They must choose their own password when they first sign in.",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  secret: string | null;
  /** What the secret is, in lower case: "password", "API key", "signing secret". */
  what?: string;
  advice?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const copy = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      toast.success("Copied");
    } catch {
      setRevealed(true);
      toast.error(`Copy is blocked by the browser. Show the ${what} and copy it by hand.`);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCopied(false);
          setRevealed(false);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3">
          <code
            className="min-w-0 flex-1 break-all font-mono text-base select-all"
            aria-label={what === "password" ? "Temporary password" : what}
          >
            {revealed ? secret : "•".repeat(Math.min(secret?.length ?? 12, 24))}
          </code>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setRevealed((value) => !value)}
            aria-label={revealed ? `Hide ${what}` : `Show ${what}`}
          >
            <Eye aria-hidden />
          </Button>
        </div>
        <Alert tone="warning" title="This is the only time it is shown">
          {advice}
        </Alert>
        <DialogFooter>
          <Button variant="outline" onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : `Copy ${what}`}
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
