import { Router } from "express";
import { Role } from "@prisma/client";
import { usersController } from "./users.controller";
import { authenticate, requireRoles } from "../../middlewares/auth.middleware";
import { validateRequest } from "../../middlewares/validate.middleware";
import {
  onboardUserBodySchema,
  updateUserParamsSchema,
  updateUserBodySchema,
  listRetailersQuerySchema,
  adminResetPasswordParamsSchema,
  adminResetPasswordBodySchema,
  updateUserStatusParamsSchema,
  updateUserStatusBodySchema,
} from "./users.validation";

const router = Router();

router.use(authenticate);

// POST /api/users/onboard
router.post(
  "/onboard",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({ body: onboardUserBodySchema }),
  (req, res, next) => usersController.onboard(req, res, next),
);

// PUT /api/users/:id (Admin: edit DSE/Retailer/Customer; DSE: edit assigned Retailer/Customer)
router.put(
  "/:id",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({
    params: updateUserParamsSchema,
    body: updateUserBodySchema,
  }),
  (req, res, next) => usersController.updateUser(req, res, next),
);

// POST /api/users/:id/reset-password (Admin: any user; DSE: assigned Retailer/Customer)
router.post(
  "/:id/reset-password",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({
    params: adminResetPasswordParamsSchema,
    body: adminResetPasswordBodySchema,
  }),
  (req, res, next) => usersController.resetUserPassword(req, res, next),
);

// PATCH /api/users/:id/status (Admin: activate or deactivate a DSE/user account)
router.patch(
  "/:id/status",
  requireRoles(Role.ADMIN),
  validateRequest({
    params: updateUserStatusParamsSchema,
    body: updateUserStatusBodySchema,
  }),
  (req, res, next) => usersController.updateUserStatus(req, res, next),
);

// GET /api/users/dse
router.get("/dse", requireRoles(Role.ADMIN), (req, res, next) =>
  usersController.listDses(req, res, next),
);

// GET /api/users/retailers
router.get(
  "/retailers",
  requireRoles(Role.ADMIN, Role.DSE),
  validateRequest({ query: listRetailersQuerySchema }),
  (req, res, next) => usersController.listRetailers(req, res, next),
);

// GET /api/users/customers
router.get("/customers", requireRoles(Role.ADMIN, Role.DSE), (req, res, next) =>
  usersController.listCustomers(req, res, next),
);

export default router;
