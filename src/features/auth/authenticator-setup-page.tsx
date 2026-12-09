"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/query";
import { safeNextPath } from "@/lib/safe-redirect";
import { useLogout, useMe } from "./api";
import { AuthenticatorSetup } from "./authenticator-setup";

/**
 * OPS-10 (D-231): the only screen a session can use while a role of the account requires the
 * authenticator app and it is not set up yet.
 */
export function AuthenticatorSetupPage() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const me = useMe();
  const logout = useLogout();
  const next = safeNextPath(params.get("next"), "/dashboard");
  const pending = me.data?.user.totpEnrolmentRequired ?? false;
  const signedOut = me.isError;

  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(next)}`);
    else if (me.data && !me.data.user.totpEnrolmentRequired) router.replace(next);
  }, [me.data, next, router, signedOut]);

  if (!me.data || !pending) return <PageSkeleton rows={3} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck aria-hidden className="size-5 text-primary" />
          Set up the authenticator app
        </h1>
        <p className="text-sm text-muted-foreground">{me.data.user.name}</p>
      </div>
      <Alert tone="warning" title="Your role signs in with an authenticator app">
        Set it up now to continue. From then on each sign-in asks for the code the app shows.
      </Alert>
      <AuthenticatorSetup
        account={me.data.user.username ?? me.data.user.name}
        doneLabel="Continue"
        onDone={() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.me });
          router.replace(next);
        }}
      />
      <Button
        variant="ghost"
        onClick={() => logout.mutate(undefined, { onSettled: () => router.replace("/login") })}
      >
        Sign out instead
      </Button>
    </div>
  );
}
