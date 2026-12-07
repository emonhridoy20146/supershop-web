import type { Metadata } from "next";
import { ApiKeysList } from "@/features/integrations/api-keys";

export const metadata: Metadata = { title: "API keys" };

export default function Page() {
  return <ApiKeysList />;
}
