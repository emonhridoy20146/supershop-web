"use client";

import {
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  type MessageChannel,
  type MessagingChannelDto,
  type TestMessageResultDto,
  type WhatsappTemplateDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { canFindPeople, PersonPicker, type PersonRef } from "@/features/workflow/people";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { messagingKeys, useMessagingMutation } from "./api";
import {
  MESSAGE_STATUS_LABELS,
  MESSAGE_STATUS_TONES,
  placeholdersText,
  providerText,
  TEST_TO_LABELS,
  testProblems,
  whatsappProblems,
  type TestForm,
  type Tone,
  type WhatsappForm,
} from "./model";

/** Alerts have no neutral tone: a plain "sent" reads as information. */
const alertToneOf = (tone: Tone): Exclude<Tone, "neutral"> => (tone === "neutral" ? "info" : tone);

/** The longest test text the API accepts. */
const TEST_TEXT_MAX = 480;

function TestDialog({ initial, onClose }: { initial: MessageChannel; onClose: () => void }) {
  const { can, me } = useSession();
  const mutation = useMessagingMutation<TestMessageResultDto>();
  const [form, setForm] = useState<TestForm>({
    channel: initial,
    to: "",
    text: "Test message from SuperShop",
  });
  const [person, setPerson] = useState<PersonRef | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<TestMessageResultDto | null>(null);
  const findPeople = canFindPeople(can);
  // Push goes to a staff member's devices: the one chosen, or the sender's own.
  const to = form.channel === "push" ? (findPeople ? (person?.id ?? "") : me.user.id) : form.to;
  const submit = () => {
    const body = { ...form, to };
    const problems = testProblems(body);
    setResult(null);
    if (Object.keys(problems).length > 0) return setErrors(problems);
    setErrors({});
    mutation.mutate(
      { path: "/messages/test", body },
      {
        onSuccess: (answer) => {
          setResult(answer);
          if (answer.status === "failed" || answer.status === "skipped")
            toast.error(`The test was ${MESSAGE_STATUS_LABELS[answer.status].toLowerCase()}`);
          else toast.success(`Test ${MESSAGE_STATUS_LABELS[answer.status].toLowerCase()}`);
        },
        onError: (failure) => {
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Send a test</DialogTitle>
            <DialogDescription>
              Checks that the provider accepts a message. Ten tests an hour; each is logged and may
              cost like any message.
            </DialogDescription>
          </DialogHeader>
          <Field id="test-channel" label="Channel">
            <SelectControl
              id="test-channel"
              value={form.channel}
              onChange={(value) => {
                setResult(null);
                setForm({
                  ...form,
                  channel: MESSAGE_CHANNELS.find((entry) => entry === value) ?? form.channel,
                  to: "",
                });
              }}
              options={MESSAGE_CHANNELS.map((channel) => ({
                value: channel,
                label: MESSAGE_CHANNEL_LABELS[channel],
              }))}
              placeholder="Choose"
            />
          </Field>
          {form.channel === "push" ? (
            findPeople ? (
              <Field id="test-to" label={TEST_TO_LABELS.push} required error={error("to")}>
                <PersonPicker
                  id="test-to"
                  value={person}
                  onChange={setPerson}
                  invalid={Boolean(error("to"))}
                />
              </Field>
            ) : (
              <p className="text-sm text-muted-foreground">
                The test goes to the devices you signed in on with the staff app.
              </p>
            )
          ) : (
            <Field id="test-to" label={TEST_TO_LABELS[form.channel]} required error={error("to")}>
              <Input
                id="test-to"
                value={form.to}
                inputMode={form.channel === "email" ? "email" : "tel"}
                autoComplete={form.channel === "email" ? "email" : "tel"}
                onChange={(event) => setForm({ ...form, to: event.target.value })}
                aria-invalid={Boolean(error("to")) || undefined}
              />
            </Field>
          )}
          <Field id="test-text" label="Text" required error={error("text")}>
            <Textarea
              id="test-text"
              value={form.text}
              maxLength={TEST_TEXT_MAX}
              rows={3}
              onChange={(event) => setForm({ ...form, text: event.target.value })}
              aria-invalid={Boolean(error("text")) || undefined}
            />
          </Field>
          <FormError message={errors.form ?? null} />
          {result ? (
            <Alert
              tone={alertToneOf(MESSAGE_STATUS_TONES[result.status])}
              title={`${MESSAGE_STATUS_LABELS[result.status]} by ${result.provider}`}
            >
              {result.error ?? "Look for it on the phone, inbox or device, and in the message log."}
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <Send aria-hidden />
              Send the test
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChannelsCard() {
  const [testing, setTesting] = useState<MessageChannel | null>(null);
  const channels = useQuery({
    queryKey: messagingKeys.channels,
    queryFn: () => api.get<MessagingChannelDto[]>("/messages/channels"),
  });
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Channels</CardTitle>
          <CardDescription>
            Providers and their keys are set on the server. A channel that is not set up logs its
            messages as skipped; SMS falls back to the second gateway when the first fails.
          </CardDescription>
        </div>
        <Button variant="outline" onClick={() => setTesting("sms")}>
          <Send aria-hidden />
          Send a test
        </Button>
      </CardHeader>
      <CardContent>
        {channels.isPending ? (
          <PageSkeleton rows={4} />
        ) : channels.isError ? (
          <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="Channels">
            {channels.data.map((channel) => (
              <li key={channel.channel} className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{MESSAGE_CHANNEL_LABELS[channel.channel]}</span>
                  <Badge tone={channel.configured ? "success" : "warning"}>
                    {channel.configured ? "Set up" : "Not set up"}
                  </Badge>
                </div>
                <span className="text-sm text-muted-foreground">{providerText(channel)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  disabled={!channel.configured}
                  onClick={() => setTesting(channel.channel)}
                  aria-label={`Send a test by ${MESSAGE_CHANNEL_LABELS[channel.channel]}`}
                >
                  <Send aria-hidden />
                  Test
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {testing ? <TestDialog initial={testing} onClose={() => setTesting(null)} /> : null}
    </Card>
  );
}

function WhatsappDialog({
  template,
  onClose,
}: {
  template: WhatsappTemplateDto;
  onClose: () => void;
}) {
  const mutation = useMessagingMutation<WhatsappTemplateDto>();
  const [form, setForm] = useState<WhatsappForm>({
    name: template.name ?? "",
    language: template.language ?? "en",
    isActive: template.name ? template.isActive : true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = () => {
    const problems = whatsappProblems(form);
    if (Object.keys(problems).length > 0) return setErrors(problems);
    mutation.mutate(
      {
        method: "put",
        path: `/messages/whatsapp-templates/${template.key}`,
        body: { name: form.name.trim(), language: form.language.trim(), isActive: form.isActive },
      },
      {
        onSuccess: () => {
          toast.success(`${template.label} mapped to ${form.name.trim()}`);
          onClose();
        },
        onError: (failure) => {
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{template.label} on WhatsApp</DialogTitle>
            <DialogDescription>
              WhatsApp sends only templates Meta approved. Name the approved template; its body
              parameters must follow this order: {placeholdersText(template.placeholders)}.
            </DialogDescription>
          </DialogHeader>
          <Field id="wa-name" label="Template name at Meta" required error={error("name")}>
            <Input
              id="wa-name"
              value={form.name}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              aria-invalid={Boolean(error("name")) || undefined}
            />
          </Field>
          <Field
            id="wa-language"
            label="Language code"
            required
            hint="As approved, for example en or en_US."
            error={error("language")}
          >
            <Input
              id="wa-language"
              value={form.language}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setForm({ ...form, language: event.target.value })}
              aria-invalid={Boolean(error("language")) || undefined}
            />
          </Field>
          <SwitchRow
            id="wa-active"
            label="Send this message on WhatsApp"
            description="Off: this message goes by SMS or e-mail only."
            checked={form.isActive}
            onCheckedChange={(isActive) => setForm({ ...form, isActive })}
          />
          <FormError message={errors.form ?? null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WhatsappCard() {
  const [editing, setEditing] = useState<WhatsappTemplateDto | null>(null);
  const templates = useQuery({
    queryKey: messagingKeys.whatsappTemplates,
    queryFn: () => api.get<WhatsappTemplateDto[]>("/messages/whatsapp-templates"),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>WhatsApp templates</CardTitle>
        <CardDescription>
          Which Meta-approved template carries each of our messages. A message without one is not
          sent on WhatsApp.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {templates.isPending ? (
          <PageSkeleton rows={4} />
        ) : templates.isError ? (
          <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
        ) : templates.data.length === 0 ? (
          <EmptyState
            icon={Send}
            title="No messages to map"
            description="Messages that can go by WhatsApp appear here."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">WhatsApp templates</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Our message</TableHead>
                  <TableHead>Meta template</TableHead>
                  <TableHead className="hidden lg:table-cell">Parameters</TableHead>
                  <TableHead className="hidden md:table-cell">Changed</TableHead>
                  <TableHead className="sr-only">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.data.map((template) => (
                  <TableRow key={template.key}>
                    <TableCell className="font-medium">{template.label}</TableCell>
                    <TableCell>
                      {template.name ? (
                        <span className="flex flex-col gap-0.5">
                          <span className="font-mono text-sm break-all">{template.name}</span>
                          <span className="text-xs text-muted-foreground">
                            Language {template.language}
                          </span>
                          {template.isActive ? null : (
                            <Badge tone="neutral" className="self-start">
                              Off
                            </Badge>
                          )}
                        </span>
                      ) : (
                        <Badge tone="warning">Not mapped</Badge>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {placeholdersText(template.placeholders)}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-sm md:table-cell">
                      {template.updatedAt ? formatDateTime(template.updatedAt) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${template.label}`}
                        onClick={() => setEditing(template)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {editing ? <WhatsappDialog template={editing} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

/** INT-04: the messaging channels, a test per channel and the WhatsApp template mapping. */
export function MessagingSettings() {
  const { can } = useSession();
  return (
    <>
      <PageHeader
        title="Messaging"
        description="SMS, e-mail, push and WhatsApp: which are set up, a test message, and the WhatsApp templates."
      />
      <div className="flex flex-col gap-6">
        <ChannelsCard />
        <WhatsappCard />
        <p className="text-sm text-muted-foreground">
          The SMS budget and message texts are on the{" "}
          <Link href="/settings/sms" className="underline underline-offset-4">
            SMS page
          </Link>
          {can("message.view") ? (
            <>
              ; everything sent is in the{" "}
              <Link href="/settings/messages" className="underline underline-offset-4">
                message log
              </Link>
            </>
          ) : null}
          .
        </p>
      </div>
    </>
  );
}
