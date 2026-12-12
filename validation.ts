import { z } from "zod";
export const label = z.string().trim().min(1).max(120);
export const quantity = z.number().int().positive().max(1000000);
export const schema = z.object({
  code: label.toUpperCase(),
  name: label,
  venue: label,
  category: label,
  date: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v).toISOString()),
  price: z.number().min(0).max(1000000).multipleOf(0.01),
  seats: quantity.min(0),
});
export const idOf = (v: unknown) => z.coerce.number().int().positive().parse(v);
