import { textSchema } from "@supershop/shared";
import { z } from "zod";
import { blankToNull } from "./form-values";

export const crumbs = [
  { label: "Settings", href: "/settings" },
  { label: "Roles and permissions", href: "/settings/roles" },
];

export const detailsSchema = z.object({
  name: textSchema(60),
  description: blankToNull(textSchema(300)),
});
export type DetailsInput = z.input<typeof detailsSchema>;
export type DetailsOutput = z.output<typeof detailsSchema>;
