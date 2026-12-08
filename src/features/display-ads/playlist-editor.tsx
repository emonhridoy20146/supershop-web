"use client";

import {
  businessDateOf,
  DISPLAY_SURFACE_LABELS,
  DISPLAY_SURFACES,
  uuidv7,
  type DisplayPlaylistDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BarChart3, Pause, Play, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, isStale, useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import {
  DAY_NAMES,
  durationText,
  emptyPlaylist,
  formOf,
  move,
  newItem,
  newSchedule,
  playlistBody,
  type ItemForm,
  type PlaylistForm,
  type Problems,
  type ScheduleForm,
} from "./display-ads-model";
import { ActiveBadge, DISPLAY_ADS, DISPLAY_PLAYS, displayAdKeys } from "./playlists";
import { SCREENS, surfacesText, toggleSurface } from "./screens-model";

/** CFD-09 (D-196): a playlist's pictures, and where and when it plays. */

const MAX_ITEMS = 100;
const MAX_SCHEDULES = 50;
const MAX_WINDOWS = 6;
const THUMB_PX = 64;
const NEW_WINDOW = { from: "10:00", to: "14:00" };

function ProblemText({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="text-xs font-medium text-destructive-strong">
      {text}
    </p>
  ) : null;
}

function ItemRow({
  item,
  index,
  count,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  item: ItemForm;
  index: number;
  count: number;
  problems: Problems;
  onChange: (item: ItemForm) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const number = index + 1;
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start">
      <span className="grid size-16 shrink-0 place-content-center overflow-hidden rounded-md border bg-muted/40">
        <Image
          src={item.url}
          alt={item.title || `Picture ${number}`}
          width={THUMB_PX}
          height={THUMB_PX}
          unoptimized
          className="size-full object-contain"
        />
      </span>
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_8rem]">
        <Field
          id={`dp-item-title-${index}`}
          label={`Picture ${number} title`}
          hint="For the report; the brand or offer."
        >
          <Input
            id={`dp-item-title-${index}`}
            value={item.title}
            maxLength={120}
            onChange={(event) => onChange({ ...item, title: event.target.value })}
          />
        </Field>
        <Field
          id={`dp-item-seconds-${index}`}
          label="Seconds"
          error={problems[`items.${index}.durationSeconds`]}
        >
          <Input
            id={`dp-item-seconds-${index}`}
            inputMode="numeric"
            value={item.seconds}
            onChange={(event) => onChange({ ...item, seconds: event.target.value })}
          />
        </Field>
      </div>
      <div className="flex gap-1 sm:flex-col">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Move picture ${number} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Move picture ${number} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove picture ${number}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}

function ScheduleCard({
  schedule,
  index,
  problems,
  branches,
  onChange,
  onRemove,
}: {
  schedule: ScheduleForm;
  index: number;
  problems: Problems;
  branches: readonly { value: string; label: string }[];
  onChange: (schedule: ScheduleForm) => void;
  onRemove: () => void;
}) {
  const number = index + 1;
  const at = `schedules.${index}`;
  const setWindow = (windowIndex: number, change: Partial<{ from: string; to: string }>) =>
    onChange({
      ...schedule,
      windows: schedule.windows.map((entry, position) =>
        position === windowIndex ? { ...entry, ...change } : entry,
      ),
    });
  return (
    <li className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Schedule {number}</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRemove}
          aria-label={`Remove schedule ${number}`}
        >
          <Trash2 aria-hidden />
          Remove
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field id={`dp-branch-${index}`} label="Branch">
          <SelectControl
            id={`dp-branch-${index}`}
            value={schedule.branchId}
            onChange={(branchId) => onChange({ ...schedule, branchId })}
            options={branches}
            placeholder="Every branch"
            noneLabel="Every branch"
          />
        </Field>
        <Field
          id={`dp-priority-${index}`}
          label="Priority"
          hint="0–100. When two playlists could play, the higher wins."
          error={problems[`${at}.priority`]}
        >
          <Input
            id={`dp-priority-${index}`}
            inputMode="numeric"
            value={schedule.priority}
            onChange={(event) => onChange({ ...schedule, priority: event.target.value })}
          />
        </Field>
        <Field id={`dp-starts-${index}`} label="From day" hint="Empty: from now.">
          <Input
            id={`dp-starts-${index}`}
            type="date"
            value={schedule.startsOn}
            onChange={(event) => onChange({ ...schedule, startsOn: event.target.value })}
          />
        </Field>
        <Field
          id={`dp-ends-${index}`}
          label="Until day"
          hint="Empty: no end."
          error={problems[`${at}.endsOn`]}
        >
          <Input
            id={`dp-ends-${index}`}
            type="date"
            value={schedule.endsOn}
            onChange={(event) => onChange({ ...schedule, endsOn: event.target.value })}
          />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <span id={`dp-days-${index}`} className="text-sm font-medium">
          Days
        </span>
        <div className="flex flex-wrap gap-3" role="group" aria-labelledby={`dp-days-${index}`}>
          {DAY_NAMES.map((day, dayIndex) => {
            const value = dayIndex + 1;
            const id = `dp-day-${index}-${value}`;
            return (
              <div key={day} className="flex items-center gap-2">
                <Checkbox
                  id={id}
                  checked={schedule.days.includes(value)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...schedule,
                      days:
                        checked === true
                          ? [...schedule.days, value]
                          : schedule.days.filter((entry) => entry !== value),
                    })
                  }
                />
                <Label htmlFor={id} className="font-normal">
                  {day}
                </Label>
              </div>
            );
          })}
        </div>
        <ProblemText text={problems[`${at}.daysOfWeek`]} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Hours</span>
        <ul className="flex flex-col gap-2">
          {schedule.windows.map((window, windowIndex) => (
            <li key={windowIndex} className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={`Schedule ${number} hours ${windowIndex + 1} from`}
                type="time"
                value={window.from}
                onChange={(event) => setWindow(windowIndex, { from: event.target.value })}
                className="w-32"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                aria-label={`Schedule ${number} hours ${windowIndex + 1} to`}
                type="time"
                value={window.to}
                onChange={(event) => setWindow(windowIndex, { to: event.target.value })}
                className="w-32"
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove hours ${windowIndex + 1} of schedule ${number}`}
                onClick={() =>
                  onChange({
                    ...schedule,
                    windows: schedule.windows.filter((_, position) => position !== windowIndex),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
              <ProblemText text={problems[`${at}.windows.${windowIndex}.to`]} />
            </li>
          ))}
        </ul>
        {schedule.windows.length < MAX_WINDOWS ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => onChange({ ...schedule, windows: [...schedule.windows, NEW_WINDOW] })}
          >
            <Plus aria-hidden />
            Add hours
          </Button>
        ) : null}
        <p className="text-xs text-muted-foreground">
          No hours: all day on the chosen days. Hours past midnight run into the next day (Dhaka
          time).
        </p>
      </div>
    </li>
  );
}

/** The report for this playlist, from the day it was made to today (today's plays included). */
function playsHref(playlist: DisplayPlaylistDto): string {
  const from = businessDateOf(new Date(playlist.createdAt));
  const to = businessDateOf(new Date());
  return `${DISPLAY_PLAYS}?playlistId=${playlist.id}&from=${from}&to=${to}`;
}

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this playlist meanwhile. Reload the page to see their changes."
    : errorMessage(error);
}

export function PlaylistEditor({ playlist }: { playlist?: DisplayPlaylistDto }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const branchesQuery = useAllBranches("active");
  const [form, setForm] = useState<PlaylistForm>(() =>
    playlist ? formOf(playlist) : emptyPlaylist(),
  );
  const [touched, setTouched] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [newId] = useState(uuidv7);
  const set = (change: Partial<PlaylistForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setTouched(true);
  };
  const save = useMutation({
    mutationFn: async (body: ReturnType<typeof playlistBody> & { ok: true }) => {
      if (!playlist) return api.post<DisplayPlaylistDto>("/display-playlists", body.body);
      const { name, isActive, surfaces, items, schedules } = body.body;
      return api.patch<DisplayPlaylistDto>(`/display-playlists/${playlist.id}`, {
        name,
        isActive,
        surfaces,
        items,
        schedules,
        ifUnmodifiedSince: playlist.updatedAt,
      });
    },
    onSuccess: async (saved) => {
      setTouched(false);
      await queryClient.invalidateQueries({ queryKey: displayAdKeys.all });
      toast.success(playlist ? "Playlist saved" : `${saved.name} created`);
      if (!playlist) router.push(`${DISPLAY_ADS}/${saved.id}`);
    },
  });
  const branches = (branchesQuery.data ?? []).map((branch) => ({
    value: branch.id,
    label: branch.name,
  }));
  const loopSeconds = form.items.reduce((total, item) => {
    const seconds = Number(item.seconds);
    return Number.isFinite(seconds) ? total + seconds : total;
  }, 0);

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        const result = playlistBody(form, playlist?.id ?? newId);
        setProblems(result.ok ? {} : result.problems);
        if (result.ok) save.mutate(result);
      }}
      dirty={touched && !save.isSuccess}
      pending={save.isPending}
      submitLabel={playlist ? "Save playlist" : "Create playlist"}
      onCancel={() => router.push(playlist ? `${DISPLAY_ADS}/${playlist.id}` : DISPLAY_ADS)}
      error={<FormError message={save.isError ? saveError(save.error) : null} />}
    >
      <FormSection title="Playlist">
        <Field id="dp-name" label="Name" required error={problems.name}>
          <Input
            id="dp-name"
            value={form.name}
            maxLength={120}
            onChange={(event) => set({ name: event.target.value })}
          />
        </Field>
        <SwitchRow
          id="dp-active"
          label="Active"
          description="A paused playlist keeps its schedules but plays nowhere."
          checked={form.isActive}
          onCheckedChange={(isActive) => set({ isActive })}
        />
        <div className="flex flex-col gap-2 md:col-span-2">
          <span id="dp-surfaces" className="text-sm font-medium">
            Plays on
          </span>
          <div className="flex flex-wrap gap-4" role="group" aria-labelledby="dp-surfaces">
            {DISPLAY_SURFACES.map((surface) => (
              <div key={surface} className="flex items-center gap-2">
                <Checkbox
                  id={`dp-surface-${surface}`}
                  checked={form.surfaces.includes(surface)}
                  onCheckedChange={(checked) =>
                    set({
                      surfaces: toggleSurface(
                        form.surfaces,
                        surface,
                        checked === true,
                        DISPLAY_SURFACES,
                      ),
                    })
                  }
                />
                <Label htmlFor={`dp-surface-${surface}`} className="font-normal">
                  {DISPLAY_SURFACE_LABELS[surface]}
                </Label>
              </div>
            ))}
          </div>
          <ProblemText text={problems.surfaces} />
          <p className="text-xs text-muted-foreground">
            Customer displays face the customer at each counter. In-store screens hang on the shop
            floor; register them under{" "}
            <Link href={SCREENS} className="underline underline-offset-4">
              Screens
            </Link>
            .
          </p>
        </div>
      </FormSection>
      <FormSection
        title="Pictures"
        description={`Shown in this order, each for its seconds. One round: ${durationText(loopSeconds)}.`}
      >
        <div className="flex flex-col gap-3 md:col-span-2">
          {form.items.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No pictures yet. Landscape pictures fill the customer display and wide screens best.
            </p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Pictures">
              {form.items.map((item, index) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  index={index}
                  count={form.items.length}
                  problems={problems}
                  onChange={(next) =>
                    set({ items: form.items.map((entry) => (entry.id === item.id ? next : entry)) })
                  }
                  onMove={(delta) => set({ items: move(form.items, index, delta) })}
                  onRemove={() =>
                    set({ items: form.items.filter((entry) => entry.id !== item.id) })
                  }
                />
              ))}
            </ul>
          )}
          <ProblemText text={problems.items} />
          <div>
            <ImageUploadButton
              purpose="display_image"
              size="sm"
              disabled={form.items.length >= MAX_ITEMS}
              onUploaded={(file) => set({ items: [...form.items, newItem(file)] })}
            >
              Add a picture
            </ImageUploadButton>
          </div>
        </div>
      </FormSection>
      <FormSection
        title="Where and when"
        description="Counters play the live playlist between bills and screens play it all day, both even offline. With no schedule the playlist plays nowhere."
      >
        <div className="flex flex-col gap-3 md:col-span-2">
          <ul className="flex flex-col gap-3" aria-label="Schedules">
            {form.schedules.map((schedule, index) => (
              <ScheduleCard
                key={schedule.key}
                schedule={schedule}
                index={index}
                problems={problems}
                branches={branches}
                onChange={(next) =>
                  set({
                    schedules: form.schedules.map((entry) =>
                      entry.key === schedule.key ? next : entry,
                    ),
                  })
                }
                onRemove={() =>
                  set({ schedules: form.schedules.filter((entry) => entry.key !== schedule.key) })
                }
              />
            ))}
          </ul>
          {form.schedules.length < MAX_SCHEDULES ? (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => set({ schedules: [...form.schedules, newSchedule()] })}
            >
              <Plus aria-hidden />
              Add a schedule
            </Button>
          ) : null}
        </div>
      </FormSection>
    </FormLayout>
  );
}

export function NewPlaylistPage() {
  return (
    <>
      <PageHeader
        title="New playlist"
        breadcrumbs={[{ label: "Screen ads", href: DISPLAY_ADS }, { label: "New playlist" }]}
      />
      <PlaylistEditor />
    </>
  );
}

export function PlaylistPage({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: displayAdKeys.one(id),
    queryFn: () => api.get<DisplayPlaylistDto>(`/display-playlists/${id}`),
  });
  const toggle = useMutation({
    mutationFn: (playlist: DisplayPlaylistDto) =>
      api.patch<DisplayPlaylistDto>(`/display-playlists/${playlist.id}`, {
        isActive: !playlist.isActive,
        ifUnmodifiedSince: playlist.updatedAt,
      }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: displayAdKeys.all });
      toast.success(saved.isActive ? "Playlist resumed" : "Playlist paused");
    },
    onError: (error) => toast.error(saveError(error)),
  });
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const playlist = query.data;
  return (
    <>
      <PageHeader
        title={playlist.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ActiveBadge active={playlist.isActive} />
            {playlist.items.length} {playlist.items.length === 1 ? "picture" : "pictures"} ·{" "}
            {durationText(playlist.loopSeconds)} a round ·{" "}
            {surfacesText(playlist.surfaces, DISPLAY_SURFACE_LABELS)}
          </span>
        }
        breadcrumbs={[{ label: "Screen ads", href: DISPLAY_ADS }, { label: playlist.name }]}
        actions={[
          {
            label: "Proof of play",
            icon: BarChart3,
            onSelect: () => router.push(playsHref(playlist)),
          },
          {
            label: playlist.isActive ? "Pause" : "Resume",
            icon: playlist.isActive ? Pause : Play,
            disabled: toggle.isPending,
            onSelect: () => toggle.mutate(playlist),
          },
        ]}
      />
      {/* Re-mounted per version, so a pause or a save shows the stored values. */}
      <PlaylistEditor key={playlist.updatedAt} playlist={playlist} />
    </>
  );
}
