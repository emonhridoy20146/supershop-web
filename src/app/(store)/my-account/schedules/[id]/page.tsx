import type { Metadata } from "next";
import { MySchedulePage } from "@/features/schedules/customer";

export const metadata: Metadata = { title: "Regular order" };

export default async function Page({ params }: PageProps<"/my-account/schedules/[id]">) {
  const { id } = await params;
  return <MySchedulePage id={id} />;
}
