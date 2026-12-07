import type { Metadata } from "next";
import { ApiKeyPage } from "@/features/integrations/api-keys";

export const metadata: Metadata = { title: "API key" };

export default async function Page({ params }: PageProps<"/settings/api-keys/[id]">) {
  const { id } = await params;
  return <ApiKeyPage id={id} />;
}
