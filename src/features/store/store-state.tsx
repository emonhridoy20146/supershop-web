"use client";

import {
  addPaisa,
  lineAmount,
  milliQty,
  paisa,
  type MeDto,
  type SaleType,
  type StoreBranchDto,
  type StoreCartDto,
  type SubstitutionPreference,
} from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMe } from "@/features/auth/api";
import { storeApi, storeKeys, useStoreBranches } from "./api";
import type { StoreItem } from "./model";

/** A cart line as the browser keeps it: enough to show it before the server prices it. */
export interface CartEntry {
  readonly variantId: string;
  readonly qtyMilli: number;
  readonly name: string;
  readonly unitLabel: string;
  readonly saleType: SaleType;
  readonly pricePaisa: number;
  readonly imageUrl: string | null;
  /** The product page; empty for a line that came from the server cart. */
  readonly slug: string;
  /** ONL-19: this product's own choice if it runs out; else the order's. */
  readonly substitution?: SubstitutionPreference;
}

export interface LocalCart {
  readonly branchId: string | null;
  readonly lines: readonly CartEntry[];
}

const CART_KEY = "supershop.store.cart";
const BRANCH_KEY = "supershop.store.branch";
const EMPTY: LocalCart = { branchId: null, lines: [] };

/** The cart with one line set to a quantity (0 removes it), keeping the order lines were added. */
export function withQty(cart: LocalCart, item: StoreItem, qtyMilli: number): LocalCart {
  const others = cart.lines.filter((line) => line.variantId !== item.variantId);
  if (qtyMilli <= 0) return { ...cart, lines: others };
  const index = cart.lines.findIndex((line) => line.variantId === item.variantId);
  const substitution = cart.lines[index]?.substitution;
  const entry: CartEntry = {
    variantId: item.variantId,
    qtyMilli,
    name: item.name,
    unitLabel: item.unitLabel,
    saleType: item.saleType,
    pricePaisa: item.pricePaisa,
    imageUrl: item.imageUrl,
    slug: item.slug,
    ...(substitution ? { substitution } : {}),
  };
  if (index < 0) return { ...cart, lines: [...others, entry] };
  const lines = [...cart.lines];
  lines[index] = entry;
  return { ...cart, lines };
}

/** ONL-19: one line's own choice if it runs out; null follows the order's choice. */
export function withSubstitution(
  cart: LocalCart,
  variantId: string,
  substitution: SubstitutionPreference | null,
): LocalCart {
  return {
    ...cart,
    lines: cart.lines.map((line) => {
      if (line.variantId !== variantId) return line;
      const rest: CartEntry = {
        variantId: line.variantId,
        qtyMilli: line.qtyMilli,
        name: line.name,
        unitLabel: line.unitLabel,
        saleType: line.saleType,
        pricePaisa: line.pricePaisa,
        imageUrl: line.imageUrl,
        slug: line.slug,
      };
      return substitution ? { ...rest, substitution } : rest;
    }),
  };
}

/** The lines as PUT /store/cart takes them. */
export function cartLinesBody(lines: readonly CartEntry[]) {
  return lines.map((line) => ({
    variantId: line.variantId,
    qtyMilli: line.qtyMilli,
    ...(line.substitution ? { substitution: line.substitution } : {}),
  }));
}

/** Shelf price × quantity over the lines; the checkout quote has the real total. */
export function cartSubtotal(lines: readonly CartEntry[]): number {
  return addPaisa(
    paisa(0),
    ...lines.map((line) => lineAmount(paisa(line.pricePaisa), milliQty(line.qtyMilli))),
  );
}

/** Weighed and measured lines read from their unit; everything else is sold by the piece. */
export function saleTypeOfUnit(unitCode: string): SaleType {
  const code = unitCode.toLowerCase();
  if (code === "kg" || code === "g") return "weight";
  if (code === "l" || code === "ltr" || code === "ml") return "volume";
  return "piece";
}

/** The server's cart as browser lines (after signing in on another device). */
export function cartFromServer(cart: StoreCartDto): LocalCart {
  return {
    branchId: cart.branchId,
    lines: cart.lines.map((line) => ({
      variantId: line.variantId,
      qtyMilli: line.qtyMilli,
      name:
        line.variantName && line.variantName !== line.productName
          ? `${line.productName} — ${line.variantName}`
          : line.productName,
      unitLabel: line.unitCode === "pc" ? "per piece" : `per ${line.unitCode}`,
      saleType: saleTypeOfUnit(line.unitCode),
      pricePaisa: line.unitPricePaisa,
      imageUrl: line.imageUrl,
      slug: "",
      ...(line.substitution ? { substitution: line.substitution } : {}),
    })),
  };
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the cart still works for this visit.
  }
}

function isCart(value: unknown): value is LocalCart {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as LocalCart).lines) &&
    (value as LocalCart).lines.every(
      (line) => typeof line.variantId === "string" && Number.isSafeInteger(line.qtyMilli),
    )
  );
}

export interface StoreState {
  readonly branches: readonly StoreBranchDto[];
  readonly branchesLoading: boolean;
  readonly branchesError: unknown;
  readonly retryBranches: () => void;
  readonly branch: StoreBranchDto | null;
  readonly setBranch: (id: string) => void;
  readonly customer: NonNullable<MeDto["customer"]> | null;
  readonly cart: LocalCart;
  readonly count: number;
  readonly subtotalPaisa: number;
  readonly qtyOf: (variantId: string) => number;
  readonly setQty: (item: StoreItem, qtyMilli: number) => void;
  readonly setSubstitution: (variantId: string, choice: SubstitutionPreference | null) => void;
  readonly clear: () => void;
  /** Takes the server's cart as it is (after "order again"); nothing is sent back. */
  readonly adoptServerCart: (cart: StoreCartDto) => void;
  /** The server could not save the last change to a signed-in cart. */
  readonly syncError: unknown;
}

const StoreContext = createContext<StoreState | null>(null);

/** The storefront's state: the branch shopped at and the cart (kept on the server once signed in). */
export function StoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useMe();
  const branches = useStoreBranches();
  const customer = me.data?.user.type === "customer" ? (me.data.customer ?? null) : null;
  const [cart, setCart] = useState<LocalCart>(EMPTY);
  const [chosen, setChosen] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [syncError, setSyncError] = useState<unknown>(null);
  const syncedFor = useRef<string | null>(null);
  const pending = useRef<number | null>(null);

  // Browser storage is read after the first render so server and client render the same.
  useEffect(() => {
    const stored = readJson<unknown>(CART_KEY);
    const timer = window.setTimeout(() => {
      if (isCart(stored)) setCart(stored);
      setChosen(readJson<string>(BRANCH_KEY));
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const list = useMemo(() => branches.data ?? [], [branches.data]);
  const branch =
    list.find((entry) => entry.id === (cart.branchId ?? chosen)) ??
    (list.length === 1 ? (list[0] ?? null) : null);

  /** Sends the cart to the server a moment after the last change (signed-in customers). */
  const push = useCallback(
    (next: LocalCart) => {
      if (!customer || !next.branchId) return;
      if (pending.current !== null) window.clearTimeout(pending.current);
      const branchId = next.branchId;
      pending.current = window.setTimeout(() => {
        pending.current = null;
        storeApi
          .putCart(branchId, cartLinesBody(next.lines))
          .then((saved) => {
            setSyncError(null);
            queryClient.setQueryData(storeKeys.cart, saved);
            // A quote made before this save priced the old cart.
            void queryClient.invalidateQueries({ queryKey: ["store", "quote"] });
          })
          .catch((error: unknown) => setSyncError(error));
      }, 400);
    },
    [customer, queryClient],
  );

  const save = useCallback(
    (next: LocalCart) => {
      setCart(next);
      writeJson(CART_KEY, next.lines.length > 0 ? next : null);
      push(next);
    },
    [push],
  );

  // On signing in: the cart made as a guest replaces the saved one; otherwise the saved one
  // (from another device) is brought in (D-120: there is no server cart for guests).
  useEffect(() => {
    if (!loaded || !customer || syncedFor.current === customer.id) return;
    syncedFor.current = customer.id;
    if (cart.lines.length > 0 && cart.branchId) {
      push(cart);
      return;
    }
    storeApi
      .cart()
      .then((server) => {
        queryClient.setQueryData(storeKeys.cart, server);
        if (server.lines.length > 0) {
          const next = cartFromServer(server);
          setCart(next);
          writeJson(CART_KEY, next);
        }
      })
      .catch((error: unknown) => setSyncError(error));
  }, [cart, customer, loaded, push, queryClient]);

  const setBranch = useCallback(
    (id: string) => {
      setChosen(id);
      writeJson(BRANCH_KEY, id);
      // A cart belongs to one branch: its prices and stock are that branch's.
      if (cart.branchId !== id) save({ branchId: id, lines: [] });
    },
    [cart.branchId, save],
  );

  const value = useMemo<StoreState>(
    () => ({
      branches: list,
      branchesLoading: branches.isPending,
      branchesError: branches.error,
      retryBranches: () => void branches.refetch(),
      branch,
      setBranch,
      customer,
      cart,
      count: cart.lines.length,
      subtotalPaisa: cartSubtotal(cart.lines),
      qtyOf: (variantId) => cart.lines.find((line) => line.variantId === variantId)?.qtyMilli ?? 0,
      setQty: (item, qtyMilli) =>
        save(withQty({ ...cart, branchId: cart.branchId ?? branch?.id ?? null }, item, qtyMilli)),
      setSubstitution: (variantId, choice) => save(withSubstitution(cart, variantId, choice)),
      clear: () => save({ branchId: cart.branchId, lines: [] }),
      adoptServerCart: (server) => {
        const next = cartFromServer(server);
        setCart(next);
        writeJson(CART_KEY, next.lines.length > 0 ? next : null);
        if (next.branchId) {
          setChosen(next.branchId);
          writeJson(BRANCH_KEY, next.branchId);
        }
        queryClient.setQueryData(storeKeys.cart, server);
      },
      syncError,
    }),
    [branch, branches, cart, customer, list, queryClient, save, setBranch, syncError],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreState {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore() must be used inside <StoreProvider>");
  return store;
}
