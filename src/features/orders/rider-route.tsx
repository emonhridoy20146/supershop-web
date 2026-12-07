"use client";

import { DELIVERY_PROOF_MODE_LABELS, type RiderRouteDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LocateFixed, LocateOff, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { orderKeys } from "./api";
import { LOCATION_SEND_MS, routeSummary } from "./route-model";

export const routeKey = [...orderKeys.all, "my-route"] as const;
const ROUTE_REFRESH_MS = 30_000;
/** A GPS fix older than this is not sent (the phone lost its signal). */
const FIX_MAX_AGE_MS = 60_000;
const GPS_TIMEOUT_MS = 30_000;
/** The browser's code for a location request the person refused. */
const PERMISSION_DENIED = 1;

/** ONL-15: the rider's open stops, in their order or nearest first. */
export function useMyRoute() {
  return useQuery({
    queryKey: routeKey,
    queryFn: () => api.get<RiderRouteDto>("/orders/my-route"),
    refetchInterval: ROUTE_REFRESH_MS,
  });
}

/** The rider puts their stops in their own order (every open stop, once). */
export function useSetRoute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderIds: readonly string[]) =>
      api.put<RiderRouteDto>("/orders/my-route", { orderIds }),
    onSuccess: (route) => queryClient.setQueryData(routeKey, route),
  });
}

type ShareState = "sharing" | "paused" | "denied" | "unavailable";

/**
 * ONL-15: while `active` (sharing allowed and an order is out), the phone's position goes to the
 * API every 20 seconds, so customers can follow their order. The rider can pause it. Nothing is
 * sent once the API says nothing is out any more.
 */
export function useShareLocation(active: boolean) {
  const [paused, setPaused] = useState(false);
  const [problem, setProblem] = useState<"denied" | "unavailable" | null>(null);
  const latest = useRef<GeolocationPosition | null>(null);
  const running = active && !paused;
  // Read at render: the screen only shares once the route has loaded in the browser.
  const supported = typeof navigator !== "undefined" && "geolocation" in navigator;

  useEffect(() => {
    if (!running || !supported) return;
    let stopped = false;
    const send = async () => {
      const fix = latest.current;
      if (!fix || stopped || Date.now() - fix.timestamp > FIX_MAX_AGE_MS) return;
      try {
        const result = await api.post<{ stored: boolean }>("/orders/rider-locations", {
          lat: fix.coords.latitude,
          lng: fix.coords.longitude,
          accuracyM: Math.round(fix.coords.accuracy),
        });
        if (!result.stored) stopped = true;
      } catch {
        // Out of signal: the next tick sends the newer position.
      }
    };
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const first = latest.current === null;
        latest.current = position;
        setProblem(null);
        if (first) void send();
      },
      (error) => setProblem(error.code === PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: LOCATION_SEND_MS, timeout: GPS_TIMEOUT_MS },
    );
    const timer = window.setInterval(() => void send(), LOCATION_SEND_MS);
    return () => {
      stopped = true;
      latest.current = null;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
    };
  }, [running, supported]);

  return {
    state: shareState(active, paused, supported ? problem : "unavailable"),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
  };
}

function shareState(
  active: boolean,
  paused: boolean,
  problem: "denied" | "unavailable" | null,
): ShareState | null {
  if (!active) return null;
  if (paused) return "paused";
  return problem ?? "sharing";
}

/** The route in a line, the proof the branch asks for, and the position being shared. */
export function RouteHeader({
  route,
  stops,
  share,
}: {
  route: RiderRouteDto;
  stops: number;
  share: ReturnType<typeof useShareLocation>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {routeSummary(route, stops)} · Proof: {DELIVERY_PROOF_MODE_LABELS[route.proof]}
      </p>
      <ShareBar share={share} />
    </div>
  );
}

function ShareBar({ share }: { share: ReturnType<typeof useShareLocation> }) {
  if (share.state === null) return null;
  if (share.state === "denied")
    return (
      <Alert tone="warning" title="Location is off for this site">
        Customers cannot follow their order. Allow location for this site in the phone&apos;s
        browser settings.
      </Alert>
    );
  if (share.state === "unavailable")
    return (
      <Alert tone="warning" title="No position from this phone">
        Customers see your last known position until the phone finds you again.
      </Alert>
    );
  const sharing = share.state === "sharing";
  const Icon = sharing ? LocateFixed : LocateOff;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm"
    >
      <span className="flex items-center gap-2">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {sharing
          ? "Customers with an order out can see where you are."
          : "Your position is not shared."}
      </span>
      <Button size="sm" variant="outline" onClick={sharing ? share.pause : share.resume}>
        {sharing ? <Pause aria-hidden /> : <Play aria-hidden />}
        {sharing ? "Pause sharing" : "Share again"}
      </Button>
    </div>
  );
}
