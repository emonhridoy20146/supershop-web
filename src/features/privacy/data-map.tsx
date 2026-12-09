"use client";

import {
  DATA_SUBJECT_KIND_LABELS,
  DATA_SUBJECT_KINDS,
  PERSONAL_DATA_CLASS_LABELS,
  PERSONAL_DATA_CLASSES,
  PERSONAL_DATA_PROTECTION_LABELS,
  PERSONAL_DATA_PROTECTIONS,
  type PersonalDataFieldDto,
  type PersonalDataProtection,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FilterBar } from "@/components/filter-bar";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { ON_ERASE_LABELS, privacyKeys, REQUESTS_PATH } from "./model";

/** The map changes only with a release of the API: ten minutes old is fresh. */
const MAP_STALE_MS = 600_000;

const ERASE_TONES: Readonly<Record<PersonalDataFieldDto["onErase"], "warning" | "neutral">> = {
  blank: "neutral",
  null: "neutral",
  replace: "neutral",
  keep: "warning",
};

/** Encrypted columns stand out; a search index or plain text is the ordinary case. */
const PROTECTION_TONES: Readonly<Record<PersonalDataProtection, "success" | "neutral">> = {
  sealed: "success",
  search_index: "neutral",
  plain: "neutral",
};

/** The label before its explanation: "Search index" from "Search index (keyed hash, …)". */
const protectionText = (field: PersonalDataFieldDto): string =>
  PERSONAL_DATA_PROTECTION_LABELS[field.protection].split(" (")[0] ?? field.protection;

const className = (field: PersonalDataFieldDto): string =>
  PERSONAL_DATA_CLASS_LABELS[field.dataClass].split(" (")[0] ?? field.dataClass;

const eraseText = (field: PersonalDataFieldDto): string =>
  field.keepReason
    ? `${ON_ERASE_LABELS[field.onErase]}: ${field.keepReason}`
    : ON_ERASE_LABELS[field.onErase];

const ANY_STAFF = "Any staff who open the record";

const byText =
  (text: (field: PersonalDataFieldDto) => string) =>
  (a: PersonalDataFieldDto, b: PersonalDataFieldDto): number =>
    text(a).localeCompare(text(b));

const fieldText = (field: PersonalDataFieldDto): string =>
  `${field.label} (${field.table}.${field.column})`;
const subjectText = (field: PersonalDataFieldDto): string =>
  DATA_SUBJECT_KIND_LABELS[field.subject];
const seenWithText = (field: PersonalDataFieldDto): string => field.readPermission ?? ANY_STAFF;

const columns: ReportColumn<PersonalDataFieldDto>[] = [
  {
    id: "field",
    header: "Field",
    cell: (field) => (
      <span className="flex flex-col">
        <span className="font-medium">{field.label}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {field.table}.{field.column}
        </span>
      </span>
    ),
    csv: fieldText,
    compare: byText(fieldText),
  },
  {
    id: "dataClass",
    header: "Class",
    cell: className,
    csv: className,
    compare: byText(className),
  },
  {
    id: "subject",
    header: "Whose",
    cell: subjectText,
    csv: subjectText,
    compare: byText(subjectText),
  },
  {
    id: "protection",
    header: "At rest",
    cell: (field) => (
      <Badge tone={PROTECTION_TONES[field.protection]} className="w-fit">
        {protectionText(field)}
      </Badge>
    ),
    csv: protectionText,
    compare: byText(protectionText),
  },
  {
    id: "onErase",
    header: "On erasure",
    cell: (field) => (
      <span className="flex min-w-48 flex-col gap-1">
        <Badge tone={ERASE_TONES[field.onErase]} className="w-fit">
          {ON_ERASE_LABELS[field.onErase]}
        </Badge>
        {field.keepReason ? (
          <span className="text-xs text-muted-foreground">{field.keepReason}</span>
        ) : null}
      </span>
    ),
    csv: eraseText,
    compare: byText((field) => ON_ERASE_LABELS[field.onErase]),
  },
  {
    id: "readPermission",
    header: "Seen with",
    cell: (field) =>
      field.readPermission ? (
        <span className="font-mono text-xs">{field.readPermission}</span>
      ) : (
        <span className="text-sm text-muted-foreground">{ANY_STAFF}</span>
      ),
    csv: seenWithText,
    compare: byText(seenWithText),
  },
];

const ALL = "";

const count = (value: number): string => value.toLocaleString("en-US");

/** CUS-11: every personal-data field, its class, and what erasure does to it. */
export function DataMap() {
  const map = useQuery({
    queryKey: privacyKeys.dataMap,
    queryFn: () => api.get<PersonalDataFieldDto[]>("/privacy/data-map"),
    staleTime: MAP_STALE_MS,
  });
  const [dataClass, setDataClass] = useState(ALL);
  const [subject, setSubject] = useState(ALL);
  const [onErase, setOnErase] = useState(ALL);
  const [protection, setProtection] = useState(ALL);
  const filtered = useMemo(
    () =>
      map.data?.filter(
        (field) =>
          (dataClass === ALL || field.dataClass === dataClass) &&
          (subject === ALL || field.subject === subject) &&
          (onErase === ALL || field.onErase === onErase) &&
          (protection === ALL || field.protection === protection),
      ),
    [map.data, dataClass, subject, onErase, protection],
  );
  const activeCount = [dataClass, subject, onErase, protection].filter(
    (value) => value !== ALL,
  ).length;
  const shown = filtered ?? [];
  return (
    <ReportLayout<PersonalDataFieldDto>
      title="Personal data map"
      description="Every field that holds personal data, tagged with its class, whose it is and how it is kept at rest. The tags decide what a request for a copy contains, what erasure blanks and what it must keep, and which fields need a permission to see."
      breadcrumbs={[{ label: "Privacy", href: REQUESTS_PATH }, { label: "Personal data map" }]}
      period="The system as it is now"
      scope="Every branch"
      filters={
        <FilterBar
          filters={[
            {
              key: "dataClass",
              label: "Class",
              value: dataClass,
              options: [
                { value: ALL, label: "Any class" },
                ...PERSONAL_DATA_CLASSES.map((value) => ({
                  value,
                  label: PERSONAL_DATA_CLASS_LABELS[value],
                })),
              ],
              onChange: setDataClass,
            },
            {
              key: "subject",
              label: "Whose",
              value: subject,
              options: [
                { value: ALL, label: "Anyone's" },
                ...DATA_SUBJECT_KINDS.map((value) => ({
                  value,
                  label: DATA_SUBJECT_KIND_LABELS[value],
                })),
              ],
              onChange: setSubject,
            },
            {
              key: "onErase",
              label: "On erasure",
              value: onErase,
              options: [
                { value: ALL, label: "Anything" },
                ...Object.entries(ON_ERASE_LABELS).map(([value, label]) => ({ value, label })),
              ],
              onChange: setOnErase,
            },
            {
              key: "protection",
              label: "At rest",
              value: protection,
              options: [
                { value: ALL, label: "Any way" },
                ...PERSONAL_DATA_PROTECTIONS.map((value) => ({
                  value,
                  label: PERSONAL_DATA_PROTECTION_LABELS[value],
                })),
              ],
              onChange: setProtection,
            },
          ]}
          activeCount={activeCount}
          onClear={() => {
            setDataClass(ALL);
            setSubject(ALL);
            setOnErase(ALL);
            setProtection(ALL);
          }}
        />
      }
      figures={[
        { label: "Fields", value: count(shown.length) },
        {
          label: "Kept on erasure",
          value: count(shown.filter((field) => field.onErase === "keep").length),
          hint: "The law needs them; the rest are blanked.",
        },
        {
          label: "Need a permission to see",
          value: count(shown.filter((field) => field.readPermission !== null).length),
        },
        {
          label: "Encrypted at rest",
          value: count(shown.filter((field) => field.protection === "sealed").length),
          hint: `Fields in ${count(new Set(shown.map((field) => field.table)).size)} tables are shown.`,
        },
      ]}
      columns={columns}
      rows={filtered}
      rowKey={(field) => `${field.table}.${field.column}`}
      loading={map.isPending}
      error={map.error}
      onRetry={() => void map.refetch()}
      exportName="personal-data-map"
      empty={
        activeCount > 0
          ? { title: "No fields match", description: "Try other filters or clear them." }
          : {
              title: "No personal data mapped",
              description: "The map comes with the system; if it is empty, the API is out of date.",
            }
      }
    />
  );
}
