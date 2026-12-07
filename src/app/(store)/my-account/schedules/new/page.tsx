import type { Metadata } from "next";
import { NewSchedule } from "@/features/schedules/customer";

export const metadata: Metadata = { title: "Set up a regular order" };

export default function Page() {
  return <NewSchedule />;
}
