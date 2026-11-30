import {
  isUnreachable,
  PosDataError,
  type OfflineQueueState,
  type PosOfflineQueue,
  type QueuedBill,
  type ReceiptHeader,
} from "@supershop/pos-ui";
import type { ReceiptDto } from "@supershop/shared";

/**
 * POS-28 (D-094): the web counter's outbox. Bills the server could not be reached for are kept
 * in IndexedDB (they survive a closed tab or a restarted PC) and uploaded in the order they were
 * sold: every 10 seconds while any wait, at once when the browser comes back online, with a
 * backoff of 5 seconds doubling to 5 minutes per bill. The server accepts a repeated bill id as
 * the same sale, so a retry is always safe. A refusal is kept for a manager and not sent again.
 */

export interface OutboxStore {
  all(): Promise<QueuedBill[]>;
  put(bill: QueuedBill): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = "supershop-pos";
const STORE = "offline-bills";

function request<T>(open: () => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = open();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Browser storage failed"));
  });
}

/** The browser's durable store; one database per origin, shared by every tab. */
export function indexedDbStore(): OutboxStore {
  let database: Promise<IDBDatabase> | null = null;
  const db = () => {
    database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE))
          open.result.createObjectStore(STORE, { keyPath: "id" });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error("Browser storage is not available"));
    });
    return database;
  };
  const store = async (mode: IDBTransactionMode) =>
    (await db()).transaction(STORE, mode).objectStore(STORE);
  return {
    all: async () => {
      const source = await store("readonly");
      return request(() => source.getAll() as IDBRequest<QueuedBill[]>);
    },
    put: async (bill) => {
      const target = await store("readwrite");
      await request(() => target.put(bill));
    },
    remove: async (id) => {
      const target = await store("readwrite");
      await request(() => target.delete(id));
    },
  };
}

/** For tests and browsers without IndexedDB (then bills last only while the tab is open). */
export function memoryStore(initial: readonly QueuedBill[] = []): OutboxStore {
  const rows = new Map(initial.map((bill) => [bill.id, bill]));
  return {
    all: async () => [...rows.values()],
    put: async (bill) => {
      rows.set(bill.id, bill);
    },
    remove: async (id) => {
      rows.delete(id);
    },
  };
}

export const BACKOFF_START_MS = 5_000;
export const BACKOFF_CAP_MS = 300_000;
export const LOOP_MS = 10_000;

/** Wait before the next try after `attempts` failed ones: 5 s, 10 s, 20 s … 5 min. */
export function backoffMs(attempts: number): number {
  return Math.min(BACKOFF_CAP_MS, BACKOFF_START_MS * 2 ** Math.max(0, attempts - 1));
}

const HEADER_KEY = "supershop.pos.receiptHeader:";

/** Statuses that refuse the bill itself: invalid, conflicting, or a business rule. */
const REFUSALS = [400, 409, 422];

export class OfflineOutbox implements PosOfflineQueue {
  private state: OfflineQueueState = { online: true, bills: [], uploading: false };
  private readonly listeners = new Set<() => void>();
  private readonly notBefore = new Map<string, number>();
  private running: Promise<void> | null = null;
  private loaded: Promise<void>;

  constructor(
    private readonly options: {
      readonly store: OutboxStore;
      readonly userId: string;
      readonly branchId: string;
      readonly upload: (bill: QueuedBill) => Promise<unknown>;
      readonly now?: () => number;
    },
  ) {
    this.loaded = this.reload();
  }

  private now() {
    return this.options.now?.() ?? Date.now();
  }

  private set(patch: Partial<OfflineQueueState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private async reload() {
    const bills = await this.options.store.all().catch(() => []);
    bills.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    this.set({ bills });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.state;

  /** What the other calls of the data source learnt about the connection. */
  setOnline = (online: boolean) => {
    if (this.state.online === online) return;
    this.set({ online });
    if (online) void this.uploadNow();
  };

  add = async (bill: QueuedBill) => {
    await this.loaded;
    await this.options.store.put(bill);
    this.set({
      online: false,
      bills: [...this.state.bills.filter((entry) => entry.id !== bill.id), bill],
    });
    this.notBefore.set(bill.id, this.now() + BACKOFF_START_MS);
  };

  discard = async (id: string) => {
    const bill = this.state.bills.find((entry) => entry.id === id);
    if (!bill?.refused) throw new PosDataError("Only a refused bill can be removed");
    await this.options.store.remove(id);
    this.set({ bills: this.state.bills.filter((entry) => entry.id !== id) });
  };

  receiptHeader = (): ReceiptHeader | null => {
    try {
      const raw = window.localStorage.getItem(HEADER_KEY + this.options.branchId);
      return raw ? (JSON.parse(raw) as ReceiptHeader) : null;
    } catch {
      return null;
    }
  };

  /** Keeps the shop's name and address from a receipt the server sent, for offline receipts. */
  rememberReceipt = (receipt: ReceiptDto) => {
    try {
      const header: ReceiptHeader = {
        business: receipt.business,
        branch: receipt.branch,
        mushak: receipt.mushak,
      };
      window.localStorage.setItem(HEADER_KEY + this.options.branchId, JSON.stringify(header));
    } catch {
      // Offline receipts fall back to the branch name.
    }
  };

  /** Sends this cashier's waiting bills, oldest first; `force` ignores the backoff. */
  uploadNow = (force = true): Promise<void> => {
    this.running ??= this.run(force).finally(() => {
      this.running = null;
      this.set({ uploading: false });
    });
    return this.running;
  };

  private async run(force: boolean) {
    await this.loaded;
    const mine = this.state.bills.filter(
      (bill) => !bill.refused && bill.userId === this.options.userId,
    );
    if (mine.length === 0) return;
    this.set({ uploading: true });
    for (const bill of mine) {
      if (!force && (this.notBefore.get(bill.id) ?? 0) > this.now()) return;
      try {
        await this.options.upload(bill);
        await this.options.store.remove(bill.id);
        this.notBefore.delete(bill.id);
        this.set({ online: true, bills: this.state.bills.filter((entry) => entry.id !== bill.id) });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Upload failed";
        // Only a decision on the bill itself is final; a lapsed sign-in (401) is retried.
        const refused =
          error instanceof PosDataError && REFUSALS.includes(error.status)
            ? { rule: error.rule, message, at: new Date(this.now()).toISOString() }
            : null;
        const updated: QueuedBill = {
          ...bill,
          attempts: bill.attempts + 1,
          lastError: message,
          refused,
        };
        await this.options.store.put(updated).catch(() => undefined);
        this.set({
          bills: this.state.bills.map((entry) => (entry.id === bill.id ? updated : entry)),
          ...(isUnreachable(error) ? { online: false } : {}),
        });
        // A refusal does not hold up the next bill; anything else keeps the order.
        if (refused) continue;
        this.notBefore.set(bill.id, this.now() + backoffMs(updated.attempts));
        return;
      }
    }
  }

  /** Runs the loop until the returned function is called. */
  start(): () => void {
    const tick = () => {
      if (this.state.bills.some((bill) => !bill.refused && bill.userId === this.options.userId))
        void this.uploadNow(false);
    };
    const timer = window.setInterval(tick, LOOP_MS);
    const online = () => void this.uploadNow(true);
    window.addEventListener("online", online);
    void this.loaded.then(tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", online);
    };
  }
}
