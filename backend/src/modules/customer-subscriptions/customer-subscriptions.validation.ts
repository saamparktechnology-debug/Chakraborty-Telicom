import { z } from "zod";

export const walletTopupBodySchema = z.object({
  amount: z.union([z.string(), z.number()]),
  notes: z.string().max(300).optional(),
});

export const toggleSkipDayBodySchema = z.object({
  customerId: z.string().uuid().optional(),
  skipDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  reason: z.string().max(255).optional(),
});

export const confirmDeliveryBodySchema = z.object({
  customerId: z.string().uuid(),
  deliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  deliveredQty: z.coerce.number().int().positive().optional(),
  isGstBill: z.boolean().default(false),
});

export const sendPeriodicBillBodySchema = z.object({
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isGstBill: z.boolean().default(false),
});

export const createOneTimeOrderBodySchema = z.object({
  customerId: z.string().uuid().optional(),
  productId: z.string().uuid("Valid product ID is required"),
  deliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Delivery date must be YYYY-MM-DD"),
  quantity: z.coerce.number().int().min(1).max(100),
  isGstBill: z.boolean().optional().default(false),
  notes: z.string().trim().max(255).optional(),
});

export const listOneTimeOrdersQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(["PENDING", "DELIVERED", "CANCELLED"]).optional(),
  customerId: z.string().uuid().optional(),
});

export const oneTimeOrderIdParamSchema = z.object({
  id: z.string().uuid("Valid one-time order ID is required"),
});

export const deliverOneTimeOrderBodySchema = z.object({
  isGstBill: z.boolean().optional().default(false),
  notes: z.string().trim().max(255).optional(),
});
