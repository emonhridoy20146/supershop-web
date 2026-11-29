"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-browser display preferences: theme and table density (docs/05-design-system.md §3, §6a).
 * /theme-init.js applies them before the first paint; these hooks keep React in step.
 */
export type ThemePreference = "light" | "dark" | "system";
export type Density = "comfortable" | "compact";

const THEME_KEY = "supershop.theme";
const DENSITY_KEY = "supershop.density";
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or storage disabled: the choice still applies to this page.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", listener);
  };
}

function resolve(preference: ThemePreference): "light" | "dark" {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function themeSnapshot(): ThemePreference {
  const saved = read(THEME_KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, themeSnapshot, () => "system" as const);
  const setPreference = useCallback((next: ThemePreference) => {
    write(THEME_KEY, next);
    document.documentElement.setAttribute("data-theme", resolve(next));
  }, []);
  return { preference, setPreference };
}

function densitySnapshot(): Density {
  return read(DENSITY_KEY) === "compact" ? "compact" : "comfortable";
}

export function useDensity() {
  const density = useSyncExternalStore(subscribe, densitySnapshot, () => "comfortable" as const);
  const setDensity = useCallback((next: Density) => {
    write(DENSITY_KEY, next);
    if (next === "compact") document.documentElement.setAttribute("data-density", "compact");
    else document.documentElement.removeAttribute("data-density");
  }, []);
  return { density, setDensity };
}

const SIDEBAR_KEY = "supershop.sidebar.collapsed";

function sidebarSnapshot(): boolean {
  return read(SIDEBAR_KEY) === "1";
}

/** Whether the desktop sidebar is collapsed to a rail (remembered per browser). */
export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, sidebarSnapshot, () => false);
  const toggle = useCallback(() => write(SIDEBAR_KEY, sidebarSnapshot() ? "0" : "1"), []);
  return { collapsed, toggle };
}
