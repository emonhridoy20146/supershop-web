"use client";

import { DELIVERY_PROOF_MODE_LABELS, type OrderDto } from "@supershop/shared";
import { BadgeCheck, Camera, ExternalLink, LocateFixed, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DetailList } from "@/features/online-payments/shared-ui";
import { mapLink, pointText } from "@/features/maps/geo";
import { errorMessage } from "@/features/settings/common";
import { formatDateTime } from "@/lib/format";
import { useOrderStep } from "./api";
import { type ProofInput, proofProblem, seenAgo } from "./proof";

/** How long the device may take to say where the rider is. */
const LOCATE_TIMEOUT_MS = 10_000;

/** ONL-15: asks the API to text the customer a fresh door code (the old one stops working). */
function useResendCode(order: OrderDto) {
  const step = useOrderStep(order.id);
  return () =>
    step.mutate(
      { step: "delivery-code" },
      {
        onSuccess: () => toast.success("A new code was sent to the customer"),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
}

/**
 * ONL-15 (D-172): the customer's code from the SMS, or a photo of the handover, and where the
 * rider stands. The branch decides which it needs; the API says so when something is missing.
 */
export function ProofFields({
  order,
  value,
  onChange,
  error,
}: {
  order: OrderDto;
  value: ProofInput;
  onChange: (next: ProofInput) => void;
  /** The API's refusal of the code, with the tries left. */
  error?: string | null;
}) {
  const resend = useResendCode(order);
  const [locating, setLocating] = useState(false);
  const problem = proofProblem(value) ?? error ?? undefined;
  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast.error("This device cannot share its location");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onChange({
          ...value,
          location: { lat: position.coords.latitude, lng: position.coords.longitude },
        });
      },
      () => {
        setLocating(false);
        toast.error("Your location is not available");
      },
      { timeout: LOCATE_TIMEOUT_MS },
    );
  };
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Proof of delivery</legend>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field
          id="deliver-code"
          label="Customer's code"
          hint="The code we sent the customer by SMS when the order went out."
          error={problem}
          className="flex-1"
        >
          <Input
            {...describedBy("deliver-code", problem)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={value.otp}
            onChange={(event) => onChange({ ...value, otp: event.target.value })}
          />
        </Field>
        <Button type="button" variant="outline" onClick={resend}>
          <MessageSquareText aria-hidden />
          Send a new code
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Or, when the customer is away:</p>
      <div className="flex flex-wrap items-center gap-3">
        <ImageUploadButton
          purpose="delivery_proof"
          onUploaded={(photo) => onChange({ ...value, photo })}
        >
          <Camera aria-hidden />
          {value.photo ? "Take another photo" : "Photo of the handover"}
        </ImageUploadButton>
        {value.photo ? (
          <span className="flex items-center gap-1 text-sm">
            <BadgeCheck aria-hidden className="size-4 text-success-strong" />
            Photo ready
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={locating}
          aria-busy={locating}
          onClick={locate}
        >
          <LocateFixed aria-hidden />
          {value.location ? "Pin again where I am" : "Pin where I am"}
        </Button>
        {value.location ? (
          <span className="text-sm text-muted-foreground">
            Pinned at {pointText(value.location)}
          </span>
        ) : null}
      </div>
    </fieldset>
  );
}

/** ONL-15: how the handover was proven, and where the rider is while the order is out. */
export function DeliveryProofCard({ order }: { order: OrderDto }) {
  const proof = order.deliveryProof ?? null;
  const rider = order.status === "out_for_delivery" ? (order.riderLocation ?? null) : null;
  if (!proof && !rider && !order.trackingUrl) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{proof ? "Proof of delivery" : "On the way"}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {proof ? (
          <DetailList
            rows={[
              {
                label: "Proven by",
                value:
                  proof.type === "otp"
                    ? DELIVERY_PROOF_MODE_LABELS.otp
                    : DELIVERY_PROOF_MODE_LABELS.photo,
              },
              { label: "At", value: formatDateTime(proof.at) },
              {
                label: "Where",
                value: proof.location ? <MapLink point={proof.location} /> : "Not pinned",
              },
            ]}
          />
        ) : null}
        {proof?.photo ? (
          <a href={proof.photo.url} target="_blank" rel="noreferrer" className="self-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from the API, not an optimisable asset */}
            <img
              src={proof.photo.url}
              alt="Photo of the handover"
              className="max-h-64 rounded-md border object-contain"
            />
          </a>
        ) : null}
        {rider ? (
          <p className="text-sm">
            Rider last seen {seenAgo(rider.at)}: <MapLink point={rider} />
            {rider.accuracyM !== null ? (
              <span className="text-muted-foreground"> (within {rider.accuracyM} m)</span>
            ) : null}
          </p>
        ) : null}
        {order.trackingUrl && !proof ? (
          <a
            href={order.trackingUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 self-start text-sm text-primary underline-offset-4 hover:underline"
          >
            The customer&apos;s tracking page
            <ExternalLink className="size-3.5" aria-label="opens in a new tab" />
          </a>
        ) : null}
      </CardContent>
    </Card>
  );
}

function MapLink({ point }: { point: { lat: number; lng: number } }) {
  return (
    <a
      href={mapLink(point)}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline-offset-4 hover:underline"
    >
      {pointText(point)}
    </a>
  );
}
