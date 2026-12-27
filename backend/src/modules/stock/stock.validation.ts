import { z } from "zod";

const stockItemLineSchema = z.object({
  productId: z.string().uuid(),
  cratesQty: z.coerce.number().int().min(0).default(0),
  looseQty: z.coerce.number().int().min(0).default(0),
  totalUnits: z.coerce.number().int().min(0).optional(),
  recordZeroReturn: z.boolean().optional(),
});

export const amulInwardStockBodySchema = z.object({
  items: z.array(stockItemLineSchema).min(1),
  referenceId: z.string().max(80).optional(),
  notes: z.string().max(300).optional(),
});

export const allocateToDseBodySchema = z.object({
  dseId: z.string().uuid(),
  items: z.array(stockItemLineSchema).min(1),
  notes: z.string().max(300).optional(),
});

export const returnFromDseBodySchema = z.object({
  dseId: z.string().uuid(),
  returnDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD)")
    .optional(),
  returnAllRemaining: z.boolean().default(false),
  clearRemainingOnMismatch: z.boolean().default(false),
  items: z.array(stockItemLineSchema).optional(),
  notes: z.string().max(300).optional(),
});

export const eodCashQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD)")
    .optional(),
});

export const dseProfileParamsSchema = z.object({
  dseId: z.string().uuid("Invalid DSE ID"),
});

export const dseProfileQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD)")
    .optional(),
});

export const recordDseCashHandoverBodySchema = z.object({
  dseId: z.string().uuid("Invalid DSE ID"),
  handoverDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD)")
    .optional(),
  handedOverCash: z.union([z.string(), z.number()]).optional().default(0),
  handedOverUpi: z.union([z.string(), z.number()]).optional().default(0),
  referenceNo: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
});
