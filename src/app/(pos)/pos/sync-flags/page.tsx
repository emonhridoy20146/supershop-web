import { redirect } from "next/navigation";
import { syncReviewRedirect } from "@/features/desktop-sync/paths";

/**
 * The API's sync notifications link here (`/pos/sync-flags?terminalId=…&status=open`, D-252);
 * the queue itself is the back-office screen.
 */
export default async function Page({ searchParams }: PageProps<"/pos/sync-flags">) {
  redirect(syncReviewRedirect(await searchParams));
}
