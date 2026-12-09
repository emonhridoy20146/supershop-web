"use client";

import {
  businessDateOf,
  uuidv7,
  type FileDto,
  type MilliQty,
  type ScaleDto,
} from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { Input } from "@/components/ui/input";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { ApiError } from "@/lib/api";
import { scaleRoute, ScansField, useComplianceMutation } from "./registers-parts";

/** CMP-03: add a scale with its current verification. */
export function ScaleNew() {
  const router = useRouter();
  const mutation = useComplianceMutation<ScaleDto>();
  const branches = useAllBranches("active");
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState("");
  const [serial, setSerial] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [capacity, setCapacity] = useState<MilliQty | null>(null);
  const [location, setLocation] = useState("");
  const [verificationNo, setVerificationNo] = useState("");
  const [verifiedOn, setVerifiedOn] = useState(businessDateOf(new Date()));
  const [expiresOn, setExpiresOn] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  return (
    <>
      <PageHeader
        title="Add a scale"
        breadcrumbs={[{ label: "Scales", href: "/compliance/scales" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(branchId || serial)}
        pending={mutation.isPending}
        submitLabel="Add scale"
        onCancel={() => router.push("/compliance/scales")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!branchId) problems.branchId = "Choose the site";
          if (!serial.trim()) problems.serialNo = "Enter the serial number";
          if (!verificationNo.trim()) problems.verificationNo = "Enter the certificate number";
          if (!expiresOn) problems.expiresOn = "Enter when the verification lapses";
          else if (expiresOn <= verifiedOn) problems.expiresOn = "Lapses before it was verified";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/compliance/scales",
              body: {
                id,
                branchId,
                serialNo: serial.trim(),
                make: make.trim() || null,
                model: model.trim() || null,
                capacityMilli: capacity,
                location: location.trim() || null,
                verificationNo: verificationNo.trim(),
                verifiedOn,
                expiresOn,
                fileIds: files.map((file) => file.id),
                note: null,
              },
            },
            {
              onSuccess: (created) => {
                toast.success(`Scale ${created.serialNo} added`);
                router.push(scaleRoute(created.id));
              },
              onError: (failure) => {
                const fields: Record<string, string> = {};
                if (failure instanceof ApiError)
                  for (const issue of failure.fieldErrors) fields[issue.path] ??= issue.message;
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection title="The scale">
          <Field id="scale-branch" label="Site" required error={errors.branchId || undefined}>
            <SelectControl
              id="scale-branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                clear("branchId");
              }}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.branchId)}
              describedById={errors.branchId ? "scale-branch-error" : undefined}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field
            id="scale-serial"
            label="Serial number"
            required
            error={errors.serialNo || undefined}
          >
            <Input
              {...describedBy("scale-serial", errors.serialNo || undefined)}
              value={serial}
              maxLength={60}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => {
                setSerial(event.target.value);
                clear("serialNo");
              }}
            />
          </Field>
          <Field id="scale-make" label="Make">
            <Input
              id="scale-make"
              value={make}
              maxLength={80}
              onChange={(event) => setMake(event.target.value)}
            />
          </Field>
          <Field id="scale-model" label="Model">
            <Input
              id="scale-model"
              value={model}
              maxLength={80}
              onChange={(event) => setModel(event.target.value)}
            />
          </Field>
          <Field id="scale-capacity" label="Weighs up to (kg)">
            <QtyInput
              id="scale-capacity"
              value={capacity}
              onChange={setCapacity}
              unit="kg"
              allowsFraction
            />
          </Field>
          <Field id="scale-location" label="Where it stands" hint="E.g. Produce counter">
            <Input
              id="scale-location"
              value={location}
              maxLength={120}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
        </FormSection>
        <FormSection title="Current verification">
          <Field
            id="scale-verification"
            label="Certificate number"
            required
            error={errors.verificationNo || undefined}
          >
            <Input
              {...describedBy("scale-verification", errors.verificationNo || undefined)}
              value={verificationNo}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => {
                setVerificationNo(event.target.value);
                clear("verificationNo");
              }}
            />
          </Field>
          <Field id="scale-verified" label="Verified on" required>
            <Input
              id="scale-verified"
              type="date"
              value={verifiedOn}
              onChange={(event) => setVerifiedOn(event.target.value)}
            />
          </Field>
          <Field
            id="scale-expires"
            label="Lapses on"
            required
            error={errors.expiresOn || undefined}
          >
            <Input
              {...describedBy("scale-expires", errors.expiresOn || undefined)}
              type="date"
              value={expiresOn}
              min={verifiedOn}
              onChange={(event) => {
                setExpiresOn(event.target.value);
                clear("expiresOn");
              }}
            />
          </Field>
          <ScansField files={files} onChange={setFiles} />
        </FormSection>
      </FormLayout>
    </>
  );
}
