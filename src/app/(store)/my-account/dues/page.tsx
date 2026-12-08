import type { Metadata } from "next";
import { MyDues } from "@/features/store/my-dues";

export const metadata: Metadata = { title: "Pay your dues" };

export default function Page() {
  return <MyDues />;
}
