"use client";

import type { PickLineBody, PickListDto } from "@supershop/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isOffline } from "./putaway-queue";

/**
 * 05 §6 offline-tolerant scans for picking: a line confirmed with no signal is kept on the phone
 * and sent when the signal returns. Sending a line again only sets its count again, so a repeat
 * is harmless; the server still checks the bin and the product when it arrives.
 */
export interface QueuedPick {
  readonly listId: string;
  readonly lineId: string;
  readonly body: PickLineBody;
  readonly label: string;
  readonly queuedAt: string;
  readonly error?: string;
}

const KEY = "supershop.handheld.pick-queue";

const isQueuedPick = (entry: unknown): entry is QueuedPick => {
  if (typeof entry !== "object" || entry === null) return false;
  const value = entry as Partial<QueuedPick>;
  return (
    typeof value.listId === "string" &&
    typeof value.lineId === "string" &&
    typeof value.label === "string" &&
    typeof value.body === "object" &&
    value.body !== null &&
    Number.isInteger(value.body.pickedMilli) &&
    typeof value.body.productCode === "string"
  );
};

export function parsePickQueue(raw: string | null): QueuedPick[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isQueuedPick) : [];
  } catch {
    return [];
  }
}

/** One entry per line: a later count of the same line replaces the earlier one. */
export function enqueuePick(queue: readonly QueuedPick[], entry: QueuedPick): QueuedPick[] {
  return [...queue.filter((queued) => queued.lineId !== entry.lineId), entry];
}

function load(): QueuedPick[] {
  try {
    return parsePickQueue(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function save(queue: readonly QueuedPick[]) {
  try {
    if (queue.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(queue));
  } catch {
    // Storage blocked: the queue lives only while the page is open.
  }
}

export function sendPick(entry: Pick<QueuedPick, "listId" | "lineId" | "body">) {
  return api.post<PickListDto>(
    `/pick-lists/${entry.listId}/lines/${entry.lineId}/pick`,
    entry.body,
  );
}

/** The picks waiting on this phone; sent on load, when the signal returns, and on demand. */
export function usePickQueue(onSent: () => void) {
  const [queue, setQueue] = useState<QueuedPick[]>([]);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  }, [onSent]);
  const update = useCallback((next: QueuedPick[]) => {
    save(next);
    setQueue(next);
  }, []);
  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    let current = load();
    let delivered = 0;
    try {
      for (const entry of current.filter((queued) => !queued.error)) {
        try {
          await sendPick(entry);
          current = current.filter((queued) => queued.lineId !== entry.lineId);
          delivered += 1;
        } catch (error) {
          if (isOffline(error)) break;
          current = current.map((queued) =>
            queued.lineId === entry.lineId
              ? { ...queued, error: error instanceof Error ? error.message : "Refused" }
              : queued,
          );
        }
      }
    } finally {
      update(current);
      busy.current = false;
      setSending(false);
      if (delivered > 0) sent.current();
    }
  }, [update]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQueue(load());
      void flush();
    }, 0);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", online);
    };
  }, [flush]);
  return {
    queue,
    sending,
    flush,
    add: (entry: QueuedPick) => update(enqueuePick(load(), entry)),
    dismiss: (lineId: string) => update(load().filter((queued) => queued.lineId !== lineId)),
  };
}
