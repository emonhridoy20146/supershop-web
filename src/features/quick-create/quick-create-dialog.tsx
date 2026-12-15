"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { PageSkeleton } from "@/components/states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { PAGE_FORMS, QUICK_CREATE, type QuickCreated, type QuickCreateEntity } from "./entities";
import type { QuickFormProps } from "./forms";

const loading = () => <PageSkeleton rows={4} />;
const FORMS: Readonly<Record<QuickCreateEntity, ComponentType<QuickFormProps>>> = {
  product: dynamic(async () => (await import("./forms")).ProductQuickForm, { loading }),
  supplier: dynamic(async () => (await import("./forms")).SupplierQuickForm, { loading }),
  customer: dynamic(async () => (await import("./forms")).CustomerQuickForm, { loading }),
  brand: dynamic(async () => (await import("./forms")).BrandQuickForm, { loading }),
  category: dynamic(async () => (await import("./forms")).CategoryQuickForm, { loading }),
  unit: dynamic(async () => (await import("./forms")).UnitQuickForm, { loading }),
  expenseCategory: dynamic(async () => (await import("./forms-setup")).ExpenseCategoryQuickForm, {
    loading,
  }),
  cashAccount: dynamic(async () => (await import("./forms-setup")).CashAccountQuickForm, {
    loading,
  }),
  location: dynamic(async () => (await import("./forms-setup")).LocationQuickForm, { loading }),
  department: dynamic(async () => (await import("./forms-setup")).DepartmentQuickForm, {
    loading,
  }),
  designation: dynamic(async () => (await import("./forms-setup")).DesignationQuickForm, {
    loading,
  }),
  customerGroup: dynamic(async () => (await import("./forms-setup")).CustomerGroupQuickForm, {
    loading,
  }),
};

/**
 * The quick-create dialog (05 §6a): the record's full form over the page, a full-screen sheet on
 * a phone. Closing it leaves the page exactly as it was.
 */
export function QuickCreateDialog({
  entity,
  initialText,
  onClose,
  onCreated,
}: {
  entity: QuickCreateEntity;
  initialText?: string;
  onClose: () => void;
  onCreated: (created: QuickCreated) => void;
}) {
  const Form = FORMS[entity];
  const page = PAGE_FORMS.has(entity);
  const { noun } = QUICK_CREATE[entity];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn("max-md:top-0 max-md:rounded-none", page && "md:max-h-[90dvh] md:max-w-4xl")}
      >
        {page ? (
          <DialogHeader>
            <DialogTitle>New {noun}</DialogTitle>
            <DialogDescription>
              The full {noun} form. Once added, the {noun} is chosen where you pressed “+”.
            </DialogDescription>
          </DialogHeader>
        ) : null}
        <Form initialText={initialText} onCreated={onCreated} onCancel={onClose} />
      </DialogContent>
    </Dialog>
  );
}
