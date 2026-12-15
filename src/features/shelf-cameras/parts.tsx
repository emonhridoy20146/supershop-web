"use client";

import type { ShelfCameraDto } from "@supershop/shared";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { cameraStateText, cameraStateTone } from "./model";

export function CameraStateBadge({ camera }: { camera: ShelfCameraDto }) {
  return <Badge tone={cameraStateTone(camera)}>{cameraStateText(camera)}</Badge>;
}

/** How the camera system sends its pictures: a key with that one right. */
export function KeyHint({ cameraId }: { cameraId?: string }) {
  const { can } = useSession();
  const path = `/api/v1/shelf-cameras/${cameraId ?? "{camera id}"}/captures`;
  return (
    <Alert tone="info" title="Connecting the camera system">
      It sends each picture&apos;s slots to <span className="font-mono break-all">{path}</span> with
      an API key that has only the &ldquo;shelf camera report&rdquo; right.{" "}
      {can("api_key.manage") ? (
        <Link href="/settings/api-keys/new" className="font-medium underline">
          Issue a key
        </Link>
      ) : (
        "Someone who manages API keys issues it."
      )}
    </Alert>
  );
}
