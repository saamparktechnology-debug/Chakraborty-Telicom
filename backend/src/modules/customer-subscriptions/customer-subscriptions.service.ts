import { z } from "zod";
import {
  DseConnectionType,
  LedgerEntryType,
  OneTimeOrderStatus,
  ProductCategoryScope,
  ProductType,
  Role,
  SubscriptionStatus,
  StockMovementType,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { Money } from "../../config/money";
import { env } from "../../config/env";
import { AppError } from "../../middlewares/error.middleware";
import { AuthenticatedUser } from "../../middlewares/auth.middleware";
import {
  walletTopupBodySchema,
  toggleSkipDayBodySchema,
  confirmDeliveryBodySchema,
  sendPeriodicBillBodySchema,
  createOneTimeOrderBodySchema,
  deliverOneTimeOrderBodySchema,
} from "./customer-subscriptions.validation";

export class CustomerSubscriptionsService {
  private computeInclusiveGstSplit(
    totalPaise: bigint,
    isGstBill: boolean,
    gstPct: number,
  ) {
    if (!isGstBill || gstPct <= 0) {
      return { taxablePaise: totalPaise, gstPaise: 0n };
    }
    const rateBps = BigInt(Math.round(gstPct * 100));
    const denom = 10000n + rateBps;
    const taxablePaise = (totalPaise * 10000n + denom / 2n) / denom;
    const gstPaise = totalPaise - taxablePaise;
    return { taxablePaise, gstPaise };
  }

  async topUpWallet(
    customerId: string,
    actor: AuthenticatedUser,
    input: z.infer<typeof walletTopupBodySchema>,
  ) {
    const topupPaise = Money.toPaise(input.amount);
    if (topupPaise <= 0n) {
      throw new AppError(
        400,
        "INVALID_AMOUNT",
        "Top-up amount must be greater than zero.",
      );
    }

    return await prisma.$transaction(async (tx) => {
      const current = await tx.customerWallet.findUnique({
        where: { customerId },
      });
      const currentPaise = Money.toPaise(
        current ? current.walletBalance.toString() : "0.00",
      );
      const nextPaise = currentPaise + topupPaise;

      const updated = await tx.customerWallet.upsert({
        where: { customerId },
        update: { walletBalance: Money.toDecimalString(nextPaise) },
        create: { customerId, walletBalance: Money.toDecimalString(nextPaise) },
      });

      await tx.ledgerTransaction.create({
        data: {
          userId: customerId,
          recordedById: actor.id,
          entryType: LedgerEntryType.WALLET_TOPUP_CREDIT,
          amount: Money.toDecimalString(topupPaise),
          referenceId: `TOPUP-${Date.now().toString().slice(-6)}`,
          notes: input.notes || "Prepaid wallet recharge by Admin",
        },
      });

      return {
        customerId,
        walletBalance: updated.walletBalance.toString(),
      };
    });
  }

  async getCustomerDashboard(customerId: string) {
    const [
      customer,
      wallet,
      subscriptions,
      skipDays,
      deliveries,
      bills,
      ledger,
      oneTimeOrders,
      catalogProducts,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          name: true,
          phone: true,
          address: true,
          assignedDseId: true,
        },
      }),
      prisma.customerWallet.findUnique({ where: { customerId } }),
      prisma.customerSubscription.findMany({
        where: { customerId },
        include: { product: true },
      }),
      prisma.customerSkipDay.findMany({
        where: { customerId },
        orderBy: { skipDate: "asc" },
      }),
      prisma.customerDailyDelivery.findMany({
        where: { customerId },
        include: { product: true },
        orderBy: { deliveryDate: "desc" },
        take: 30,
      }),
      prisma.customerMonthlyBill.findMany({
        where: { customerId },
        orderBy: { sentAt: "desc" },
      }),
      prisma.ledgerTransaction.findMany({
        where: { userId: customerId },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.customerOneTimeOrder.findMany({
        where: { customerId },
        include: { product: true },
        orderBy: [{ deliveryDate: "desc" }, { createdAt: "desc" }],
        take: 30,
      }),
      prisma.product.findMany({
        where: { isAvailable: true },
        orderBy: { name: "asc" },
      }),
    ]);

    if (!customer) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found.");
    }

    return {
      customer,
      walletBalance: wallet ? wallet.walletBalance.toString() : "0.00",
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        productId: s.productId,
        productName: s.product.name,
        productImageUrl: s.product.imageFrontUrl || s.product.imageUrl || null,
        customerPrice: s.product.customerPrice.toString(),
        gstPercentage: Number(s.product.gstPercentage.toString()),
        dailyQty: s.dailyQty,
        status: s.status,
      })),
      skipDays: skipDays.map((sk) => ({
        id: sk.id,
        skipDate: sk.skipDate.toISOString().slice(0, 10),
        reason: sk.reason,
      })),
      deliveries: deliveries.map((d) => ({
        id: d.id,
        deliveryDate: d.deliveryDate.toISOString().slice(0, 10),
        productId: d.productId,
        productName: d.product.name,
        productImageUrl: d.product.imageFrontUrl || d.product.imageUrl || null,
        deliveredQty: d.deliveredQty,
        isGstBill: d.isGstBill,
        gstPercentage: Number(d.gstPercentage.toString()),
        taxableAmount: d.taxableAmount.toString(),
        gstAmount: d.gstAmount.toString(),
        deductedAmount: d.deductedAmount.toString(),
        walletBalanceAfter: d.walletBalanceAfter.toString(),
      })),
      bills: bills.map((b) => ({
        id: b.id,
        billNumber: b.billNumber,
        periodStart: b.periodStart.toISOString().slice(0, 10),
        periodEnd: b.periodEnd.toISOString().slice(0, 10),
        isGstBill: b.isGstBill,
        taxableAmount: b.taxableAmount.toString(),
        gstAmount: b.gstAmount.toString(),
        deliveriesAmount: b.deliveriesAmount.toString(),
        topupsAmount: b.topupsAmount.toString(),
        closingBalance: b.closingBalance.toString(),
        sentAt: b.sentAt.toISOString(),
      })),
      ledger: ledger.map((l) => ({
        id: l.id,
        entryType: l.entryType,
        amount: l.amount.toString(),
        referenceId: l.referenceId,
        notes: l.notes,
        createdAt: l.createdAt.toISOString(),
      })),
      oneTimeOrders: oneTimeOrders.map((o) => ({
        id: o.id,
        customerId: o.customerId,
        productId: o.productId,
        productName: o.product.name,
        productType: o.product.productType,
        productImageUrl: o.product.imageFrontUrl || o.product.imageUrl || null,
        deliveryDate: o.deliveryDate.toISOString().slice(0, 10),
        quantity: o.quantity,
        status: o.status,
        unitPrice: o.unitPrice.toString(),
        totalAmount: o.totalAmount.toString(),
        notes: o.notes,
        deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
        createdAt: o.createdAt.toISOString(),
      })),
      catalogProducts: catalogProducts.map((p) => ({
        id: p.id,
        skuCode: p.skuCode,
        name: p.name,
        category: p.category,
        productType: p.productType,
        unitType: p.unitType,
        unitsPerCrate: p.unitsPerCrate,
        customerPrice: p.customerPrice.toString(),
        mrp: p.mrp.toString(),
        gstPercentage: Number(p.gstPercentage.toString()),
        imageUrl: p.imageFrontUrl || p.imageUrl || null,
      })),
    };
  }

  async toggleSkipDay(
    actor: AuthenticatedUser,
    input: z.infer<typeof toggleSkipDayBodySchema>,
  ) {
    const targetCustomerId =
      actor.role === Role.CUSTOMER ? actor.id : input.customerId || actor.id;
    const skipDateObj = new Date(`${input.skipDate}T00:00:00.000Z`);

    const existing = await prisma.customerSkipDay.findUnique({
      where: {
        customerId_skipDate: {
          customerId: targetCustomerId,
          skipDate: skipDateObj,
        },
      },
    });

    if (existing) {
      await prisma.customerSkipDay.delete({ where: { id: existing.id } });
      return { skipped: false, skipDate: input.skipDate };
    } else {
      await prisma.customerSkipDay.create({
        data: {
          customerId: targetCustomerId,
          skipDate: skipDateObj,
          reason: input.reason || "Customer marked Skip in app",
        },
      });
      return { skipped: true, skipDate: input.skipDate };
    }
  }

  async confirmDailyDelivery(
    actor: AuthenticatedUser,
    input: z.infer<typeof confirmDeliveryBodySchema>,
  ) {
    if (
      actor.role === Role.DSE &&
      actor.dseConnectionType === DseConnectionType.RETAIL
    ) {
      throw new AppError(
        403,
        "CONNECTION_TYPE_RESTRICTED",
        "Retail-only DSE accounts cannot perform Home Customer deliveries.",
      );
    }
    const dateStr = input.deliveryDate || new Date().toISOString().slice(0, 10);
    const deliveryDateObj = new Date(`${dateStr}T00:00:00.000Z`);

    return await prisma.$transaction(async (tx) => {
      const customer = await tx.user.findUnique({
        where: { id: input.customerId },
      });
      if (!customer || customer.role !== Role.CUSTOMER) {
        throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found.");
      }

      const skipEntry = await tx.customerSkipDay.findUnique({
        where: {
          customerId_skipDate: {
            customerId: input.customerId,
            skipDate: deliveryDateObj,
          },
        },
      });
      if (skipEntry) {
        throw new AppError(
          400,
          "DATE_SKIPPED",
          `Customer marked ${dateStr} as "Skip — Not Needed". Delivery blocked.`,
        );
      }

      const activeSub = await tx.customerSubscription.findFirst({
        where: {
          customerId: input.customerId,
          status: SubscriptionStatus.ACTIVE,
        },
        include: { product: true },
      });

      if (!activeSub) {
        throw new AppError(
          400,
          "NO_ACTIVE_SUBSCRIPTION",
          "Customer has no active subscription.",
        );
      }

      const qtyToDeliver = input.deliveredQty ?? activeSub.dailyQty;
      const product = activeSub.product;

      // Vehicle Stock vs Main Godown Stock Resolution:
      // - If actor is DSE: strictly require and deduct from DSE's Live Vehicle Stock (400 INSUFFICIENT_VEHICLE_STOCK if insufficient).
      // - If actor is ADMIN (or Direct Customer with no DSE / DSE vehicle has 0 stock when Admin confirms from Web Portal): deduct from Main Godown Stock.
      const candidateDseId =
        actor.role === Role.DSE ? actor.id : customer.assignedDseId || null;

      const dseStock = candidateDseId
        ? await tx.dseStock.findUnique({
            where: {
              dseId_productId: { dseId: candidateDseId, productId: product.id },
            },
          })
        : null;

      const useVehicleStock =
        actor.role === Role.DSE ||
        (candidateDseId !== null &&
          dseStock !== null &&
          dseStock.liveQty >= qtyToDeliver);

      if (useVehicleStock && candidateDseId) {
        if (!dseStock || dseStock.liveQty < qtyToDeliver) {
          throw new AppError(
            400,
            "INSUFFICIENT_VEHICLE_STOCK",
            `400 Insufficient Vehicle Stock for ${product.name}: available ${dseStock?.liveQty || 0} units, required ${qtyToDeliver} units.`,
          );
        }

        const updatedDseStock = await tx.dseStock.update({
          where: { id: dseStock.id },
          data: { liveQty: { decrement: qtyToDeliver } },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            dseId: candidateDseId,
            recordedById: actor.id,
            movementType: StockMovementType.CUSTOMER_DROP_DEDUCTION,
            quantity: qtyToDeliver,
            godownBalanceAfter: product.godownStockQty,
            dseBalanceAfter: updatedDseStock.liveQty,
            referenceId: `DROP-${dateStr}`,
            notes: `Daily milk drop to ${customer.name} (from DSE Vehicle)`,
          },
        });
      } else {
        const currentGodownQty = product.godownStockQty ?? 0;
        if (currentGodownQty < qtyToDeliver && actor.role !== Role.ADMIN) {
          throw new AppError(
            400,
            "INSUFFICIENT_GODOWN_STOCK",
            `400 Insufficient Main Godown Stock for ${product.name}: available ${currentGodownQty} units.`,
          );
        }

        const nextGodownQty = Math.max(0, currentGodownQty - qtyToDeliver);
        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: { godownStockQty: nextGodownQty },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            recordedById: actor.id,
            movementType: StockMovementType.CUSTOMER_DROP_DEDUCTION,
            quantity: qtyToDeliver,
            godownBalanceAfter: updatedProduct.godownStockQty,
            referenceId: `DROP-${dateStr}`,
            notes: `Direct / Hub milk drop to ${customer.name} (from Main Godown)`,
          },
        });
      }

      const deductionPaise = Money.multiplyQty(
        product.customerPrice.toString(),
        qtyToDeliver,
      );
      const gstPct = Number(product.gstPercentage.toString());
      const { taxablePaise, gstPaise } = this.computeInclusiveGstSplit(
        deductionPaise,
        Boolean(input.isGstBill),
        gstPct,
      );

      const wallet = await tx.customerWallet.findUnique({
        where: { customerId: input.customerId },
      });
      const currentPaise = Money.toPaise(
        wallet ? wallet.walletBalance.toString() : "0.00",
      );
      const afterPaise = currentPaise - deductionPaise;

      if (env.NEGATIVE_WALLET_POLICY === "BLOCK" && afterPaise < 0n) {
        throw new AppError(
          400,
          "INSUFFICIENT_WALLET_BALANCE",
          `Insufficient customer wallet balance (₹${Money.toDecimalString(currentPaise)}) for ₹${Money.toDecimalString(deductionPaise)} deduction.`,
        );
      }

      const updatedWallet = await tx.customerWallet.upsert({
        where: { customerId: input.customerId },
        update: { walletBalance: Money.toDecimalString(afterPaise) },
        create: {
          customerId: input.customerId,
          walletBalance: Money.toDecimalString(afterPaise),
        },
      });

      const delivery = await tx.customerDailyDelivery.create({
        data: {
          customerId: input.customerId,
          dseId: candidateDseId,
          deliveryDate: deliveryDateObj,
          productId: product.id,
          deliveredQty: qtyToDeliver,
          isGstBill: Boolean(input.isGstBill),
          gstPercentage: input.isGstBill ? gstPct.toFixed(2) : "0.00",
          taxableAmount: Money.toDecimalString(taxablePaise),
          gstAmount: Money.toDecimalString(gstPaise),
          purchasePrice: activeSub.product.purchasePrice.toString(),
          deductedAmount: Money.toDecimalString(deductionPaise),
          walletBalanceAfter: updatedWallet.walletBalance.toString(),
        },
      });

      const gstNote = input.isGstBill
        ? ` [GST ${gstPct}%: Taxable ₹${Money.toDecimalString(taxablePaise)} + GST ₹${Money.toDecimalString(gstPaise)}]`
        : " [Non-GST]";

      await tx.ledgerTransaction.create({
        data: {
          userId: input.customerId,
          recordedById: actor.id,
          entryType: LedgerEntryType.DAILY_DELIVERY_DEBIT,
          amount: Money.toDecimalString(deductionPaise),
          referenceId: delivery.id,
          notes: `Daily milk drop: ${qtyToDeliver} × ${product.name}${gstNote}`,
        },
      });

      return {
        deliveryId: delivery.id,
        deductedAmount: Money.toDecimalString(deductionPaise),
        taxableAmount: Money.toDecimalString(taxablePaise),
        gstAmount: Money.toDecimalString(gstPaise),
        walletBalanceAfter: updatedWallet.walletBalance.toString(),
      };
    });
  }

  async sendPeriodicBill(
    customerId: string,
    _actor: AuthenticatedUser,
    input: z.infer<typeof sendPeriodicBillBodySchema>,
  ) {
    const startObj = new Date(`${input.periodStart}T00:00:00.000Z`);
    const endObj = new Date(`${input.periodEnd}T23:59:59.999Z`);

    const [deliveries, topups, wallet] = await Promise.all([
      prisma.customerDailyDelivery.findMany({
        where: {
          customerId,
          deliveryDate: { gte: startObj, lte: endObj },
        },
        include: { product: true },
      }),
      prisma.ledgerTransaction.findMany({
        where: {
          userId: customerId,
          entryType: LedgerEntryType.WALLET_TOPUP_CREDIT,
          createdAt: { gte: startObj, lte: endObj },
        },
      }),
      prisma.customerWallet.findUnique({ where: { customerId } }),
    ]);

    let deliveriesPaise = 0n;
    let taxablePaise = 0n;
    let gstPaise = 0n;

    for (const d of deliveries) {
      const amtPaise = Money.toPaise(d.deductedAmount.toString());
      deliveriesPaise += amtPaise;
      const pct = Number(d.product.gstPercentage.toString());
      const split = this.computeInclusiveGstSplit(
        amtPaise,
        Boolean(input.isGstBill || d.isGstBill),
        pct,
      );
      taxablePaise += split.taxablePaise;
      gstPaise += split.gstPaise;
    }

    let topupsPaise = 0n;
    for (const t of topups) {
      topupsPaise += Money.toPaise(t.amount.toString());
    }

    const billNumber = `BILL-2026-${Date.now().toString().slice(-5)}`;
    const bill = await prisma.customerMonthlyBill.create({
      data: {
        billNumber,
        customerId,
        periodStart: startObj,
        periodEnd: endObj,
        isGstBill: Boolean(input.isGstBill),
        taxableAmount: Money.toDecimalString(taxablePaise),
        gstAmount: Money.toDecimalString(gstPaise),
        deliveriesAmount: Money.toDecimalString(deliveriesPaise),
        topupsAmount: Money.toDecimalString(topupsPaise),
        closingBalance: wallet ? wallet.walletBalance.toString() : "0.00",
      },
    });

    return {
      ...bill,
      taxableAmount: bill.taxableAmount.toString(),
      gstAmount: bill.gstAmount.toString(),
      deliveriesAmount: bill.deliveriesAmount.toString(),
      topupsAmount: bill.topupsAmount.toString(),
      closingBalance: bill.closingBalance.toString(),
    };
  }

  /**
   * One-Time Extra Item Order (e.g. House takes daily Milk, orders Curd for 1 day)
   */
  async listOneTimeOrders(
    actor: AuthenticatedUser,
    filters?: {
      date?: string;
      status?: "PENDING" | "DELIVERED" | "CANCELLED";
      customerId?: string;
    },
  ) {
    const where: Record<string, unknown> = {};
    if (actor.role === Role.CUSTOMER) {
      where.customerId = actor.id;
    } else if (actor.role === Role.DSE) {
      where.OR = [
        { dseId: actor.id },
        { customer: { assignedDseId: actor.id } },
      ];
    } else if (filters?.customerId) {
      where.customerId = filters.customerId;
    }

    if (filters?.date) {
      where.deliveryDate = new Date(`${filters.date}T00:00:00.000Z`);
    }
    if (filters?.status) {
      where.status = filters.status as OneTimeOrderStatus;
    }

    const orders = await prisma.customerOneTimeOrder.findMany({
      where,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            address: true,
            assignedDseId: true,
          },
        },
        product: true,
        dse: { select: { id: true, name: true, phone: true } },
        deliveredBy: { select: { id: true, name: true } },
      },
      orderBy: [{ deliveryDate: "asc" }, { createdAt: "desc" }],
      take: 100,
    });

    // If DSE has restricted productCategoryScope, only show permitted category orders
    const filtered =
      actor.role === Role.DSE &&
      actor.productCategoryScope &&
      actor.productCategoryScope !== ProductCategoryScope.BOTH
        ? orders.filter(
            (o) =>
              String(o.product.productType || ProductType.DAIRY) ===
              String(actor.productCategoryScope),
          )
        : orders;

    return filtered.map((o) => ({
      id: o.id,
      customerId: o.customerId,
      customerName: o.customer.name,
      customerPhone: o.customer.phone,
      customerAddress: o.customer.address,
      dseId: o.dseId || o.customer.assignedDseId,
      dseName: o.dse?.name || null,
      productId: o.productId,
      productName: o.product.name,
      productType: o.product.productType,
      productImageUrl: o.product.imageFrontUrl || o.product.imageUrl || null,
      deliveryDate: o.deliveryDate.toISOString().slice(0, 10),
      quantity: o.quantity,
      status: o.status,
      isGstBill: o.isGstBill,
      unitPrice: o.unitPrice.toString(),
      totalAmount: o.totalAmount.toString(),
      notes: o.notes,
      deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
      deliveredByName: o.deliveredBy?.name || null,
      createdAt: o.createdAt.toISOString(),
    }));
  }

  async createOneTimeOrder(
    actor: AuthenticatedUser,
    input: z.infer<typeof createOneTimeOrderBodySchema>,
  ) {
    if (
      actor.role === Role.DSE &&
      actor.dseConnectionType === DseConnectionType.RETAIL
    ) {
      throw new AppError(
        403,
        "CONNECTION_TYPE_RESTRICTED",
        "Retail-only DSE accounts cannot place Home Customer orders.",
      );
    }

    const targetCustomerId =
      actor.role === Role.CUSTOMER ? actor.id : input.customerId;
    if (!targetCustomerId) {
      throw new AppError(400, "CUSTOMER_REQUIRED", "Customer ID is required.");
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (input.deliveryDate < todayStr) {
      throw new AppError(
        400,
        "PAST_DATE_NOT_ALLOWED",
        "One-time extra orders can only be placed for today or a future date.",
      );
    }

    const [customer, product] = await Promise.all([
      prisma.user.findUnique({ where: { id: targetCustomerId } }),
      prisma.product.findUnique({ where: { id: input.productId } }),
    ]);

    if (!customer || customer.role !== Role.CUSTOMER || !customer.isActive) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Active customer account not found.");
    }
    if (
      actor.role === Role.DSE &&
      customer.assignedDseId &&
      customer.assignedDseId !== actor.id
    ) {
      throw new AppError(
        403,
        "FORBIDDEN_OWNERSHIP",
        "You can only place one-time orders for customers assigned to your beat.",
      );
    }
    if (!product || !product.isAvailable) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Selected product is not available.");
    }

    if (
      actor.role === Role.DSE &&
      actor.productCategoryScope &&
      actor.productCategoryScope !== ProductCategoryScope.BOTH &&
      String(product.productType || ProductType.DAIRY) !==
        String(actor.productCategoryScope)
    ) {
      throw new AppError(
        403,
        "CATEGORY_NOT_PERMITTED",
        `Your DSE account is restricted to ${actor.productCategoryScope} products and cannot order ${product.name} (${product.productType}).`,
      );
    }

    const unitPricePaise = Money.toPaise(product.customerPrice.toString());
    const totalAmountPaise = unitPricePaise * BigInt(input.quantity);

    const created = await prisma.customerOneTimeOrder.create({
      data: {
        customerId: customer.id,
        productId: product.id,
        dseId: customer.assignedDseId || (actor.role === Role.DSE ? actor.id : null),
        deliveryDate: new Date(`${input.deliveryDate}T00:00:00.000Z`),
        quantity: input.quantity,
        status: OneTimeOrderStatus.PENDING,
        isGstBill: Boolean(input.isGstBill),
        unitPrice: Money.toDecimalString(unitPricePaise),
        purchasePrice: product.purchasePrice.toString(),
        totalAmount: Money.toDecimalString(totalAmountPaise),
        notes: input.notes || "1-Day Extra Household Order",
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        product: true,
      },
    });

    return {
      id: created.id,
      customerId: created.customerId,
      customerName: created.customer.name,
      productId: created.productId,
      productName: created.product.name,
      productType: created.product.productType,
      productImageUrl:
        created.product.imageFrontUrl || created.product.imageUrl || null,
      deliveryDate: created.deliveryDate.toISOString().slice(0, 10),
      quantity: created.quantity,
      status: created.status,
      unitPrice: created.unitPrice.toString(),
      totalAmount: created.totalAmount.toString(),
      notes: created.notes,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async deliverOneTimeOrder(
    orderId: string,
    actor: AuthenticatedUser,
    input: z.infer<typeof deliverOneTimeOrderBodySchema>,
  ) {
    if (
      actor.role === Role.DSE &&
      actor.dseConnectionType === DseConnectionType.RETAIL
    ) {
      throw new AppError(
        403,
        "CONNECTION_TYPE_RESTRICTED",
        "Retail-only DSE accounts cannot deliver Home Customer orders.",
      );
    }

    return await prisma.$transaction(async (tx) => {
      const order = await tx.customerOneTimeOrder.findUnique({
        where: { id: orderId },
        include: { product: true, customer: true },
      });

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "One-time order not found.");
      }
      if (order.status !== OneTimeOrderStatus.PENDING) {
        throw new AppError(
          400,
          "ORDER_NOT_PENDING",
          `This one-time order is already ${order.status}.`,
        );
      }

      if (
        actor.role === Role.DSE &&
        order.dseId &&
        order.dseId !== actor.id &&
        order.customer.assignedDseId !== actor.id
      ) {
        throw new AppError(
          403,
          "FORBIDDEN_OWNERSHIP",
          "You can only deliver one-time orders assigned to your beat.",
        );
      }

      if (
        actor.role === Role.DSE &&
        actor.productCategoryScope &&
        actor.productCategoryScope !== ProductCategoryScope.BOTH &&
        String(order.product.productType || ProductType.DAIRY) !==
          String(actor.productCategoryScope)
      ) {
        throw new AppError(
          403,
          "CATEGORY_NOT_PERMITTED",
          `Your DSE account is restricted to ${actor.productCategoryScope} products.`,
        );
      }

      const unitPricePaise = Money.toPaise(order.unitPrice.toString());
      const totalPaise = unitPricePaise * BigInt(order.quantity);
      const isGst = Boolean(input.isGstBill ?? order.isGstBill);
      const gstPct = Number(order.product.gstPercentage.toString());
      const { taxablePaise, gstPaise } = this.computeInclusiveGstSplit(
        totalPaise,
        isGst,
        gstPct,
      );

      // 1. Deduct from Customer Wallet
      const wallet = await tx.customerWallet.findUnique({
        where: { customerId: order.customerId },
      });
      const currentBalPaise = Money.toPaise(
        wallet ? wallet.walletBalance.toString() : "0.00",
      );
      const nextBalPaise = currentBalPaise - totalPaise;

      await tx.customerWallet.upsert({
        where: { customerId: order.customerId },
        update: { walletBalance: Money.toDecimalString(nextBalPaise) },
        create: {
          customerId: order.customerId,
          walletBalance: Money.toDecimalString(nextBalPaise),
        },
      });

      // 2. Record CustomerDailyDelivery so it flows into Monthly Bill, P&L, and Tax CSV
      const delivery = await tx.customerDailyDelivery.create({
        data: {
          customerId: order.customerId,
          dseId: actor.role === Role.DSE ? actor.id : order.dseId,
          deliveryDate: order.deliveryDate,
          productId: order.productId,
          deliveredQty: order.quantity,
          isGstBill: isGst,
          gstPercentage: isGst ? gstPct.toFixed(2) : "0.00",
          taxableAmount: Money.toDecimalString(taxablePaise),
          gstAmount: Money.toDecimalString(gstPaise),
          purchasePrice: order.purchasePrice.toString(),
          deductedAmount: Money.toDecimalString(totalPaise),
          walletBalanceAfter: Money.toDecimalString(nextBalPaise),
        },
      });

      // 3. Record Ledger debit
      await tx.ledgerTransaction.create({
        data: {
          userId: order.customerId,
          recordedById: actor.id,
          entryType: LedgerEntryType.DAILY_DELIVERY_DEBIT,
          amount: Money.toDecimalString(totalPaise),
          referenceId: `EXTRA-${order.id.slice(0, 8).toUpperCase()}`,
          notes:
            input.notes ||
            `1-Day Extra Order: ${order.quantity}x ${order.product.name}`,
        },
      });

      // 4. Deduct DSE vehicle stock (if DSE delivers) or Godown stock (if Admin delivers) so EOD return & mismatch stays accurate
      if (actor.role === Role.DSE) {
        const dseStock = await tx.dseStock.findUnique({
          where: {
            dseId_productId: { dseId: actor.id, productId: order.productId },
          },
        });
        const nextDseQty = Math.max(0, (dseStock?.liveQty || 0) - order.quantity);
        if (dseStock) {
          await tx.dseStock.update({
            where: { id: dseStock.id },
            data: { liveQty: nextDseQty },
          });
        }
        await tx.stockMovement.create({
          data: {
            productId: order.productId,
            dseId: actor.id,
            recordedById: actor.id,
            movementType: StockMovementType.CUSTOMER_DROP_DEDUCTION,
            quantity: order.quantity,
            godownBalanceAfter: order.product.godownStockQty,
            dseBalanceAfter: nextDseQty,
            referenceId: `EXTRA-${order.id.slice(0, 8).toUpperCase()}`,
            notes: `1-Day Extra Order delivered to ${order.customer.name}`,
          },
        });
      } else if (order.product.godownStockQty >= order.quantity) {
        const updatedProd = await tx.product.update({
          where: { id: order.productId },
          data: { godownStockQty: { decrement: order.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            productId: order.productId,
            dseId: order.dseId,
            recordedById: actor.id,
            movementType: StockMovementType.CUSTOMER_DROP_DEDUCTION,
            quantity: order.quantity,
            godownBalanceAfter: updatedProd.godownStockQty,
            referenceId: `EXTRA-${order.id.slice(0, 8).toUpperCase()}`,
            notes: `1-Day Extra Order delivered by Admin to ${order.customer.name}`,
          },
        });
      }

      // 5. Mark One-Time Order as DELIVERED
      const updatedOrder = await tx.customerOneTimeOrder.update({
        where: { id: order.id },
        data: {
          status: OneTimeOrderStatus.DELIVERED,
          deliveredAt: new Date(),
          deliveredById: actor.id,
          notes: input.notes || order.notes,
        },
      });

      return {
        orderId: updatedOrder.id,
        deliveryId: delivery.id,
        status: updatedOrder.status,
        deductedAmount: Money.toDecimalString(totalPaise),
        walletBalanceAfter: Money.toDecimalString(nextBalPaise),
      };
    });
  }

  async cancelOneTimeOrder(orderId: string, actor: AuthenticatedUser) {
    const order = await prisma.customerOneTimeOrder.findUnique({
      where: { id: orderId },
      include: { customer: true },
    });
    if (!order) {
      throw new AppError(404, "ORDER_NOT_FOUND", "One-time order not found.");
    }
    if (order.status !== OneTimeOrderStatus.PENDING) {
      throw new AppError(
        400,
        "CANNOT_CANCEL",
        `Cannot cancel order because its status is already ${order.status}.`,
      );
    }

    if (actor.role === Role.CUSTOMER && order.customerId !== actor.id) {
      throw new AppError(403, "FORBIDDEN", "You can only cancel your own orders.");
    }
    if (
      actor.role === Role.DSE &&
      order.dseId !== actor.id &&
      order.customer.assignedDseId !== actor.id
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You can only cancel one-time orders for your assigned customers.",
      );
    }

    await prisma.customerOneTimeOrder.update({
      where: { id: order.id },
      data: { status: OneTimeOrderStatus.CANCELLED },
    });

    return { orderId: order.id, status: OneTimeOrderStatus.CANCELLED };
  }
}

export const customerSubscriptionsService = new CustomerSubscriptionsService();
