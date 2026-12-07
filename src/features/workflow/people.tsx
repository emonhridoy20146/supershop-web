"use client";

import type { UserListItemDto } from "@supershop/shared";
import { X } from "lucide-react";
import { EntityPicker } from "@/components/entity-picker";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";

/** People offered by a picker at a time. */
const PEOPLE_SEARCH_SIZE = 20;

export interface PersonRef {
  readonly id: string;
  readonly name: string;
}

export const searchPeople = async (q: string): Promise<PersonRef[]> =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "active", pageSize: PEOPLE_SEARCH_SIZE, sort: "name" },
    })
  ).data.map((user) => ({ id: user.id, name: user.name }));

/** One active user, found by name (needs `user.view`). */
export function PersonPicker({
  id,
  value,
  onChange,
  invalid,
  placeholder = "Search by name",
}: {
  id: string;
  value: PersonRef | null;
  onChange: (value: PersonRef | null) => void;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <EntityPicker<PersonRef>
      id={id}
      value={value}
      onChange={onChange}
      search={searchPeople}
      getKey={(person) => person.id}
      renderOption={(person) => person.name}
      renderValue={(person) => person.name}
      placeholder={placeholder}
      queryKey={["users", "search"]}
      invalid={invalid}
    />
  );
}

/** Several people: a picker that adds, and the chosen people as removable chips. */
export function PeopleField({
  id,
  label,
  value,
  onChange,
  invalid,
}: {
  id: string;
  label: string;
  value: readonly PersonRef[];
  onChange: (value: PersonRef[]) => void;
  invalid?: boolean;
}) {
  const { can } = useSession();
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={label}>
          {value.map((person) => (
            <li
              key={person.id}
              className="flex items-center gap-1 rounded-md border py-0.5 pl-2 text-sm"
            >
              {person.name}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${person.name}`}
                onClick={() => onChange(value.filter((entry) => entry.id !== person.id))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {can("user.view") ? (
        <PersonPicker
          id={id}
          value={null}
          invalid={invalid}
          placeholder="Add a person"
          onChange={(person) => {
            if (person && !value.some((entry) => entry.id === person.id))
              onChange([...value, person]);
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Naming people needs the “View users” permission; choose roles instead.
        </p>
      )}
    </div>
  );
}
