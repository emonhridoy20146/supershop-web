"use client";

import type { MapPlaceDto, MapSuggestionDto } from "@supershop/shared";
import { LocateFixed, MapPin } from "lucide-react";
import { useState } from "react";
import { EntityPicker } from "@/components/entity-picker";
import { Field } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** The map service needs a couple of letters before it suggests anything. */
const QUERY_MIN = 2;
/** How long "use my location" waits for the device before giving up. */
const LOCATE_TIMEOUT_MS = 10_000;

const suggest = async (q: string): Promise<readonly MapSuggestionDto[]> =>
  q.length < QUERY_MIN ? [] : api.get<MapSuggestionDto[]>("/maps/autocomplete", { query: { q } });

const placeOf = (placeId: string) =>
  api.get<MapPlaceDto>(`/maps/places/${encodeURIComponent(placeId)}`);

/** Where the device is, or why it cannot say. */
function devicePosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This device cannot share its location"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: LOCATE_TIMEOUT_MS });
  });
}

/**
 * INT-11 (D-171): find the address on the map, or take the device's location, and fill the
 * address fields from it (with the pin). Typing the address by hand still works when the map
 * service is off or knows nothing.
 */
export function AddressSearch({
  prefix,
  onPick,
  label = "Find the address on the map",
  hint = "Type a road, market or landmark, then choose it.",
  filled = (place) => `Filled from the map: ${place.text}. Check the house and road.`,
}: {
  prefix: string;
  onPick: (place: MapPlaceDto) => void;
  label?: string;
  hint?: string;
  /** What to say once a place is taken. */
  filled?: (place: MapPlaceDto) => string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = async (find: () => Promise<MapPlaceDto>) => {
    setBusy(true);
    setMessage(null);
    try {
      const place = await find();
      onPick(place);
      setMessage(filled(place));
    } catch {
      setMessage("The map could not find that place. Type the address below.");
    } finally {
      setBusy(false);
    }
  };
  const locate = async () => {
    try {
      const position = await devicePosition();
      const { latitude: lat, longitude: lng } = position.coords;
      await run(() => api.get<MapPlaceDto>("/maps/reverse", { query: { lat, lng } }));
    } catch {
      setMessage("Your location is not available. Search or type the address instead.");
    }
  };
  const id = `${prefix}-map`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field id={id} label={label} hint={hint} className="flex-1">
          <EntityPicker<MapSuggestionDto>
            id={id}
            value={null}
            onChange={(suggestion) => {
              if (suggestion) void run(() => placeOf(suggestion.placeId));
            }}
            search={suggest}
            getKey={(suggestion) => suggestion.placeId}
            renderOption={(suggestion) => (
              <span className="flex flex-col">
                <span>{suggestion.text}</span>
                {suggestion.secondary ? (
                  <span className="text-xs text-muted-foreground">{suggestion.secondary}</span>
                ) : null}
              </span>
            )}
            renderValue={(suggestion) => suggestion.text}
            placeholder="Search the map"
            queryKey={["maps", "autocomplete"]}
            disabled={busy}
          />
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void locate()}
        >
          <LocateFixed aria-hidden />
          Use my location
        </Button>
      </div>
      {message ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
          <MapPin className="size-4 shrink-0" aria-hidden />
          {message}
        </p>
      ) : null}
    </div>
  );
}
