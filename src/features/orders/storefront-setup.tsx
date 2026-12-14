"use client";

import {
  BANNER_PLACEMENTS,
  bannerLinkSchema,
  MAX_FEATURED_PRODUCTS,
  uuidv7,
  type BannerDto,
  type BannerPlacement,
  type BannerState,
  type CatalogSearchResultDto,
  type FeaturedProductDto,
  type FileDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  GalleryHorizontal,
  ImageUp,
  Package,
  Pencil,
  Plus,
  Power,
  Star,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { OnlineShopNav } from "./delivery-setup";
import { instantToLocal, localToInstant, setupKeys, useSetupMutation } from "./setup-api";

export const PLACEMENT_LABELS: Readonly<Record<BannerPlacement, string>> = {
  store_home: "Website home",
  customer_display: "Customer display",
};

const STATE_LABELS: Readonly<Record<BannerState, string>> = {
  live: "Showing now",
  scheduled: "Starts later",
  ended: "Ended",
  inactive: "Off",
};

const STATE_TONES: Readonly<Record<BannerState, "success" | "info" | "neutral">> = {
  live: "success",
  scheduled: "info",
  ended: "neutral",
  inactive: "neutral",
};

/** "From 3 Dec, 10:00 until 10 Dec, 22:00", "Until …", "Always". */
export function windowText(banner: Pick<BannerDto, "startsAt" | "endsAt">): string {
  if (banner.startsAt && banner.endsAt)
    return `${formatDateTime(banner.startsAt)} – ${formatDateTime(banner.endsAt)}`;
  if (banner.startsAt) return `From ${formatDateTime(banner.startsAt)}`;
  if (banner.endsAt) return `Until ${formatDateTime(banner.endsAt)}`;
  return "No end date";
}

/** Why the banner cannot be saved, by field. */
export function bannerProblems(input: {
  title: string;
  imageId: string | null;
  link: string;
  startsAt: string;
  endsAt: string;
}): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!input.title.trim()) problems.title = "Enter a title (read out to screen readers)";
  if (!input.imageId) problems.image = "Upload the picture";
  if (input.link.trim()) {
    const link = bannerLinkSchema.safeParse(input.link);
    if (!link.success) problems.link = link.error.issues[0]?.message ?? "Check the link";
  }
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt)
    problems.endsAt = "The banner must end after it starts";
  return problems;
}

/** A featured list with one product moved up or down one place. */
export function moveItem<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(target, 0, moved);
  return next;
}

function BannerForm({ banner, onDone }: { banner: BannerDto | null; onDone: () => void }) {
  const mutation = useSetupMutation();
  const [id] = useState(() => uuidv7());
  const [title, setTitle] = useState(banner?.title ?? "");
  const [image, setImage] = useState<{ id: string; url: string } | null>(
    banner ? { id: banner.image.id, url: banner.image.url } : null,
  );
  const [link, setLink] = useState(banner?.link ?? "");
  const [placement, setPlacement] = useState<BannerPlacement>(banner?.placement ?? "store_home");
  const [startsAt, setStartsAt] = useState(instantToLocal(banner?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(instantToLocal(banner?.endsAt ?? null));
  const [tried, setTried] = useState(false);
  const problems = bannerProblems({ title, imageId: image?.id ?? null, link, startsAt, endsAt });
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !image) return;
        const fields = {
          title: title.trim(),
          imageFileId: image.id,
          link: link.trim() || null,
          placement,
          startsAt: localToInstant(startsAt),
          endsAt: localToInstant(endsAt),
        };
        mutation.mutate(
          banner
            ? {
                method: "patch",
                path: `/banners/${banner.id}`,
                body: { ...fields, ifUnmodifiedSince: banner.updatedAt },
              }
            : { method: "post", path: "/banners", body: { id, ...fields } },
          {
            onSuccess: () => {
              toast.success(banner ? "Banner saved" : "Banner added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{banner ? "Edit banner" : "Add a banner"}</DialogTitle>
        <DialogDescription>
          A wide picture (about 3 : 1) shown at the top of the website home or on the customer
          display, between the dates you set.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Picture</span>
        {image ? (
          <span className="relative block aspect-[3/1] w-full overflow-hidden rounded-md border bg-muted">
            <Image src={image.url} alt="" fill unoptimized sizes="480px" className="object-cover" />
          </span>
        ) : null}
        <ImageUploadButton
          purpose="banner_image"
          onUploaded={(file: FileDto) => setImage({ id: file.id, url: file.url })}
        >
          <ImageUp aria-hidden />
          {image ? "Change picture" : "Upload picture"}
        </ImageUploadButton>
        {shown("image") ? (
          <p className="text-xs font-medium text-destructive-strong">{shown("image")}</p>
        ) : null}
      </div>
      <Field id="banner-title" label="Title" required error={shown("title")}>
        <Input
          id="banner-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field
        id="banner-link"
        label="Opens (optional)"
        hint="A page of the shop such as /c/… or /p/…, or an https:// address."
        error={shown("link")}
      >
        <Input id="banner-link" value={link} onChange={(event) => setLink(event.target.value)} />
      </Field>
      <Field id="banner-placement" label="Shown on">
        <SelectControl
          id="banner-placement"
          value={placement}
          onChange={(value) => setPlacement(value as BannerPlacement)}
          placeholder="Where"
          options={BANNER_PLACEMENTS.map((value) => ({ value, label: PLACEMENT_LABELS[value] }))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="banner-from" label="From (optional)">
          <Input
            id="banner-from"
            type="datetime-local"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </Field>
        <Field id="banner-until" label="Until (optional)" error={shown("endsAt")}>
          <Input
            id="banner-until"
            type="datetime-local"
            value={endsAt}
            onChange={(event) => setEndsAt(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {banner ? "Save" : "Add banner"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ONL-13: the pictures at the top of the website home and on the customer display. */
export function Banners() {
  const mutation = useSetupMutation();
  const banners = useQuery({
    queryKey: setupKeys.banners,
    queryFn: () => api.get<BannerDto[]>("/banners"),
  });
  const [editing, setEditing] = useState<BannerDto | "new" | null>(null);
  const [removing, setRemoving] = useState<BannerDto | null>(null);
  const rows = [...(banners.data ?? [])].sort(
    (a, b) => a.placement.localeCompare(b.placement) || a.sortOrder - b.sortOrder,
  );
  const switchBanner = (banner: BannerDto) =>
    mutation.mutate(
      {
        method: "post",
        path: `/banners/${banner.id}/${banner.isActive ? "deactivate" : "activate"}`,
        body: banner.isActive ? { reason: "Taken down" } : {},
      },
      { onError: (error) => toast.error(errorMessage(error)) },
    );
  return (
    <>
      <PageHeader
        title="Banners"
        description="Offers and news at the top of the website home and on the counters' customer display."
        primaryAction={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add banner
          </Button>
        }
      />
      <OnlineShopNav />
      {banners.isPending ? (
        <PageSkeleton rows={3} />
      ) : banners.isError ? (
        <ErrorState error={banners.error} onRetry={() => void banners.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={GalleryHorizontal}
          title="No banners"
          description="Add a picture for an offer; the website shows it until the date you set."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((banner) => (
            <li key={banner.id} className="flex flex-col overflow-hidden rounded-lg border bg-card">
              <span className="relative block aspect-[3/1] w-full bg-muted">
                <Image
                  src={banner.image.url}
                  alt=""
                  fill
                  unoptimized
                  sizes="(min-width: 768px) 50vw, 100vw"
                  className="object-cover"
                />
              </span>
              <div className="flex flex-col gap-1 p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{banner.title}</span>
                  <Badge tone={STATE_TONES[banner.state]}>{STATE_LABELS[banner.state]}</Badge>
                </div>
                <span className="text-sm text-muted-foreground">
                  {PLACEMENT_LABELS[banner.placement]} · {windowText(banner)}
                </span>
                {banner.link ? (
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {banner.link}
                  </span>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(banner)}>
                    <Pencil aria-hidden />
                    Edit<span className="sr-only"> {banner.title}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mutation.isPending}
                    onClick={() => switchBanner(banner)}
                  >
                    <Power aria-hidden />
                    {banner.isActive ? "Take down" : "Put up"}
                    <span className="sr-only"> {banner.title}</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoving(banner)}>
                    <Trash2 aria-hidden />
                    Delete<span className="sr-only"> {banner.title}</span>
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <BannerForm
              key={editing === "new" ? "new" : editing.id}
              banner={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
        title={`Delete the banner “${removing?.title ?? ""}”?`}
        description="It is removed for good. Take it down instead to keep it for later."
        confirmLabel="Delete"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!removing) return;
          mutation.mutate(
            { method: "delete", path: `/banners/${removing.id}` },
            {
              onSuccess: () => {
                toast.success("Banner deleted");
                setRemoving(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}

interface FeaturedEntry {
  readonly productId: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly shownOnline: boolean;
}

/** ONL-13: products the website home puts forward, in the order set here. */
export function FeaturedProducts() {
  const { activeBranch } = useSession();
  const featured = useQuery({
    queryKey: setupKeys.featured,
    queryFn: () => api.get<FeaturedProductDto[]>("/featured-products"),
  });
  if (featured.isPending)
    return (
      <>
        <FeaturedHeader />
        <PageSkeleton rows={4} />
      </>
    );
  if (featured.isError)
    return (
      <>
        <FeaturedHeader />
        <ErrorState error={featured.error} onRetry={() => void featured.refetch()} />
      </>
    );
  return (
    <>
      <FeaturedHeader />
      <FeaturedEditor
        key={featured.dataUpdatedAt}
        initial={[...featured.data]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((entry) => ({
            productId: entry.productId,
            name: entry.name,
            imageUrl: entry.imageUrl,
            shownOnline: entry.shownOnline,
          }))}
        branchName={activeBranch?.name ?? null}
      />
    </>
  );
}

function FeaturedHeader() {
  return (
    <>
      <PageHeader
        title="Featured products"
        description="A row of products at the top of the website home. Only products sold online show."
      />
      <OnlineShopNav />
    </>
  );
}

function FeaturedEditor({
  initial,
  branchName,
}: {
  initial: readonly FeaturedEntry[];
  branchName: string | null;
}) {
  const mutation = useSetupMutation();
  const [list, setList] = useState<FeaturedEntry[]>([...initial]);
  const dirty =
    JSON.stringify(list.map((entry) => entry.productId)) !==
    JSON.stringify(initial.map((entry) => entry.productId));
  const add = (item: CatalogSearchResultDto | null) => {
    if (!item || list.some((entry) => entry.productId === item.productId)) return;
    setList([
      ...list,
      { productId: item.productId, name: item.productName, imageUrl: null, shownOnline: true },
    ]);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 sm:w-96">
        <label htmlFor="featured-add" className="text-sm font-medium">
          Add a product
        </label>
        <EntityPicker<CatalogSearchResultDto>
          create={CREATE_PRODUCT}
          id="featured-add"
          value={null}
          onChange={add}
          search={searchCatalog}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(item)}</span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => searchResultName(item)}
          placeholder="Search a product"
          queryKey={["catalog", "search"]}
          disabled={list.length >= MAX_FEATURED_PRODUCTS}
        />
        <span className="text-xs text-muted-foreground">
          {list.length} of {MAX_FEATURED_PRODUCTS}
          {branchName ? `; each branch shows those it sells online (you are at ${branchName})` : ""}
          .
        </span>
      </div>
      {list.length === 0 ? (
        <EmptyState
          icon={Star}
          title="Nothing featured"
          description="The home page shows the product list only."
        />
      ) : (
        <ol className="flex flex-col divide-y rounded-lg border" aria-label="Featured order">
          {list.map((entry, index) => (
            <li key={entry.productId} className="flex items-center gap-3 p-3">
              <span className="w-6 text-right text-sm text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <span className="relative size-10 shrink-0 overflow-hidden rounded-md border bg-muted">
                {entry.imageUrl ? (
                  <Image
                    src={entry.imageUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="40px"
                    className="object-contain"
                  />
                ) : (
                  <Package
                    className="absolute inset-0 m-auto size-4 text-muted-foreground"
                    aria-hidden
                  />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{entry.name}</span>
                {entry.shownOnline ? null : (
                  <span className="text-xs text-warning-strong">Not sold online now: hidden</span>
                )}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${entry.name} up`}
                disabled={index === 0}
                onClick={() => setList(moveItem(list, index, -1))}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${entry.name} down`}
                disabled={index === list.length - 1}
                onClick={() => setList(moveItem(list, index, 1))}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${entry.name}`}
                onClick={() => setList(list.filter((other) => other.productId !== entry.productId))}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {mutation.error ? (
        <Alert tone="destructive" title="The list was not saved">
          {errorMessage(mutation.error)}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!dirty || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() =>
            mutation.mutate(
              {
                method: "put",
                path: "/featured-products",
                body: { productIds: list.map((entry) => entry.productId) },
              },
              { onSuccess: () => toast.success("Featured products saved") },
            )
          }
        >
          Save the list
        </Button>
        <Button
          variant="outline"
          disabled={!dirty || mutation.isPending}
          onClick={() => setList([...initial])}
        >
          Undo changes
        </Button>
      </div>
    </div>
  );
}
