import {
  DseConnectionType,
  ProductCategoryScope,
  Role,
  LedgerEntryType,
  OrderStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { Money } from '../../config/money';
import { AppError } from '../../middlewares/error.middleware';
import { AuthService } from '../auth/auth.service';
import { OnboardUserInput, UpdateUserInput } from './users.validation';
import { AuthenticatedUser } from '../../middlewares/auth.middleware';

export class UsersService {
  async onboardUser(actor: AuthenticatedUser, input: OnboardUserInput) {
    if (input.role === Role.ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot create another ADMIN via onboarding endpoint.');
    }
    if (input.role === Role.DSE && actor.role !== Role.ADMIN) {
      throw new AppError(403, 'FORBIDDEN_ROLE', 'Only ADMIN can create a DSE account.');
    }

    // Enforce DSE connection type when DSE onboards Retailers or Home Customers
    if (actor.role === Role.DSE) {
      if (
        input.role === Role.RETAILER &&
        actor.dseConnectionType === DseConnectionType.HOME
      ) {
        throw new AppError(
          403,
          'CONNECTION_TYPE_RESTRICTED',
          'Home-only DSE accounts cannot onboard B2B Retailers.',
        );
      }
      if (
        input.role === Role.CUSTOMER &&
        actor.dseConnectionType === DseConnectionType.RETAIL
      ) {
        throw new AppError(
          403,
          'CONNECTION_TYPE_RESTRICTED',
          'Retail-only DSE accounts cannot onboard Home Customers.',
        );
      }
    }

    const existing = await prisma.user.findUnique({ where: { phone: input.phone } });
    if (existing) {
      throw new AppError(409, 'DUPLICATE_PHONE', `Phone number ${input.phone} is already registered.`);
    }

    const assignedDseId =
      actor.role === Role.DSE
        ? actor.id
        : input.assignedDseId || null;

    if (assignedDseId) {
      const dseRecord = await prisma.user.findFirst({
        where: { id: assignedDseId, role: Role.DSE, isActive: true },
      });
      if (!dseRecord) {
        throw new AppError(400, 'INVALID_DSE', 'Selected DSE account does not exist or is inactive.');
      }
    }

    const passwordHash = AuthService.hashPassword(input.password);
    const homeRateStr = Money.toDecimalString(Money.toPaise(input.homeConnectionRate ?? 0));
    const retailRateStr = Money.toDecimalString(Money.toPaise(input.retailConnectionRate ?? 0));

    // If a restricted DSE onboards a Retailer, inherit the DSE's category scope so they cannot escalate permissions
    const resolvedCategoryScope =
      actor.role === Role.DSE &&
      actor.productCategoryScope &&
      actor.productCategoryScope !== ProductCategoryScope.BOTH
        ? actor.productCategoryScope
        : input.productCategoryScope || ProductCategoryScope.BOTH;

    return await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          role: input.role,
          name: input.name,
          shopName: input.shopName || null,
          phone: input.phone,
          passwordHash,
          assignedDseId,
          createdById: actor.id,
          address: input.address || null,
          isActive: true,
          dseConnectionType:
            input.role === Role.DSE
              ? input.dseConnectionType || DseConnectionType.BOTH
              : DseConnectionType.BOTH,
          homeConnectionRate: input.role === Role.DSE ? homeRateStr : '0.00',
          retailConnectionRate: input.role === Role.DSE ? retailRateStr : '0.00',
          productCategoryScope: resolvedCategoryScope,
          isTeaShop: input.role === Role.RETAILER ? Boolean(input.isTeaShop) : false,
        },
      });

      if (input.role === Role.RETAILER) {
        await tx.retailerBalance.create({
          data: {
            retailerId: created.id,
            currentDue: '0.00',
          },
        });
      }

      if (input.role === Role.CUSTOMER) {
        await tx.customerWallet.create({
          data: {
            customerId: created.id,
            walletBalance: '0.00',
          },
        });

        if (input.initialSubscription) {
          await tx.customerSubscription.create({
            data: {
              customerId: created.id,
              productId: input.initialSubscription.productId,
              dailyQty: input.initialSubscription.dailyQty,
              status: SubscriptionStatus.ACTIVE,
            },
          });
        }
      }

      return {
        id: created.id,
        role: created.role,
        name: created.name,
        shopName: created.shopName,
        phone: created.phone,
        assignedDseId: created.assignedDseId,
        address: created.address,
        dseConnectionType: created.dseConnectionType,
        homeConnectionRate: created.homeConnectionRate.toString(),
        retailConnectionRate: created.retailConnectionRate.toString(),
        productCategoryScope: created.productCategoryScope,
        isTeaShop: Boolean(created.isTeaShop),
      };
    });
  }

  async updateUser(
    actor: AuthenticatedUser,
    targetUserId: string,
    input: UpdateUserInput,
  ) {
    const target = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user account not found.');
    }

    if (target.role === Role.ADMIN && actor.id !== target.id) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot edit another ADMIN account.');
    }

    if (actor.role === Role.DSE) {
      const isAllowedRole = target.role === Role.RETAILER || target.role === Role.CUSTOMER;
      if (!isAllowedRole || target.assignedDseId !== actor.id) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'DSE can only edit Retailers and Customers assigned to their own beat.',
        );
      }
    }

    if (input.phone && input.phone !== target.phone) {
      const dup = await prisma.user.findFirst({
        where: { phone: input.phone, NOT: { id: target.id } },
      });
      if (dup) {
        throw new AppError(
          409,
          'DUPLICATE_PHONE',
          `Phone number ${input.phone} is already registered to another account.`,
        );
      }
    }

    const updateData: Record<string, unknown> = {};
    if (input.name !== undefined) updateData.name = input.name.trim();
    if (input.shopName !== undefined) updateData.shopName = input.shopName?.trim() || null;
    if (input.phone !== undefined) updateData.phone = input.phone.trim();
    if (input.address !== undefined) updateData.address = input.address?.trim() || null;

    // Only Admin can reassign DSE or change DSE connection types / rates / category permissions
    if (actor.role === Role.ADMIN) {
      if (input.assignedDseId !== undefined) {
        if (input.assignedDseId) {
          const dseRecord = await prisma.user.findFirst({
            where: { id: input.assignedDseId, role: Role.DSE, isActive: true },
          });
          if (!dseRecord) {
            throw new AppError(400, 'INVALID_DSE', 'Selected DSE account does not exist or is inactive.');
          }
          updateData.assignedDseId = input.assignedDseId;
        } else {
          updateData.assignedDseId = null;
        }
      }

      if (target.role === Role.DSE) {
        if (input.dseConnectionType !== undefined) {
          updateData.dseConnectionType = input.dseConnectionType;
        }
        if (input.homeConnectionRate !== undefined) {
          updateData.homeConnectionRate = Money.toDecimalString(
            Money.toPaise(input.homeConnectionRate),
          );
        }
        if (input.retailConnectionRate !== undefined) {
          updateData.retailConnectionRate = Money.toDecimalString(
            Money.toPaise(input.retailConnectionRate),
          );
        }
      }

      if (input.productCategoryScope !== undefined) {
        updateData.productCategoryScope = input.productCategoryScope;
      }
      if (input.isTeaShop !== undefined && target.role === Role.RETAILER) {
        updateData.isTeaShop = Boolean(input.isTeaShop);
      }
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: updateData,
    });

    return {
      id: updated.id,
      role: updated.role,
      name: updated.name,
      shopName: updated.shopName,
      phone: updated.phone,
      address: updated.address,
      assignedDseId: updated.assignedDseId,
      isActive: updated.isActive,
      dseConnectionType: updated.dseConnectionType,
      homeConnectionRate: updated.homeConnectionRate.toString(),
      retailConnectionRate: updated.retailConnectionRate.toString(),
      productCategoryScope: updated.productCategoryScope,
    };
  }

  async resetUserPassword(actor: AuthenticatedUser, targetUserId: string, newPassword: string) {
    const target = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target || !target.isActive) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user account not found or inactive.');
    }

    if (actor.role === Role.DSE) {
      const isAllowedRole = target.role === Role.RETAILER || target.role === Role.CUSTOMER;
      const isAssignedToDse = target.assignedDseId === actor.id;
      if (!isAllowedRole || !isAssignedToDse) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'DSE can only reset passwords for Retailers and Customers assigned to their beat.',
        );
      }
    }

    const newPasswordHash = AuthService.hashPassword(newPassword);

    await prisma.user.update({
      where: { id: target.id },
      data: {
        passwordHash: newPasswordHash,
        mfaSecret: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    try {
      await prisma.authSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // Ignore if auth_sessions table is not present
    }

    return {
      userId: target.id,
      phone: target.phone,
      role: target.role,
      message: `Password for ${target.shopName || target.name} (${target.phone}) has been reset successfully.`,
    };
  }

  async updateUserStatus(actor: AuthenticatedUser, targetUserId: string, isActive: boolean) {
    if (actor.id === targetUserId && !isActive) {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own admin account.');
    }

    const target = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user account not found.');
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { isActive },
    });

    if (!isActive) {
      try {
        await prisma.authSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } catch {
        // Ignore if auth_sessions table is not present
      }
    }

    return {
      userId: updated.id,
      name: updated.name,
      phone: updated.phone,
      role: updated.role,
      isActive: updated.isActive,
      message: isActive
        ? `${updated.name} (${updated.phone}) has been reactivated.`
        : `${updated.name} (${updated.phone}) has been deactivated and signed out.`,
    };
  }

  async listDses() {
    const dses = await prisma.user.findMany({
      where: { role: Role.DSE },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    return await Promise.all(
      dses.map(async (dse) => {
        const [assignedRetailers, assignedCustomers, pendingDeliveries, ledgerEntries] = await Promise.all([
          prisma.user.count({ where: { role: Role.RETAILER, assignedDseId: dse.id } }),
          prisma.user.count({ where: { role: Role.CUSTOMER, assignedDseId: dse.id } }),
          prisma.retailerOrder.count({ where: { dseId: dse.id, status: OrderStatus.INDENTED } }),
          prisma.ledgerTransaction.findMany({
            where: { recordedById: dse.id, createdAt: { gte: todayStart } },
          }),
        ]);

        let cashPaise = 0n;
        let upiPaise = 0n;
        let billedPaise = 0n;
        for (const entry of ledgerEntries) {
          if (entry.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
            cashPaise += Money.toPaise(entry.amount.toString());
          } else if (entry.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
            upiPaise += Money.toPaise(entry.amount.toString());
          } else if (entry.entryType === LedgerEntryType.INVOICE_DEBIT) {
            billedPaise += Money.toPaise(entry.amount.toString());
          }
        }

        return {
          id: dse.id,
          name: dse.name,
          phone: dse.phone,
          address: dse.address,
          isActive: dse.isActive,
          dseConnectionType: dse.dseConnectionType,
          homeConnectionRate: dse.homeConnectionRate.toString(),
          retailConnectionRate: dse.retailConnectionRate.toString(),
          productCategoryScope: dse.productCategoryScope,
          assignedRetailers,
          assignedCustomers,
          pendingDeliveries,
          todayCashCollected: Money.toDecimalString(cashPaise),
          todayUpiCollected: Money.toDecimalString(upiPaise),
          todayTotalBilled: Money.toDecimalString(billedPaise),
        };
      })
    );
  }

  async listRetailers(actor: AuthenticatedUser, directOnly?: boolean) {
    const whereClause: Record<string, unknown> = { role: Role.RETAILER, isActive: true };
    if (directOnly) {
      whereClause.assignedDseId = null;
    } else if (actor.role === Role.DSE) {
      whereClause.assignedDseId = actor.id;
    }

    const retailers = await prisma.user.findMany({
      where: whereClause,
      include: {
        retailerBalance: true,
        assignedDse: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return retailers.map((r) => ({
      id: r.id,
      name: r.name,
      shopName: r.shopName,
      phone: r.phone,
      address: r.address,
      assignedDseId: r.assignedDseId,
      assignedDse: r.assignedDse,
      productCategoryScope: r.productCategoryScope,
      isTeaShop: Boolean(r.isTeaShop),
      currentDue: r.retailerBalance ? r.retailerBalance.currentDue.toString() : '0.00',
    }));
  }

  async listCustomers(actor: AuthenticatedUser) {
    const whereClause: Record<string, unknown> = { role: Role.CUSTOMER, isActive: true };
    if (actor.role === Role.DSE) {
      whereClause.assignedDseId = actor.id;
    }

    const customers = await prisma.user.findMany({
      where: whereClause,
      include: {
        customerWallet: true,
        subscriptions: { include: { product: true } },
        skipDays: true,
        assignedDse: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      address: c.address,
      assignedDseId: c.assignedDseId,
      assignedDse: c.assignedDse,
      walletBalance: c.customerWallet ? c.customerWallet.walletBalance.toString() : '0.00',
      subscriptions: c.subscriptions,
      skipDays: c.skipDays,
    }));
  }
}

export const usersService = new UsersService();
