import { Router } from 'express';
import { Role } from '@prisma/client';
import { analyticsController } from './analytics.controller';
import { authenticate, requireRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validate.middleware';
import {
  analyticsOverviewQuerySchema,
  analyticsTaxReportQuerySchema,
  analyticsProfitLossQuerySchema,
} from './analytics.validation';

const router = Router();

router.use(authenticate);

// GET /api/analytics/overview (Admin only)
router.get(
  '/overview',
  requireRoles(Role.ADMIN),
  validateRequest({ query: analyticsOverviewQuerySchema }),
  (req, res, next) => analyticsController.getOverview(req, res, next)
);

// GET /api/analytics/tax-report (Admin only — CSV or JSON for GST/tax filing)
router.get(
  '/tax-report',
  requireRoles(Role.ADMIN),
  validateRequest({ query: analyticsTaxReportQuerySchema }),
  (req, res, next) => analyticsController.getTaxReport(req, res, next)
);

// GET /api/analytics/profit-loss (Admin only — Purchase Cost vs Sales Income P&L comparison)
router.get(
  '/profit-loss',
  requireRoles(Role.ADMIN),
  validateRequest({ query: analyticsProfitLossQuerySchema }),
  (req, res, next) => analyticsController.getProfitLoss(req, res, next)
);

export default router;
