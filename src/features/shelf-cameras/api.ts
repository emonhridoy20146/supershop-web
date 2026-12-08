"use client";

import type {
  SettingDto,
  ShelfCameraDto,
  ShelfCameraReportDto,
  ShelfCaptureDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session";
import { fetchAllPages } from "@/features/settings/api";
import { workflowKeys } from "@/features/workflow/api";
import { api } from "@/lib/api";
import { PILOT_SETTING } from "./model";

const ROOT = ["shelf-cameras"] as const;

export const cameraKeys = {
  all: ROOT,
  list: [...ROOT, "list"] as const,
  camera: (id: string) => [...ROOT, "one", id] as const,
  captures: [...ROOT, "captures"] as const,
  capture: (id: string) => [...ROOT, "capture", id] as const,
  findings: [...ROOT, "findings"] as const,
  report: (query: object) => [...ROOT, "report", query] as const,
  pilot: [...ROOT, "pilot"] as const,
};

export const useShelfCamera = (id: string) =>
  useQuery({
    queryKey: cameraKeys.camera(id),
    queryFn: () => api.get<ShelfCameraDto>(`/shelf-cameras/${id}`),
  });

/** Every camera at the active branch, to name a picture's camera. */
export const useCameraChoices = () =>
  useQuery({
    queryKey: [...cameraKeys.list, "choices"],
    queryFn: () => fetchAllPages<ShelfCameraDto>("/shelf-cameras", { active: "all", sort: "code" }),
  });

export const useShelfCapture = (id: string) =>
  useQuery({
    queryKey: cameraKeys.capture(id),
    queryFn: () => api.get<ShelfCaptureDto>(`/shelf-cameras/captures/${id}`),
  });

export const usePilotReport = (query: { from: string; to: string }, enabled: boolean) =>
  useQuery({
    queryKey: cameraKeys.report(query),
    queryFn: () => api.get<ShelfCameraReportDto>("/shelf-cameras/report", { query }),
    enabled,
  });

/**
 * The pilot store, for those who may read settings; `known: false` for everyone else (the API
 * still refuses a camera outside the pilot and says which store it is).
 */
export function usePilotBranch(): { known: boolean; branchId: string | null } {
  const { can } = useSession();
  const allowed = can("settings.view");
  const settings = useQuery({
    queryKey: cameraKeys.pilot,
    queryFn: () => api.get<SettingDto[]>("/settings"),
    enabled: allowed,
  });
  if (!allowed || !settings.data) return { known: false, branchId: null };
  const pilot = settings.data.find((setting) => setting.key === PILOT_SETTING);
  return { known: true, branchId: typeof pilot?.value === "string" ? pilot.value : null };
}

/** Every write changes a camera, its findings or the report: refresh them all. */
export function useCameraMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: cameraKeys.all });
      await queryClient.invalidateQueries({ queryKey: workflowKeys.all });
    },
  });
}
