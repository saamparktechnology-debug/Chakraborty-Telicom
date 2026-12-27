import { Router } from "express";
import { Role } from "@prisma/client";
import { customerSubscriptionsController } from "./customer-subscriptions.controller";
import {
  authenticate,
  requireRoles,
  enforceSelfOrStaff,
} from "../../middlewares/auth.middleware";
import { validateRequest } from "../../middlewares/validate.middleware";
import {
  walletTopupBodySchema,
  toggleSkipDayBodySchema,
  confirmDeliveryBodySchema,
  sendPeriodicBillBodySchema,
  createOneTimeOrderBodySchema,
  listOneTimeOrdersQuerySchema,
  oneTimeOrderIdParamSchema,
  deliverOneTimeOrderBodySchema,
} from "./customer-subscriptions.validation";

const router = Router();

router.use(authenticate);

// GET /api/customers/one-time-orders (Admin: all; DSE: assigned beat; Customer: own)
router.get(
  "/one-time-orders",
  requireRoles(Role.ADMIN, Role.DSE, Role.CUSTOMER),
  validateRequest({ query: listOneTimeOrdersQuerySchema }),
  (req, res, next) =>
    customerSubscriptionsController.listOneTimeOrders(req, res, next),
);

// POST /api/customers/one-time-orders (Customer, DSE, Admin places 1-day extra item order e.g. Curd)
router.post(
  "/one-time-orders",
  requireRoles(Role.CUSTOMER, Role.DSE, Role.ADMIN),
  validateRequest({ body: createOneTimeOrderBodySchema }),
  (req, res, next) =>
    customerSubscriptionsController.createOneTimeOrder(req, res, next),
);

// POST /api/customers/one-time-orders/:id/deliver (DSE or Admin fulfills 1-day order atomically)
router.post(
  "/one-time-orders/:id/deliver",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({
    params: oneTimeOrderIdParamSchema,
    body: deliverOneTimeOrderBodySchema,
  }),
  (req, res, next) =>
    customerSubscriptionsController.deliverOneTimeOrder(req, res, next),
);

// DELETE /api/customers/one-time-orders/:id (Cancel pending 1-day order)
router.delete(
  "/one-time-orders/:id",
  requireRoles(Role.CUSTOMER, Role.DSE, Role.ADMIN),
  validateRequest({ params: oneTimeOrderIdParamSchema }),
  (req, res, next) =>
    customerSubscriptionsController.cancelOneTimeOrder(req, res, next),
);

// POST /api/customers/:id/wallet-topup (Admin only)
router.post(
  "/:id/wallet-topup",
  requireRoles(Role.ADMIN),
  validateRequest({ body: walletTopupBodySchema }),
  (req, res, next) =>
    customerSubscriptionsController.walletTopup(req, res, next),
);

// GET /api/customers/:id/dashboard (Customer own only, DSE, Admin)
router.get(
  "/:id/dashboard",
  requireRoles(Role.ADMIN, Role.DSE, Role.CUSTOMER),
  enforceSelfOrStaff("id"),
  (req, res, next) =>
    customerSubscriptionsController.getDashboard(req, res, next),
);

// POST /api/customers/skip-days/toggle (Customer)
router.post(
  "/skip-days/toggle",
  requireRoles(Role.CUSTOMER, Role.ADMIN),
  validateRequest({ body: toggleSkipDayBodySchema }),
  (req, res, next) =>
    customerSubscriptionsController.toggleSkipDay(req, res, next),
);

// POST /api/customers/deliveries/confirm (DSE, Admin)
router.post(
  "/deliveries/confirm",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({ body: confirmDeliveryBodySchema }),
  (req, res, next) =>
    customerSubscriptionsController.confirmDelivery(req, res, next),
);

// POST /api/customers/:id/send-bill (Admin only)
router.post(
  "/:id/send-bill",
  requireRoles(Role.ADMIN),
  validateRequest({ body: sendPeriodicBillBodySchema }),
  (req, res, next) => customerSubscriptionsController.sendBill(req, res, next),
);

export default router;
