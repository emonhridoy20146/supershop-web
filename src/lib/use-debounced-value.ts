"use client";

import { useEffect, useState } from "react";

/** The value after it stopped changing for `delay` ms (search inputs, 05 §6 FilterBar: 250 ms). */
export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
