import {
  addBusinessDays,
  addMonths,
  ANALYTICS_DATASET_DIMENSIONS,
  ANALYTICS_DATASETS,
  ANALYTICS_MAX_DAYS,
  businessDaysBetween,
  isBusinessDate,
  measureDefinition,
  measuresOf,
  SALE_CHANNELS,
  type AnalyticsDataset,
  type AnalyticsDimension,
  type AnalyticsKeyDto,
  type AnalyticsResultDto,
  type AnalyticsSavedQuery,
  type SaleChannel,
} from "@supershop/shared";

/**
 * BIZ-02: the analytics workspace as plain data. The whole question lives in the address bar
 * (so a link, a saved view or a scheduled email opens the same figures) and is turned into the
 * body of `POST /analytics/query` here; the server checks it again and computes every figure.
 */
export interface WorkspaceSort {
  readonly key: string;
  readonly direction: "asc" | "desc";
}

export interface Workspace {
  readonly dataset: AnalyticsDataset;
  readonly measures: readonly string[];
  readonly dimensions: readonly AnalyticsDimension[];
  readonly from: string;
  readonly to: string;
  readonly branchIds: readonly string[];
  readonly regionIds: readonly string[];
  readonly categoryIds: readonly string[];
  readonly brandIds: readonly string[];
  readonly variantIds: readonly string[];
  readonly channels: readonly SaleChannel[];
  readonly sort: WorkspaceSort | null;
}

export const MAX_DIMENSIONS = 3;
export const MAX_MEASURES = 12;
const MAX_FILTER_IDS = 50;
/** The default period: the 30 finished days before today. */
const DEFAULT_DAYS = 30;
/** Rows drawn on the screen; the export takes up to the API's maximum. */
export const SCREEN_ROWS = 1000;

const DEFAULT_MEASURES: Readonly<Record<AnalyticsDataset, readonly string[]>> = {
  sales: ["netOfReturnsPaisa", "qtyMilli", "marginPaisa", "marginBp"],
  baskets: ["bills", "netPaisa", "avgBasketPaisa"],
  stock: ["onHandMilli", "valuePaisa", "skus"],
};

const DEFAULT_DIMENSIONS: Readonly<Record<AnalyticsDataset, readonly AnalyticsDimension[]>> = {
  sales: ["category"],
  baskets: ["branch"],
  stock: ["category"],
};

/** `dims=none`: the whole period on one line (an empty value would drop out of the address). */
export const NO_DIMENSIONS = "none";

/** The address-bar names of the workspace's parts. */
export const WORKSPACE_PARAMS = [
  "dataset",
  "measures",
  "dims",
  "from",
  "to",
  "branches",
  "regions",
  "categories",
  "brands",
  "products",
  "channels",
  "sort",
  "dir",
] as const;
export type WorkspaceParam = (typeof WORKSPACE_PARAMS)[number];
export type WorkspaceParams = Partial<Record<WorkspaceParam, string>>;

function isDataset(value: string | undefined): value is AnalyticsDataset {
  return ANALYTICS_DATASETS.some((dataset) => dataset === value);
}

function isChannel(value: string): value is SaleChannel {
  return SALE_CHANNELS.some((channel) => channel === value);
}

function listOf(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(",").map((part) => part.trim()))]
    .filter((part) => part !== "")
    .slice(0, MAX_FILTER_IDS);
}

/** Measures the person may see: cost, margin and stock value need `report.profit`. */
export function allowedMeasures(dataset: AnalyticsDataset, canSeeCost: boolean): string[] {
  return measuresOf(dataset).filter(
    (measure) => canSeeCost || !(measureDefinition(dataset, measure)?.needsCost ?? true),
  );
}

export function defaultMeasures(dataset: AnalyticsDataset, canSeeCost: boolean): string[] {
  const allowed = allowedMeasures(dataset, canSeeCost);
  return DEFAULT_MEASURES[dataset].filter((measure) => allowed.includes(measure));
}

export function defaultPeriod(today: string): { from: string; to: string } {
  const to = addBusinessDays(today, -1);
  return { from: addBusinessDays(to, 1 - DEFAULT_DAYS), to };
}

function dimensionsFor(dataset: AnalyticsDataset, wanted: readonly string[]): AnalyticsDimension[] {
  const allowed = ANALYTICS_DATASET_DIMENSIONS[dataset];
  return wanted
    .flatMap((value) => allowed.filter((dimension) => dimension === value))
    .slice(0, MAX_DIMENSIONS);
}

function sortFor(
  key: string | undefined,
  direction: string | undefined,
  measures: readonly string[],
  dimensions: readonly string[],
): WorkspaceSort | null {
  if (!key || (!measures.includes(key) && !dimensions.includes(key))) return null;
  return { key, direction: direction === "asc" ? "asc" : "desc" };
}

/** Reads the workspace from the address bar, falling back to sensible defaults part by part. */
export function parseWorkspace(
  params: WorkspaceParams,
  today: string,
  canSeeCost: boolean,
): Workspace {
  const dataset = isDataset(params.dataset) ? params.dataset : "sales";
  const allowed = allowedMeasures(dataset, canSeeCost);
  const asked = listOf(params.measures)
    .filter((measure) => allowed.includes(measure))
    .slice(0, MAX_MEASURES);
  const measures = asked.length > 0 ? asked : defaultMeasures(dataset, canSeeCost);
  const dimensions =
    params.dims === undefined
      ? [...DEFAULT_DIMENSIONS[dataset]]
      : dimensionsFor(dataset, params.dims === NO_DIMENSIONS ? [] : listOf(params.dims));
  const period = defaultPeriod(today);
  const from = params.from && isBusinessDate(params.from) ? params.from : period.from;
  const to = params.to && isBusinessDate(params.to) ? params.to : period.to;
  return {
    dataset,
    measures,
    dimensions,
    from,
    to,
    branchIds: listOf(params.branches),
    regionIds: listOf(params.regions),
    categoryIds: listOf(params.categories),
    brandIds: listOf(params.brands),
    variantIds: listOf(params.products),
    channels: dataset === "stock" ? [] : listOf(params.channels).filter(isChannel),
    sort: sortFor(params.sort, params.dir, measures, dimensions),
  };
}

function joined(list: readonly string[]): string | undefined {
  return list.length > 0 ? list.join(",") : undefined;
}

/** The workspace as address-bar values (and as the config of a saved view). */
export function workspaceParams(workspace: Workspace): WorkspaceParams {
  const entries: [WorkspaceParam, string | undefined][] = [
    ["dataset", workspace.dataset],
    ["measures", joined(workspace.measures)],
    ["dims", joined(workspace.dimensions) ?? NO_DIMENSIONS],
    ["from", workspace.from],
    ["to", workspace.to],
    ["branches", joined(workspace.branchIds)],
    ["regions", joined(workspace.regionIds)],
    ["categories", joined(workspace.categoryIds)],
    ["brands", joined(workspace.brandIds)],
    ["products", joined(workspace.variantIds)],
    ["channels", joined(workspace.channels)],
    ["sort", workspace.sort?.key],
    ["dir", workspace.sort?.direction],
  ];
  return Object.fromEntries(entries.filter((entry) => entry[1] !== undefined));
}

function filtersOf(workspace: Workspace): AnalyticsSavedQuery["filters"] {
  const entries: [string, readonly string[]][] = [
    ["branchIds", workspace.branchIds],
    ["regionIds", workspace.regionIds],
    ["categoryIds", workspace.categoryIds],
    ["brandIds", workspace.brandIds],
    ["variantIds", workspace.variantIds],
    ["channels", workspace.channels],
  ];
  return Object.fromEntries(entries.filter((entry) => entry[1].length > 0));
}

/** The question without its dates: what a scheduled email stores. */
export function savedQueryOf(workspace: Workspace, limit: number = SCREEN_ROWS) {
  return {
    dataset: workspace.dataset,
    measures: [...workspace.measures],
    dimensions: [...workspace.dimensions],
    filters: filtersOf(workspace),
    sort: workspace.sort,
    limit,
  };
}

/** The body of `POST /analytics/query` (and of its export). */
export function queryBody(workspace: Workspace, limit: number = SCREEN_ROWS) {
  return { ...savedQueryOf(workspace, limit), from: workspace.from, to: workspace.to };
}

/** A stored question opened with a period (a scheduled email's link). */
export function workspaceFromSaved(
  query: AnalyticsSavedQuery,
  range: { readonly from: string; readonly to: string },
): Workspace {
  const filters = query.filters;
  return {
    dataset: query.dataset,
    measures: query.measures,
    dimensions: query.dimensions,
    from: range.from,
    to: range.to,
    branchIds: filters.branchIds ?? [],
    regionIds: filters.regionIds ?? [],
    categoryIds: filters.categoryIds ?? [],
    brandIds: filters.brandIds ?? [],
    variantIds: filters.variantIds ?? [],
    channels: filters.channels ?? [],
    sort: query.sort,
  };
}

export type WorkspaceProblems = Partial<Record<"measures" | "from" | "to", string>>;

/** What stops the question being asked, by the part of the form it belongs to. */
export function workspaceProblems(workspace: Workspace): WorkspaceProblems {
  if (workspace.measures.length === 0) return { measures: "Choose at least one measure" };
  if (workspace.to < workspace.from) return { to: "The period ends before it starts" };
  if (businessDaysBetween(workspace.from, workspace.to) >= ANALYTICS_MAX_DAYS)
    return { from: `Ask for at most ${ANALYTICS_MAX_DAYS} days at a time` };
  return {};
}

/** Changing the dataset keeps the dimensions it shares and starts from its usual measures. */
export function switchDataset(
  workspace: Workspace,
  dataset: AnalyticsDataset,
  canSeeCost: boolean,
): Workspace {
  if (dataset === workspace.dataset) return workspace;
  const dimensions = dimensionsFor(dataset, workspace.dimensions);
  return {
    ...workspace,
    dataset,
    measures: defaultMeasures(dataset, canSeeCost),
    dimensions: dimensions.length > 0 ? dimensions : [...DEFAULT_DIMENSIONS[dataset]],
    channels: dataset === "stock" ? [] : workspace.channels,
    sort: null,
  };
}

function withoutSortOn(sort: WorkspaceSort | null, key: string): WorkspaceSort | null {
  return sort?.key === key ? null : sort;
}

/** Adds or takes away a measure, keeping the dataset's own order. */
export function toggleMeasure(workspace: Workspace, measure: string): Workspace {
  if (workspace.measures.includes(measure)) {
    return {
      ...workspace,
      measures: workspace.measures.filter((item) => item !== measure),
      sort: withoutSortOn(workspace.sort, measure),
    };
  }
  if (workspace.measures.length >= MAX_MEASURES) return workspace;
  const chosen = new Set([...workspace.measures, measure]);
  return {
    ...workspace,
    measures: measuresOf(workspace.dataset).filter((item) => chosen.has(item)),
  };
}

/** The dimensions that can still be added. */
export function dimensionsLeft(workspace: Workspace): AnalyticsDimension[] {
  if (workspace.dimensions.length >= MAX_DIMENSIONS) return [];
  return ANALYTICS_DATASET_DIMENSIONS[workspace.dataset].filter(
    (dimension) => !workspace.dimensions.includes(dimension),
  );
}

export function addDimension(workspace: Workspace, dimension: AnalyticsDimension): Workspace {
  if (!dimensionsLeft(workspace).includes(dimension)) return workspace;
  return { ...workspace, dimensions: [...workspace.dimensions, dimension] };
}

export function removeDimension(workspace: Workspace, dimension: AnalyticsDimension): Workspace {
  return {
    ...workspace,
    dimensions: workspace.dimensions.filter((item) => item !== dimension),
    sort: withoutSortOn(workspace.sort, dimension),
  };
}

/** Moves a dimension one place earlier (-1) or later (+1): the first one groups the rows. */
export function moveDimension(workspace: Workspace, index: number, step: -1 | 1): Workspace {
  const target = index + step;
  const moved = workspace.dimensions[index];
  const other = workspace.dimensions[target];
  if (moved === undefined || other === undefined) return workspace;
  return {
    ...workspace,
    dimensions: workspace.dimensions.map((dimension, position) => {
      if (position === index) return other;
      if (position === target) return moved;
      return dimension;
    }),
  };
}

/** A click on a column heading: highest first, again for lowest first. */
export function sortBy(workspace: Workspace, key: string): Workspace {
  const direction = workspace.sort?.key === key && workspace.sort.direction === "desc";
  return { ...workspace, sort: { key, direction: direction ? "asc" : "desc" } };
}

const WEEK_DAYS = 7;

/** The last day of the month that starts on `start`. */
function endOfMonth(start: string): string {
  return addBusinessDays(addMonths(start, 1), -1);
}

type Narrowing = (workspace: Workspace, id: string) => Workspace;

/** How "only this value" narrows the question for each dimension. */
const NARROWINGS: Readonly<Record<AnalyticsDimension, Narrowing>> = {
  day: (workspace, id) => ({ ...workspace, from: id, to: id }),
  week: (workspace, id) => ({
    ...workspace,
    from: id > workspace.from ? id : workspace.from,
    to: minDate(addBusinessDays(id, WEEK_DAYS - 1), workspace.to),
  }),
  month: (workspace, id) => ({
    ...workspace,
    from: id > workspace.from ? id : workspace.from,
    to: minDate(endOfMonth(id), workspace.to),
  }),
  branch: (workspace, id) => ({ ...workspace, branchIds: [id] }),
  region: (workspace, id) => ({ ...workspace, regionIds: [id] }),
  department: (workspace, id) => ({ ...workspace, categoryIds: [id] }),
  category: (workspace, id) => ({ ...workspace, categoryIds: [id] }),
  brand: (workspace, id) => ({ ...workspace, brandIds: [id] }),
  product: (workspace, id) => ({ ...workspace, variantIds: [id] }),
  channel: (workspace, id) => ({ ...workspace, channels: isChannel(id) ? [id] : [] }),
};

function minDate(a: string, b: string): string {
  return a < b ? a : b;
}

/** Whether a value can narrow the question (a row with no brand cannot). */
export function canNarrow(key: AnalyticsKeyDto | undefined): key is AnalyticsKeyDto & {
  id: string;
} {
  return key !== undefined && key.id !== null;
}

/** "Only this branch / category / month": the value becomes a filter and leaves the rows. */
export function narrowTo(
  workspace: Workspace,
  dimension: AnalyticsDimension,
  key: AnalyticsKeyDto,
): Workspace {
  if (key.id === null) return workspace;
  const narrowed = NARROWINGS[dimension](workspace, key.id);
  return {
    ...narrowed,
    dimensions: narrowed.dimensions.filter((item) => item !== dimension),
    sort: withoutSortOn(narrowed.sort, dimension),
  };
}

/** How many filters are set (shown on the filters button). */
export function filterCount(workspace: Workspace): number {
  return [
    workspace.branchIds,
    workspace.regionIds,
    workspace.categoryIds,
    workspace.brandIds,
    workspace.variantIds,
    workspace.channels,
  ].filter((list) => list.length > 0).length;
}

export function clearFilters(workspace: Workspace): Workspace {
  return {
    ...workspace,
    branchIds: [],
    regionIds: [],
    categoryIds: [],
    brandIds: [],
    variantIds: [],
    channels: [],
  };
}

type ResultRow = AnalyticsResultDto["rows"][number];

/** A row's name: its dimension values joined, e.g. "Sadar · Rice". */
export function rowLabel(row: ResultRow, dimensions: readonly AnalyticsDimension[]): string {
  if (dimensions.length === 0) return "Whole period";
  return dimensions.map((dimension) => row.keys[dimension]?.label ?? "—").join(" · ");
}

function keyId(key: AnalyticsKeyDto | undefined): string {
  return key?.id ?? `label:${key?.label ?? ""}`;
}

/** A cross-tab needs exactly two dimensions: one down, one across. */
export const CROSS_TAB_DIMENSIONS = 2;

export interface CrossTab {
  readonly rows: readonly AnalyticsKeyDto[];
  readonly columns: readonly AnalyticsKeyDto[];
  value(row: AnalyticsKeyDto, column: AnalyticsKeyDto): number | null;
}

function uniqueKeys(keys: readonly (AnalyticsKeyDto | undefined)[]): AnalyticsKeyDto[] {
  const seen = new Map<string, AnalyticsKeyDto>();
  keys.forEach((key) => {
    if (key && !seen.has(keyId(key))) seen.set(keyId(key), key);
  });
  return [...seen.values()];
}

/**
 * The pivot of a two-dimension result: the first dimension down the side, the second across the
 * top, one measure in the cells, in the order the server returned the rows.
 */
export function crossTab(result: AnalyticsResultDto, measure: string): CrossTab | null {
  const [down, across] = result.dimensions.map((dimension) => dimension.key);
  if (
    down === undefined ||
    across === undefined ||
    result.dimensions.length !== CROSS_TAB_DIMENSIONS
  )
    return null;
  const cells = new Map(
    result.rows.map((row) => [
      `${keyId(row.keys[down])}|${keyId(row.keys[across])}`,
      row.values[measure] ?? null,
    ]),
  );
  return {
    rows: uniqueKeys(result.rows.map((row) => row.keys[down])),
    columns: uniqueKeys(result.rows.map((row) => row.keys[across])),
    value: (row, column) => cells.get(`${keyId(row)}|${keyId(column)}`) ?? null,
  };
}

export interface Bar {
  readonly label: string;
  readonly value: number;
  /** Share of the longest bar, 0–100 (the chart's geometry, not a figure). */
  readonly percent: number;
}

const PERCENT = 100;
export const CHART_BARS = 12;

/** The top rows of a measure as bars (the chart above the table). */
export function barsOf(result: AnalyticsResultDto, measure: string, limit = CHART_BARS): Bar[] {
  const dimensions = result.dimensions.map((dimension) => dimension.key);
  const points = result.rows.slice(0, limit).map((row) => ({
    label: rowLabel(row, dimensions),
    value: row.values[measure] ?? 0,
  }));
  const longest = Math.max(0, ...points.map((point) => Math.abs(point.value)));
  return points.map((point) => ({
    ...point,
    percent: longest === 0 ? 0 : Math.round((Math.abs(point.value) / longest) * PERCENT),
  }));
}
