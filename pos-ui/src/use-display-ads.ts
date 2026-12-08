import type { DisplayScheduleDto } from "@supershop/shared";
import { useEffect, useMemo, useState } from "react";
import type { PosDisplayAds } from "./data-source";
import { openDisplayChannel } from "./display";
import {
  browserStore,
  livePlaylist,
  PLAYS_PER_UPLOAD,
  readPlays,
  readSchedule,
  withoutPlays,
  withPlays,
  writePlays,
  writeSchedule,
  type ShownPlaylist,
} from "./display-ads";

const MS_PER_MINUTE = 60_000;
const REFRESH_MINUTES = 5;
/** How often the counter downloads the branch's playlists again. */
const SCHEDULE_REFRESH_MS = REFRESH_MINUTES * MS_PER_MINUTE;
/** How often the counter checks which playlist is live (schedules open and close by the minute). */
const PICK_MS = 30_000;
/** How often waiting plays are uploaded. */
const UPLOAD_MS = 60_000;

/**
 * CFD-09 (D-196): the ad playlist the customer display plays between bills, picked on the counter
 * from the downloaded schedule (kept in the browser, so it plays offline too). The plays the display
 * reports wait in the browser and are uploaded in batches.
 */
export function useDisplayAds(
  ads: PosDisplayAds | undefined,
  branchId: string,
  channelName: string | null,
): ShownPlaylist | null {
  const [schedule, setSchedule] = useState<DisplayScheduleDto | null>(() => {
    const store = browserStore();
    return store ? readSchedule(store, branchId) : null;
  });
  const [now, setNow] = useState(() => Date.now());

  // Download the schedule now and every few minutes; offline, the kept one plays on.
  useEffect(() => {
    if (!ads) return;
    let stopped = false;
    const load = async () => {
      try {
        const next = await ads.schedule();
        if (stopped) return;
        const store = browserStore();
        if (store) writeSchedule(store, next);
        setSchedule(next);
      } catch {
        // Offline or refused: keep the schedule already here.
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), SCHEDULE_REFRESH_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ads, branchId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), PICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Keep every play the display reports; upload them in batches while the server answers.
  useEffect(() => {
    const store = browserStore();
    if (!ads || !channelName || !store) return;
    let uploading = false;
    const upload = async () => {
      const batch = readPlays(store, branchId).slice(0, PLAYS_PER_UPLOAD);
      if (uploading || batch.length === 0) return;
      uploading = true;
      try {
        await ads.recordPlays(batch);
        writePlays(store, branchId, withoutPlays(readPlays(store, branchId), batch));
      } catch {
        // Kept for the next try; a play sent twice is counted once.
      } finally {
        uploading = false;
      }
    };
    const channel = openDisplayChannel(channelName);
    const stop = channel.onPlay((play) => {
      const waiting = withPlays(readPlays(store, branchId), [play]);
      writePlays(store, branchId, waiting);
      if (waiting.length >= PLAYS_PER_UPLOAD) void upload();
    });
    void upload();
    const timer = window.setInterval(() => void upload(), UPLOAD_MS);
    const onOnline = () => void upload();
    window.addEventListener("online", onOnline);
    return () => {
      stop();
      channel.close();
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [ads, branchId, channelName]);

  return useMemo(() => livePlaylist(schedule, branchId, now), [schedule, branchId, now]);
}
