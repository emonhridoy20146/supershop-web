import {
  type DepartmentDto,
  type DesignationDto,
  type EmployeeGender,
  type EmployeeStatus,
  type SalaryComponent,
  type SalaryPaymentMethod,
  type EmployeeListItemDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const hrKeys = {
  all: ["hr"] as const,
  list: (kind: string, query: object) => ["hr", kind, query] as const,
  one: (kind: string, id: string) => ["hr", kind, "one", id] as const,
};

/** Every HR write: HR lists and pages, and the audit trail, refresh. */
export function useHrMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      method: "post" | "patch" | "put" | "delete";
      path: string;
      body?: unknown;
    }) =>
      input.method === "delete"
        ? api.delete<T>(input.path)
        : api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [hrKeys.all, ["audit"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

export function useDepartments(status: "active" | "all" = "active", enabled = true) {
  return useQuery({
    queryKey: hrKeys.list("departments", { status }),
    queryFn: () => api.get<DepartmentDto[]>("/departments", { query: { status } }),
    staleTime: 60_000,
    enabled,
  });
}

export function useDesignations(status: "active" | "all" = "active", enabled = true) {
  return useQuery({
    queryKey: hrKeys.list("designations", { status }),
    queryFn: () => api.get<DesignationDto[]>("/designations", { query: { status } }),
    staleTime: 60_000,
    enabled,
  });
}

export const EMPLOYEE_STATUS_LABELS: Readonly<Record<EmployeeStatus, string>> = {
  active: "Working",
  on_leave: "On long leave",
  suspended: "Suspended",
  separated: "Left",
};

export const GENDER_LABELS: Readonly<Record<EmployeeGender, string>> = {
  female: "Female",
  male: "Male",
  other: "Other",
};

export const PAID_BY_LABELS: Readonly<Record<SalaryPaymentMethod, string>> = {
  cash: "Cash",
  bank: "Bank account",
  mfs: "Mobile wallet (bKash, Nagad …)",
};

export const COMPONENT_LABELS: Readonly<Record<SalaryComponent, string>> = {
  basic: "Basic",
  house_rent: "House rent",
  medical: "Medical",
  conveyance: "Conveyance",
  other: "Other allowance",
  deduction: "Deduction",
};

/** HRM-02: the order the components are listed in on a structure and a payslip. */
export const COMPONENT_ORDER: readonly SalaryComponent[] = [
  "basic",
  "house_rent",
  "medical",
  "conveyance",
  "other",
  "deduction",
];

/** Current employees by name or code, for pickers. */
export async function searchEmployees(q: string): Promise<readonly EmployeeListItemDto[]> {
  return (
    await api.list<EmployeeListItemDto>("/employees", {
      query: { q, status: "current", pageSize: 20, sort: "name" },
    })
  ).data;
}
