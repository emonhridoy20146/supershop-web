import { redirect } from "next/navigation";

/** The link in the "we replied" SMS (API 7.15) opens the shopper's help request. */
export default async function Page({ params }: PageProps<"/account/tickets/[id]">) {
  const { id } = await params;
  redirect(`/my-account/requests/${encodeURIComponent(id)}`);
}
