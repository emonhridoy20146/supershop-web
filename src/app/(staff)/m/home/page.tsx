import type { Metadata } from "next";
import { HandheldHome } from "@/features/handheld/home";

export const metadata: Metadata = { title: "Staff" };

export default function Page() {
  return <HandheldHome />;
}
