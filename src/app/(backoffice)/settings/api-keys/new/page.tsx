import type { Metadata } from "next";
import { ApiKeyNew } from "@/features/integrations/api-keys";

export const metadata: Metadata = { title: "Issue API key" };

export default function Page() {
  return <ApiKeyNew />;
}
