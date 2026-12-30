import { z } from 'zod';
import { DseConnectionType, ProductCategoryScope, Role } from '@prisma/client';

export const onboardUserBodySchema = z.object({
  role: z.nativeEnum(Role),
  name: z.string().trim().min(2).max(120),
  shopName: z.string().trim().max(160).optional().nullable(),
  phone: z.string().trim().regex(/^\d{10}$/, 'Phone must be 10 digits'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(64, 'Password cannot exceed 64 characters')
    .default('Amul@2026!'),
  assignedDseId: z.string().uuid().optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  dseConnectionType: z.nativeEnum(DseConnectionType).optional().default(DseConnectionType.BOTH),
  homeConnectionRate: z.union([z.string(), z.number()]).optional().default(0),
  retailConnectionRate: z.union([z.string(), z.number()]).optional().default(0),
  productCategoryScope: z
    .nativeEnum(ProductCategoryScope)
    .optional()
    .default(ProductCategoryScope.BOTH),
  isTeaShop: z.boolean().optional().default(false),
  initialSubscription: z
    .object({
      productId: z.string().uuid(),
      dailyQty: z.number().int().positive().max(100),
    })
    .optional(),
});

export const updateUserParamsSchema = z.object({
  id: z.string().uuid('Valid user ID is required'),
});

export const updateUserBodySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  shopName: z.string().trim().max(160).optional().nullable(),
  phone: z.string().trim().regex(/^\d{10}$/, 'Phone must be 10 digits').optional(),
  address: z.string().trim().max(500).optional().nullable(),
  assignedDseId: z.string().uuid().optional().nullable(),
  dseConnectionType: z.nativeEnum(DseConnectionType).optional(),
  homeConnectionRate: z.union([z.string(), z.number()]).optional(),
  retailConnectionRate: z.union([z.string(), z.number()]).optional(),
  productCategoryScope: z.nativeEnum(ProductCategoryScope).optional(),
  isTeaShop: z.boolean().optional(),
});

export const adminResetPasswordParamsSchema = z.object({
  id: z.string().uuid('Valid user ID is required'),
});

export const adminResetPasswordBodySchema = z.object({
  newPassword: z
    .string()
    .min(6, 'New password must be at least 6 characters')
    .max(64, 'New password cannot exceed 64 characters'),
});

export const updateUserStatusParamsSchema = z.object({
  id: z.string().uuid('Valid user ID is required'),
});

export const updateUserStatusBodySchema = z.object({
  isActive: z.boolean(),
});

export const listRetailersQuerySchema = z.object({
  directOnly: z.enum(['true', 'false']).optional(),
});

export type OnboardUserInput = z.infer<typeof onboardUserBodySchema>;
export type UpdateUserInput = z.infer<typeof updateUserBodySchema>;
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordBodySchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusBodySchema>;
