import { z } from 'zod';

export const analyticsOverviewQuerySchema = z.object({
  loadingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const analyticsTaxReportQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid from date (YYYY-MM-DD)').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid to date (YYYY-MM-DD)').optional(),
  billType: z.enum(['ALL', 'GST', 'NON_GST']).optional().default('ALL'),
  channel: z.enum(['ALL', 'B2B', 'B2C']).optional().default('ALL'),
  format: z.enum(['json', 'csv']).optional().default('csv'),
});

export const analyticsProfitLossQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid from date (YYYY-MM-DD)').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid to date (YYYY-MM-DD)').optional(),
  channel: z.enum(['ALL', 'B2B', 'B2C']).optional().default('ALL'),
});

export type TaxReportQuery = z.infer<typeof analyticsTaxReportQuerySchema>;
export type ProfitLossQuery = z.infer<typeof analyticsProfitLossQuerySchema>;

export const analyticsChannelSalesQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid from date (YYYY-MM-DD)').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid to date (YYYY-MM-DD)').optional(),
});
