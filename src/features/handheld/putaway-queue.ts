"use client";

import type { PutawayTaskDto } from "@supershop/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";

/**
 * 05 §6 "offline-tolerant queue for scans": a put-away confirmed while the handheld has no signal
 * is kept on the device and sent when it is back. Completing a task is safe to send twice (the
 * API returns the done task when the same bin is sent again).
 */
export interface QueuedPutaway {
  readonly taskId: string;
  readonly binId: string;
  readonly binCode: string;
  /** Omitted when the whole task went into the bin. */
  readonly qtyMilli?: number;
  readonly label: string;
  readonly queuedAt: string;
  /** Set when the server refused it once it was reachable: shown to the person, not resent. */
  readonly error?: string;
}

const KEY = "supershop.handheld.putaway-queue";

/** Reads the stored queue; anything unreadable is dropped rather than breaking the screen. */
export function parseQueue(raw: string | null): QueuedPutaway[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (entry): entry is QueuedPutaway =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as QueuedPutaway).taskId === "string" &&
        typeof (entry as QueuedPutaway).binId === "string" &&
        typeof (entry as QueuedPutaway).binCode === "string" &&
        typeof (entry as QueuedPutaway).label === "string" &&
        ((entry as QueuedPutaway).qtyMilli === undefined ||
          Number.isInteger((entry as QueuedPutaway).qtyMilli)),
    );
  } catch {
    return [];
  }
}

/** Adds a put-away, replacing an earlier one for the same task. */
export function enqueue(queue: readonly QueuedPutaway[], entry: QueuedPutaway): QueuedPutaway[] {
  return [...queue.filter((queued) => queued.taskId !== entry.taskId), entry];
}

/** A request that never reached the server (no signal), as opposed to one it refused. */
export function isOffline(error: unknown): boolean {
  return error instanceof ApiError ? error.status === 0 : error instanceof TypeError;
}

function load(): QueuedPutaway[] {
  try {
    return parseQueue(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function save(queue: readonly QueuedPutaway[]) {
  try {
    if (queue.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(queue));
  } catch {
    // Storage is blocked (private window): the queue lives only while the page is open.
  }
}

export function completePutaway(entry: Pick<QueuedPutaway, "taskId" | "binId" | "qtyMilli">) {
  return api.post<PutawayTaskDto>(`/putaway-tasks/${entry.taskId}/complete`, {
    binId: entry.binId,
    ...(entry.qtyMilli === undefined ? {} : { qtyMilli: entry.qtyMilli }),
  });
}

/** The queue on this device, sent on load, when the signal returns, and on demand. */
export function usePutawayQueue(onSent: () => void) {
  const [queue, setQueue] = useState<QueuedPutaway[]>([]);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  }, [onSent]);

  const update = useCallback((next: QueuedPutaway[]) => {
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
          await completePutaway(entry);
          current = current.filter((queued) => queued.taskId !== entry.taskId);
          delivered += 1;
        } catch (error) {
          if (isOffline(error)) break;
          current = current.map((queued) =>
            queued.taskId === entry.taskId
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
    // Read what an earlier visit left, then try to send it.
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
    add: (entry: QueuedPutaway) => update(enqueue(load(), entry)),
    dismiss: (taskId: string) => update(load().filter((queued) => queued.taskId !== taskId)),
  };
}
