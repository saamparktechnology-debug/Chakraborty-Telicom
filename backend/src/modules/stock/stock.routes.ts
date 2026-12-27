import { Router } from "express";
import { Role } from "@prisma/client";
import { stockController } from "./stock.controller";
import { authenticate, requireRoles } from "../../middlewares/auth.middleware";
import { validateRequest } from "../../middlewares/validate.middleware";
import {
  amulInwardStockBodySchema,
  allocateToDseBodySchema,
  returnFromDseBodySchema,
  eodCashQuerySchema,
  recordDseCashHandoverBodySchema,
  dseProfileParamsSchema,
  dseProfileQuerySchema,
} from "./stock.validation";

const router = Router();

router.use(authenticate);

// GET /api/stock/overview (Admin sees Godown + all DSEs; DSE sees own live vehicle stock)
router.get("/overview", requireRoles(Role.ADMIN, Role.DSE), (req, res, next) =>
  stockController.getOverview(req, res, next),
);

// GET /api/stock/dse-profile/:dseId (Unified DSE profile: stock reconciliation, mismatch logs, cash handover, recent orders)
router.get(
  "/dse-profile/:dseId",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({
    params: dseProfileParamsSchema,
    query: dseProfileQuerySchema,
  }),
  (req, res, next) => stockController.getDseProfile(req, res, next),
);

// POST /api/stock/inward (Admin adds stock received from AMUL Dairy)
router.post(
  "/inward",
  requireRoles(Role.ADMIN),
  validateRequest({ body: amulInwardStockBodySchema }),
  (req, res, next) => stockController.addInward(req, res, next),
);

// POST /api/stock/allocate (Admin allocates Godown stock to DSE vehicle)
router.post(
  "/allocate",
  requireRoles(Role.ADMIN),
  validateRequest({ body: allocateToDseBodySchema }),
  (req, res, next) => stockController.allocateToDse(req, res, next),
);

// POST /api/stock/return (Admin records EOD unsold stock return from DSE back to Godown with mismatch tracking)
router.post(
  "/return",
  requireRoles(Role.ADMIN),
  validateRequest({ body: returnFromDseBodySchema }),
  (req, res, next) => stockController.returnFromDse(req, res, next),
);

// GET /api/stock/eod-cash (Admin sees all DSEs' EOD cash/UPI settlement; DSE sees own)
router.get(
  "/eod-cash",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({ query: eodCashQuerySchema }),
  (req, res, next) => stockController.getEodCashSummary(req, res, next),
);

// POST /api/stock/eod-cash (Admin records EOD Cash/UPI money received from DSE)
router.post(
  "/eod-cash",
  requireRoles(Role.ADMIN),
  validateRequest({ body: recordDseCashHandoverBodySchema }),
  (req, res, next) => stockController.recordDseCashHandover(req, res, next),
);

export default router;
