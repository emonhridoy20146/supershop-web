"use client";

import { FILE_PURPOSE_LIMITS, type FileDto, type FilePurpose } from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { ImageUp } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api } from "@/lib/api";

const TYPE_NAMES: Readonly<Record<string, string>> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
  "application/pdf": "PDF",
};

function typeNames(accept: readonly string[]): string {
  const names = accept.map((type) => TYPE_NAMES[type] ?? type);
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`
    : (names[0] ?? "");
}

/**
 * Chooses and uploads one file (an image, or a PDF where the purpose allows it) (06 §7): type and size are checked here for a quick answer and
 * again by the API, which re-encodes the picture. Calls `onUploaded` with the stored file.
 */
export function ImageUploadButton({
  purpose,
  onUploaded,
  disabled,
  children,
  variant = "outline",
  size,
}: {
  purpose: FilePurpose;
  onUploaded: (file: FileDto) => void | Promise<void>;
  disabled?: boolean;
  children: ReactNode;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const limits = FILE_PURPOSE_LIMITS[purpose];
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("purpose", purpose);
      form.set("file", file);
      return api.upload<FileDto>("/files", form);
    },
  });

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!limits.accept.includes(file.type)) {
      setError(`Use ${typeNames(limits.accept)}`);
    } else if (file.size > limits.maxBytes) {
      setError(`The image is larger than ${limits.maxBytes / (1024 * 1024)} MB`);
    } else {
      try {
        await onUploaded(await upload.mutateAsync(file));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "The image could not be uploaded");
      }
    }
    if (input.current) input.current.value = "";
  };

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={input}
        type="file"
        accept={limits.accept.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      <Button
        variant={variant}
        size={size}
        disabled={disabled || upload.isPending}
        aria-busy={upload.isPending}
        onClick={() => input.current?.click()}
        className="self-start"
      >
        <ImageUp aria-hidden />
        {upload.isPending ? "Uploading…" : children}
      </Button>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}
