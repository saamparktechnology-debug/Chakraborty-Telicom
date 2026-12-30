import { z } from "zod";
import {
  Prisma,
  OrderStatus,
  LedgerEntryType,
  Role,
  StockMovementType,
  DseConnectionType,
  ProductCategoryScope,
  ProductType,
  SaleChannel,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { Money } from "../../config/money";
import { env } from "../../config/env";
import { AppError } from "../../middlewares/error.middleware";
import { AuthenticatedUser } from "../../middlewares/auth.middleware";
import {
  createIndentBodySchema,
  instantBillBodySchema,
  spotBillBodySchema,
  unregisteredBillBodySchema,
  updateInvoiceBodySchema,
  collectDueBodySchema,
} from "./retailer-orders.validation";

export class RetailerOrdersService {
  private assertRetailOrderPermissions(
    actor: AuthenticatedUser,
    retailer: { name: string; shopName?: string | null; productCategoryScope?: ProductCategoryScope },
    products: Array<{ name: string; productType?: ProductType }>,
  ) {
    if (
      actor.role === Role.DSE &&
      actor.dseConnectionType === DseConnectionType.HOME
    ) {
      throw new AppError(
        403,
        "CONNECTION_TYPE_RESTRICTED",
        "Home-only DSE accounts cannot create or bill B2B Retailer orders.",
      );
    }

    const dseScope =
      actor.role === Role.DSE
        ? actor.productCategoryScope || ProductCategoryScope.BOTH
        : ProductCategoryScope.BOTH;
    const retailerScope =
      retailer.productCategoryScope || ProductCategoryScope.BOTH;

    for (const p of products) {
      const pType = p.productType || ProductType.DAIRY;
      if (
        dseScope !== ProductCategoryScope.BOTH &&
        String(dseScope) !== String(pType)
      ) {
        throw new AppError(
          403,
          "CATEGORY_NOT_PERMITTED",
          `Your DSE account is restricted to ${dseScope} products and cannot bill ${p.name} (${pType}).`,
        );
      }
      if (
        retailerScope !== ProductCategoryScope.BOTH &&
        String(retailerScope) !== String(pType)
      ) {
        throw new AppError(
          403,
          "CATEGORY_NOT_PERMITTED",
          `Retailer ${retailer.shopName || retailer.name} is restricted to ${retailerScope} products and cannot order ${p.name} (${pType}).`,
        );
      }
    }
  }

  private getEffectiveTeaShopPrice(product: {
    teaShopPrice?: { toString(): string } | null;
    unregisteredPrice?: { toString(): string } | null;
    customerPrice: { toString(): string };
  }): string {
    const tsPaise = product.teaShopPrice
      ? Money.toPaise(product.teaShopPrice.toString())
      : 0n;
    if (tsPaise > 0n) return product.teaShopPrice!.toString();
    const unrPaise = product.unregisteredPrice
      ? Money.toPaise(product.unregisteredPrice.toString())
      : 0n;
    if (unrPaise > 0n) return product.unregisteredPrice!.toString();
    return product.customerPrice.toString();
  }

  private resolveOrderUnitPrice(
    product: {
      retailerPrice: { toString(): string };
      customerPrice: { toString(): string };
      teaShopPrice?: { toString(): string } | null;
      unregisteredPrice?: { toString(): string } | null;
    },
    saleChannel: SaleChannel,
  ): string {
    if (saleChannel === SaleChannel.TEA_SHOP) {
      return this.getEffectiveTeaShopPrice(product);
    }
    if (saleChannel === SaleChannel.ROADSIDE) {
      return product.customerPrice.toString();
    }
    return product.retailerPrice.toString();
  }

  private assertUnregisteredCategoryScope(
    actor: AuthenticatedUser,
    products: Array<{ name: string; productType?: ProductType }>,
  ) {
    const dseScope =
      actor.role === Role.DSE
        ? actor.productCategoryScope || ProductCategoryScope.BOTH
        : ProductCategoryScope.BOTH;

    for (const p of products) {
      const pType = p.productType || ProductType.DAIRY;
      if (
        dseScope !== ProductCategoryScope.BOTH &&
        String(dseScope) !== String(pType)
      ) {
        throw new AppError(
          403,
          "CATEGORY_NOT_PERMITTED",
          `Your DSE account is restricted to ${dseScope} products and cannot bill ${p.name} (${pType}).`,
        );
      }
    }
  }

  private async getOrCreateWalkInRetailerId(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const SYSTEM_WALKIN_PHONE = "0000000000";
    const existing = await tx.user.findUnique({
      where: { phone: SYSTEM_WALKIN_PHONE },
      select: { id: true },
    });
    if (existing) return existing.id;

    const created = await tx.user.create({
      data: {
        role: Role.RETAILER,
        name: "Unregistered Walk-In",
        shopName: "Unregistered / Roadside",
        phone: SYSTEM_WALKIN_PHONE,
        passwordHash: "SYSTEM_WALKIN_DISABLED",
        isActive: false,
        productCategoryScope: ProductCategoryScope.BOTH,
      },
      select: { id: true },
    });
    return created.id;
  }

  /**
   * Option B (Tax-Inclusive Single GST):
   * - If isGstBill = true and gstPct > 0:
   *   lineTotal = enteredAmount
   *   taxableAmount = round(lineTotal * 100 / (100 + gstPct))
   *   gstAmount = lineTotal - taxableAmount
   *   (So taxableAmount + gstAmount === lineTotal)
   * - If isGstBill = false:
   *   taxableAmount = lineTotal, gstAmount = 0
   */
  private computeInclusiveGstSplit(
    lineTotalPaise: bigint,
    isGstBill: boolean,
    gstPct: number,
  ) {
    if (!isGstBill || gstPct <= 0) {
      return {
        taxablePaise: lineTotalPaise,
        gstPaise: 0n,
      };
    }
    const rateBps = BigInt(Math.round(gstPct * 100)); // e.g. 5% -> 500
    const denom = 10000n + rateBps;
    const taxablePaise = (lineTotalPaise * 10000n + denom / 2n) / denom;
    const gstPaise = lineTotalPaise - taxablePaise;
    return { taxablePaise, gstPaise };
  }

  async listOrders(actor: AuthenticatedUser, status?: OrderStatus) {
    const whereClause: Record<string, unknown> = {};
    if (status) {
      whereClause.status = status;
    }
    if (actor.role === Role.DSE) {
      whereClause.dseId = actor.id;
    } else if (actor.role === Role.RETAILER) {
      whereClause.retailerId = actor.id;
    }

    const orders = await prisma.retailerOrder.findMany({
      where: whereClause,
      include: {
        retailer: {
          select: { id: true, name: true, shopName: true, phone: true, isTeaShop: true },
        },
        dse: { select: { id: true, name: true, phone: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                skuCode: true,
                name: true,
                unitType: true,
                gstPercentage: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return orders.map((o) => {
      const channel: SaleChannel =
        o.saleChannel ||
        (o.retailer.isTeaShop
          ? SaleChannel.TEA_SHOP
          : o.isUnregistered
            ? SaleChannel.ROADSIDE
            : SaleChannel.RETAILER);
      const unregFallback =
        channel === SaleChannel.TEA_SHOP ? "Unregistered Tea Shop" : "Roadside Walk-In";
      const unregSuffix = channel === SaleChannel.TEA_SHOP ? "Tea Shop" : "Roadside";
      return {
      id: o.id,
      invoiceNumber: o.invoiceNumber,
      saleChannel: channel,
      isUnregistered: Boolean(o.isUnregistered),
      isTeaShop: channel === SaleChannel.TEA_SHOP || Boolean(o.retailer.isTeaShop),
      buyerName: o.buyerName || null,
      buyerPhone: o.buyerPhone || null,
      retailerId: o.retailerId,
      retailerName: o.isUnregistered
        ? o.buyerName || unregFallback
        : o.retailer.shopName || o.retailer.name,
      retailerShopName: o.isUnregistered
        ? o.buyerName
          ? `${o.buyerName} (${unregSuffix})`
          : unregFallback
        : o.retailer.shopName || o.retailer.name,
      retailerPhone: o.isUnregistered
        ? o.buyerPhone || ""
        : o.retailer.phone,
      dseId: o.dseId,
      dseName: o.dse ? o.dse.name : null,
      deliveryDate: o.deliveryDate.toISOString().slice(0, 10),
      status: o.status,
      isGstBill: o.isGstBill,
      previousDueSnapshot: o.previousDueSnapshot.toString(),
      taxableSubtotal: o.taxableSubtotal.toString(),
      gstAmount: o.gstAmount.toString(),
      subtotal: o.subtotal.toString(),
      totalPayable: o.totalPayable.toString(),
      paidUpi: o.paidUpi.toString(),
      paidCash: o.paidCash.toString(),
      closingDue: o.closingDue.toString(),
      billedAt: o.billedAt ? o.billedAt.toISOString() : null,
      items: o.items.map((item) => ({
        productId: item.productId,
        productName: item.product.name,
        skuCode: item.product.skuCode,
        indentedQty: item.indentedQty,
        deliveredQty: item.deliveredQty,
        unitPrice: item.unitPrice.toString(),
        gstPercentage: Number(
          item.gstPercentage?.toString() ||
            item.product.gstPercentage?.toString() ||
            "0",
        ),
        taxableAmount: item.taxableAmount.toString(),
        gstAmount: item.gstAmount.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
      };
    });
  }

  async createIndent(
    actor: AuthenticatedUser,
    input: z.infer<typeof createIndentBodySchema>,
  ) {
    const retailer = await prisma.user.findUnique({
      where: { id: input.retailerId },
    });
    if (!retailer || retailer.role !== Role.RETAILER) {
      throw new AppError(404, "RETAILER_NOT_FOUND", "Retailer not found.");
    }
    if (
      actor.role === Role.DSE &&
      retailer.assignedDseId &&
      retailer.assignedDseId !== actor.id
    ) {
      throw new AppError(
        403,
        "FORBIDDEN_OWNERSHIP",
        "You can only take orders for your assigned retailers.",
      );
    }

    const productIds = input.items.map((i) => i.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, isAvailable: true },
    });
    if (products.length !== productIds.length) {
      throw new AppError(
        400,
        "UNAVAILABLE_PRODUCT",
        "One or more products are unavailable or invalid.",
      );
    }
    this.assertRetailOrderPermissions(actor, retailer, products);
    const productMap = new Map(products.map((p) => [p.id, p]));

    const invoiceNumber = `${env.INVOICE_NUMBER_PREFIX}${Date.now().toString().slice(-6)}`;

    return await prisma.$transaction(async (tx) => {
      const resolvedChannel = retailer.isTeaShop
        ? SaleChannel.TEA_SHOP
        : SaleChannel.RETAILER;
      const order = await tx.retailerOrder.create({
        data: {
          invoiceNumber,
          retailerId: retailer.id,
          dseId: actor.role === Role.DSE ? actor.id : retailer.assignedDseId,
          deliveryDate: new Date(`${input.deliveryDate}T00:00:00.000Z`),
          status: OrderStatus.INDENTED,
          saleChannel: resolvedChannel,
          items: {
            create: input.items.map((item) => {
              const prod = productMap.get(item.productId)!;
              const unitPriceStr = this.resolveOrderUnitPrice(prod, resolvedChannel);
              return {
                productId: prod.id,
                indentedQty: item.indentedQty,
                deliveredQty: 0,
                purchasePrice: prod.purchasePrice.toString(),
                unitPrice: unitPriceStr,
                gstPercentage: prod.gstPercentage.toString(),
                taxableAmount: "0.00",
                gstAmount: "0.00",
                lineTotal: "0.00",
              };
            }),
          },
        },
        include: {
          items: { include: { product: true } },
          retailer: true,
          dse: true,
        },
      });

      return order;
    });
  }

  async convertIndentToInstantBill(
    orderId: string,
    actor: AuthenticatedUser,
    input: z.infer<typeof instantBillBodySchema>,
  ) {
    const paidUpiPaise = Money.toPaise(input.paidUpi);
    const paidCashPaise = Money.toPaise(input.paidCash);
    if (paidUpiPaise < 0n || paidCashPaise < 0n) {
      throw new AppError(
        400,
        "INVALID_PAYMENT",
        "Paid UPI and Cash amounts cannot be negative.",
      );
    }

    return await prisma.$transaction(async (tx) => {
      const order = await tx.retailerOrder.findUnique({
        where: { id: orderId },
        include: { items: true, retailer: true },
      });

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Order indent not found.");
      }
      if (order.status === OrderStatus.DELIVERED) {
        throw new AppError(
          409,
          "ALREADY_DELIVERED",
          "This indent has already been billed.",
        );
      }
      if (
        actor.role === Role.DSE &&
        order.retailer.assignedDseId &&
        order.retailer.assignedDseId !== actor.id
      ) {
        throw new AppError(
          403,
          "FORBIDDEN_OWNERSHIP",
          "DSE cannot bill another DSE's retailer.",
        );
      }

      // Determine whether stock deducts from DSE Vehicle Stock or Admin's Main Godown Stock:
      // - If the logged-in actor is a DSE, strictly use their own DSE ID (Vehicle Stock).
      // - If the logged-in actor is ADMIN:
      //   - For a Direct Retailer (order.retailer.assignedDseId === null), ALWAYS deduct from Main Godown Stock (responsibleDseId = null).
      //   - Even if an order was assigned to a DSE, if Admin is billing directly from the Hub Portal, deduct from Main Godown Stock unless the DSE vehicle actually holds enough allocated stock.
      const isDirectRetailer = !order.retailer.assignedDseId;
      const candidateDseId =
        actor.role === Role.DSE
          ? actor.id
          : isDirectRetailer
            ? null
            : order.dseId || order.retailer.assignedDseId || null;

      const balanceRecord = await tx.retailerBalance.findUnique({
        where: { retailerId: order.retailerId },
      });
      const previousDuePaise = Money.toPaise(
        balanceRecord ? balanceRecord.currentDue.toString() : "0.00",
      );

      const productIds = input.deliveredItems.map((i) => i.productId);
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      let billSubtotalPaise = 0n;
      let totalTaxablePaise = 0n;
      let totalGstPaise = 0n;

      for (const item of input.deliveredItems) {
        if (item.deliveredQty <= 0) continue;

        const product = productMap.get(item.productId);
        if (!product) {
          throw new AppError(
            404,
            "PRODUCT_NOT_FOUND",
            `Product ${item.productId} not found.`,
          );
        }

        // Check if DSE vehicle stock exists when candidateDseId is present
        let dseStock = candidateDseId
          ? await tx.dseStock.findUnique({
              where: {
                dseId_productId: {
                  dseId: candidateDseId,
                  productId: product.id,
                },
              },
            })
          : null;

        // STOCK DEDUCTION RULE:
        // 1. If actor is DSE: MUST deduct from DSE's Live Vehicle Stock (throw 400 INSUFFICIENT_VEHICLE_STOCK if not enough).
        // 2. If actor is ADMIN billing a Direct Retailer (or when DSE vehicle does not hold the stock): deduct from Admin's Main Godown Stock.
        const useVehicleStock =
          actor.role === Role.DSE ||
          (candidateDseId !== null &&
            dseStock !== null &&
            dseStock.liveQty >= item.deliveredQty);

        if (useVehicleStock && candidateDseId) {
          if (!dseStock || dseStock.liveQty < item.deliveredQty) {
            throw new AppError(
              400,
              "INSUFFICIENT_VEHICLE_STOCK",
              `400 Insufficient Vehicle Stock for ${product.name}: available ${dseStock?.liveQty || 0} units, trying to bill ${item.deliveredQty} units.`,
            );
          }

          const updatedDseStock = await tx.dseStock.update({
            where: { id: dseStock.id },
            data: { liveQty: { decrement: item.deliveredQty } },
          });

          await tx.stockMovement.create({
            data: {
              productId: product.id,
              dseId: candidateDseId,
              recordedById: actor.id,
              movementType: StockMovementType.RETAILER_SALE_DEDUCTION,
              quantity: item.deliveredQty,
              godownBalanceAfter: product.godownStockQty,
              dseBalanceAfter: updatedDseStock.liveQty,
              referenceId: order.invoiceNumber,
              notes: `Retailer delivery billed from DSE Vehicle (${order.invoiceNumber})`,
            },
          });
        } else {
          // Deduct from Admin's Main Godown Stock (auto-initialize godownStockQty if 0 on legacy seeded rows)
          const currentGodownQty = product.godownStockQty ?? 0;
          if (
            currentGodownQty < item.deliveredQty &&
            actor.role !== Role.ADMIN
          ) {
            throw new AppError(
              400,
              "INSUFFICIENT_GODOWN_STOCK",
              `400 Insufficient Main Godown Stock for ${product.name}: available ${currentGodownQty} units, trying to bill ${item.deliveredQty} units.`,
            );
          }

          const nextGodownQty = Math.max(
            0,
            currentGodownQty - item.deliveredQty,
          );
          const updatedProduct = await tx.product.update({
            where: { id: product.id },
            data: { godownStockQty: nextGodownQty },
          });
          product.godownStockQty = updatedProduct.godownStockQty;

          await tx.stockMovement.create({
            data: {
              productId: product.id,
              recordedById: actor.id,
              movementType: StockMovementType.RETAILER_SALE_DEDUCTION,
              quantity: item.deliveredQty,
              godownBalanceAfter: updatedProduct.godownStockQty,
              referenceId: order.invoiceNumber,
              notes: `Direct / Hub Retailer delivery billed from Main Godown (${order.invoiceNumber})`,
            },
          });
        }

        const effectiveChannel: SaleChannel = order.retailer.isTeaShop
          ? SaleChannel.TEA_SHOP
          : order.saleChannel || SaleChannel.RETAILER;
        const effectiveUnitPriceStr = this.resolveOrderUnitPrice(
          product,
          effectiveChannel,
        );
        const lineTotalPaise = Money.multiplyQty(
          effectiveUnitPriceStr,
          item.deliveredQty,
        );
        const gstPct = Number(product.gstPercentage.toString());
        const { taxablePaise, gstPaise } = this.computeInclusiveGstSplit(
          lineTotalPaise,
          Boolean(input.isGstBill),
          gstPct,
        );

        billSubtotalPaise += lineTotalPaise;
        totalTaxablePaise += taxablePaise;
        totalGstPaise += gstPaise;

        await tx.retailerOrderItem.updateMany({
          where: { orderId: order.id, productId: item.productId },
          data: {
            deliveredQty: item.deliveredQty,
            purchasePrice: Money.toDecimalString(
              Money.toPaise(product.purchasePrice.toString()),
            ),
            unitPrice: Money.toDecimalString(
              Money.toPaise(effectiveUnitPriceStr),
            ),
            gstPercentage: input.isGstBill ? gstPct.toFixed(2) : "0.00",
            taxableAmount: Money.toDecimalString(taxablePaise),
            gstAmount: Money.toDecimalString(gstPaise),
            lineTotal: Money.toDecimalString(lineTotalPaise),
          },
        });
      }

      const totalPayablePaise = previousDuePaise + billSubtotalPaise;
      const closingDuePaise =
        totalPayablePaise - (paidUpiPaise + paidCashPaise);

      const updatedOrder = await tx.retailerOrder.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.DELIVERED,
          dseId: candidateDseId,
          isGstBill: Boolean(input.isGstBill),
          previousDueSnapshot: Money.toDecimalString(previousDuePaise),
          taxableSubtotal: Money.toDecimalString(totalTaxablePaise),
          gstAmount: Money.toDecimalString(totalGstPaise),
          subtotal: Money.toDecimalString(billSubtotalPaise),
          totalPayable: Money.toDecimalString(totalPayablePaise),
          paidUpi: Money.toDecimalString(paidUpiPaise),
          paidCash: Money.toDecimalString(paidCashPaise),
          closingDue: Money.toDecimalString(closingDuePaise),
          billedAt: new Date(),
        },
        include: {
          retailer: { select: { id: true, name: true, shopName: true, phone: true } },
          dse: { select: { id: true, name: true, phone: true } },
          items: { include: { product: true } },
        },
      });

      const billModeLabel = input.isGstBill
        ? `GST Invoice (Taxable ₹${Money.toDecimalString(totalTaxablePaise)} + GST ₹${Money.toDecimalString(totalGstPaise)})`
        : "Non-GST Bill of Supply";

      await tx.ledgerTransaction.create({
        data: {
          userId: order.retailerId,
          recordedById: actor.id,
          entryType: LedgerEntryType.INVOICE_DEBIT,
          amount: Money.toDecimalString(billSubtotalPaise),
          referenceId: order.invoiceNumber,
          notes: input.notes || `${billModeLabel} ${order.invoiceNumber}`,
        },
      });

      if (paidUpiPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: order.retailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_UPI_CREDIT,
            amount: Money.toDecimalString(paidUpiPaise),
            referenceId: order.invoiceNumber,
            notes: `UPI split payment received for ${order.invoiceNumber}`,
          },
        });
      }

      if (paidCashPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: order.retailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_CASH_CREDIT,
            amount: Money.toDecimalString(paidCashPaise),
            referenceId: order.invoiceNumber,
            notes: `Cash split payment received for ${order.invoiceNumber}`,
          },
        });
      }

      await tx.retailerBalance.upsert({
        where: { retailerId: order.retailerId },
        update: { currentDue: Money.toDecimalString(closingDuePaise) },
        create: {
          retailerId: order.retailerId,
          currentDue: Money.toDecimalString(closingDuePaise),
        },
      });

      return updatedOrder;
    });
  }

  async createSpotBill(
    actor: AuthenticatedUser,
    input: z.infer<typeof spotBillBodySchema>,
  ) {
    const indent = await this.createIndent(actor, {
      retailerId: input.retailerId,
      deliveryDate: new Date().toISOString().slice(0, 10),
      items: input.deliveredItems.map((i) => ({
        productId: i.productId,
        indentedQty: i.deliveredQty,
      })),
    });

    return await this.convertIndentToInstantBill(indent.id, actor, {
      isGstBill: input.isGstBill,
      deliveredItems: input.deliveredItems,
      paidUpi: input.paidUpi,
      paidCash: input.paidCash,
      notes: input.notes || "Spot bill delivery",
      idempotencyKey: input.idempotencyKey,
    });
  }

  async createUnregisteredBill(
    actor: AuthenticatedUser,
    input: z.infer<typeof unregisteredBillBodySchema>,
  ) {
    const paidUpiPaise = Money.toPaise(input.paidUpi);
    const paidCashPaise = Money.toPaise(input.paidCash);
    if (paidUpiPaise < 0n || paidCashPaise < 0n) {
      throw new AppError(
        400,
        "INVALID_PAYMENT",
        "Paid UPI and Cash amounts cannot be negative.",
      );
    }

    if (input.idempotencyKey) {
      const existing = await prisma.retailerOrder.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: {
          retailer: { select: { id: true, name: true, shopName: true, phone: true } },
          dse: { select: { id: true, name: true, phone: true } },
          items: { include: { product: true } },
        },
      });
      if (existing) {
        return existing;
      }
    }

    const productIds = Array.from(
      new Set(input.deliveredItems.map((i) => i.productId)),
    );
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, isAvailable: true },
    });
    if (products.length !== productIds.length) {
      throw new AppError(
        400,
        "UNAVAILABLE_PRODUCT",
        "One or more products are unavailable or invalid.",
      );
    }

    this.assertUnregisteredCategoryScope(actor, products);
    const productMap = new Map(products.map((p) => [p.id, p]));

    let billSubtotalPaise = 0n;
    let totalTaxablePaise = 0n;
    let totalGstPaise = 0n;

    const computedLines: Array<{
      productId: string;
      deliveredQty: number;
      purchasePrice: string;
      unitPrice: string;
      gstPercentage: string;
      taxableAmount: string;
      gstAmount: string;
      lineTotal: string;
    }> = [];

    const targetSaleChannel: SaleChannel =
      input.saleChannel === "TEA_SHOP"
        ? SaleChannel.TEA_SHOP
        : SaleChannel.ROADSIDE;

    for (const item of input.deliveredItems) {
      const product = productMap.get(item.productId)!;
      const effectivePriceStr = this.resolveOrderUnitPrice(
        product,
        targetSaleChannel,
      );
      const lineTotalPaise = Money.multiplyQty(
        effectivePriceStr,
        item.deliveredQty,
      );
      const gstPct = Number(product.gstPercentage.toString());
      const { taxablePaise, gstPaise } = this.computeInclusiveGstSplit(
        lineTotalPaise,
        Boolean(input.isGstBill),
        gstPct,
      );

      billSubtotalPaise += lineTotalPaise;
      totalTaxablePaise += taxablePaise;
      totalGstPaise += gstPaise;

      computedLines.push({
        productId: product.id,
        deliveredQty: item.deliveredQty,
        purchasePrice: Money.toDecimalString(
          Money.toPaise(product.purchasePrice.toString()),
        ),
        unitPrice: Money.toDecimalString(Money.toPaise(effectivePriceStr)),
        gstPercentage: input.isGstBill ? gstPct.toFixed(2) : "0.00",
        taxableAmount: Money.toDecimalString(taxablePaise),
        gstAmount: Money.toDecimalString(gstPaise),
        lineTotal: Money.toDecimalString(lineTotalPaise),
      });
    }

    if (billSubtotalPaise <= 0n) {
      throw new AppError(
        400,
        "EMPTY_BILL",
        "Bill total must be greater than ₹0.00.",
      );
    }

    // Strict Full-Payment Guard: Unregistered / roadside buyers cannot have credit/khata
    const totalPaidPaise = paidUpiPaise + paidCashPaise;
    if (totalPaidPaise !== billSubtotalPaise) {
      throw new AppError(
        400,
        "UNREGISTERED_FULL_PAYMENT_REQUIRED",
        `Unregistered / roadside sales require exact full payment (Cash + UPI must equal ₹${Money.toDecimalString(billSubtotalPaise)}). No credit/due is allowed.`,
      );
    }

    const invPrefix = targetSaleChannel === SaleChannel.TEA_SHOP ? "TEA" : "RDS";
    const invoiceNumber = `${invPrefix}-${Date.now().toString().slice(-6)}`;
    const buyerNameClean = input.buyerName?.trim() || null;
    const buyerPhoneClean = input.buyerPhone?.trim() || null;
    const channelTag =
      targetSaleChannel === SaleChannel.TEA_SHOP ? "Tea Shop" : "Roadside";
    const defaultLabel =
      targetSaleChannel === SaleChannel.TEA_SHOP
        ? "Unregistered Tea Shop"
        : "Roadside Walk-In";
    const buyerLabel = buyerNameClean
      ? `${buyerNameClean} (${channelTag})`
      : defaultLabel;

    return await prisma.$transaction(async (tx) => {
      const walkInRetailerId = await this.getOrCreateWalkInRetailerId(tx);
      const stockDseId = actor.role === Role.DSE ? actor.id : null;

      for (const item of input.deliveredItems) {
        const product = productMap.get(item.productId)!;
        if (stockDseId) {
          const dseStock = await tx.dseStock.findUnique({
            where: {
              dseId_productId: {
                dseId: stockDseId,
                productId: product.id,
              },
            },
          });
          if (!dseStock || dseStock.liveQty < item.deliveredQty) {
            throw new AppError(
              400,
              "INSUFFICIENT_VEHICLE_STOCK",
              `Insufficient Vehicle Stock for ${product.name}: available ${dseStock?.liveQty || 0} units, trying to bill ${item.deliveredQty} units.`,
            );
          }
          const updatedDseStock = await tx.dseStock.update({
            where: { id: dseStock.id },
            data: { liveQty: { decrement: item.deliveredQty } },
          });
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              dseId: stockDseId,
              recordedById: actor.id,
              movementType: StockMovementType.RETAILER_SALE_DEDUCTION,
              quantity: item.deliveredQty,
              godownBalanceAfter: product.godownStockQty,
              dseBalanceAfter: updatedDseStock.liveQty,
              referenceId: invoiceNumber,
              notes: `Unregistered Walk-In sale (${buyerLabel}) from DSE Vehicle (${invoiceNumber})`,
            },
          });
        } else {
          const currentGodownQty = product.godownStockQty ?? 0;
          const nextGodownQty = Math.max(0, currentGodownQty - item.deliveredQty);
          const updatedProduct = await tx.product.update({
            where: { id: product.id },
            data: { godownStockQty: nextGodownQty },
          });
          product.godownStockQty = updatedProduct.godownStockQty;

          await tx.stockMovement.create({
            data: {
              productId: product.id,
              recordedById: actor.id,
              movementType: StockMovementType.RETAILER_SALE_DEDUCTION,
              quantity: item.deliveredQty,
              godownBalanceAfter: updatedProduct.godownStockQty,
              referenceId: invoiceNumber,
              notes: `Unregistered Walk-In sale (${buyerLabel}) from Main Godown (${invoiceNumber})`,
            },
          });
        }
      }

      const todayUtc = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

      const createdOrder = await tx.retailerOrder.create({
        data: {
          invoiceNumber,
          retailerId: walkInRetailerId,
          dseId: stockDseId,
          deliveryDate: todayUtc,
          status: OrderStatus.DELIVERED,
          isGstBill: Boolean(input.isGstBill),
          saleChannel: targetSaleChannel,
          isUnregistered: true,
          buyerName: buyerNameClean,
          buyerPhone: buyerPhoneClean,
          previousDueSnapshot: "0.00",
          taxableSubtotal: Money.toDecimalString(totalTaxablePaise),
          gstAmount: Money.toDecimalString(totalGstPaise),
          subtotal: Money.toDecimalString(billSubtotalPaise),
          totalPayable: Money.toDecimalString(billSubtotalPaise),
          paidUpi: Money.toDecimalString(paidUpiPaise),
          paidCash: Money.toDecimalString(paidCashPaise),
          closingDue: "0.00",
          idempotencyKey: input.idempotencyKey || null,
          billedAt: new Date(),
          items: {
            create: computedLines.map((line) => ({
              productId: line.productId,
              indentedQty: line.deliveredQty,
              deliveredQty: line.deliveredQty,
              purchasePrice: line.purchasePrice,
              unitPrice: line.unitPrice,
              gstPercentage: line.gstPercentage,
              taxableAmount: line.taxableAmount,
              gstAmount: line.gstAmount,
              lineTotal: line.lineTotal,
            })),
          },
        },
        include: {
          retailer: { select: { id: true, name: true, shopName: true, phone: true } },
          dse: { select: { id: true, name: true, phone: true } },
          items: { include: { product: true } },
        },
      });

      const billModeLabel = input.isGstBill
        ? `Unregistered GST Bill (${buyerLabel})`
        : `Unregistered Walk-In Sale (${buyerLabel})`;

      await tx.ledgerTransaction.create({
        data: {
          userId: walkInRetailerId,
          recordedById: actor.id,
          entryType: LedgerEntryType.INVOICE_DEBIT,
          amount: Money.toDecimalString(billSubtotalPaise),
          referenceId: invoiceNumber,
          notes: input.notes || `${billModeLabel} ${invoiceNumber}`,
        },
      });

      if (paidUpiPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: walkInRetailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_UPI_CREDIT,
            amount: Money.toDecimalString(paidUpiPaise),
            referenceId: invoiceNumber,
            notes: `Unregistered UPI payment (${buyerLabel}) for ${invoiceNumber}`,
          },
        });
      }

      if (paidCashPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: walkInRetailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_CASH_CREDIT,
            amount: Money.toDecimalString(paidCashPaise),
            referenceId: invoiceNumber,
            notes: `Unregistered Cash payment (${buyerLabel}) for ${invoiceNumber}`,
          },
        });
      }

      return {
        ...createdOrder,
        saleChannel: targetSaleChannel,
        isUnregistered: true,
        isTeaShop: targetSaleChannel === SaleChannel.TEA_SHOP,
        buyerName: buyerNameClean,
        buyerPhone: buyerPhoneClean,
        retailerName: buyerNameClean || "Unregistered Walk-In",
        retailerShopName: buyerLabel,
        retailerPhone: buyerPhoneClean || "",
        deliveryDate: createdOrder.deliveryDate.toISOString().slice(0, 10),
        previousDueSnapshot: "0.00",
        taxableSubtotal: createdOrder.taxableSubtotal.toString(),
        gstAmount: createdOrder.gstAmount.toString(),
        subtotal: createdOrder.subtotal.toString(),
        totalPayable: createdOrder.totalPayable.toString(),
        paidUpi: createdOrder.paidUpi.toString(),
        paidCash: createdOrder.paidCash.toString(),
        closingDue: "0.00",
        billedAt: createdOrder.billedAt ? createdOrder.billedAt.toISOString() : null,
        items: createdOrder.items.map((item) => ({
          productId: item.productId,
          productName: item.product.name,
          skuCode: item.product.skuCode,
          indentedQty: item.indentedQty,
          deliveredQty: item.deliveredQty,
          unitPrice: item.unitPrice.toString(),
          gstPercentage: Number(item.gstPercentage?.toString() || "0"),
          taxableAmount: item.taxableAmount.toString(),
          gstAmount: item.gstAmount.toString(),
          lineTotal: item.lineTotal.toString(),
        })),
      };
    });
  }

  async updateInvoice(
    orderId: string,
    actor: AuthenticatedUser,
    input: z.infer<typeof updateInvoiceBodySchema>,
  ) {
    const paidUpiPaise = Money.toPaise(input.paidUpi);
    const paidCashPaise = Money.toPaise(input.paidCash);
    if (paidUpiPaise < 0n || paidCashPaise < 0n) {
      throw new AppError(
        400,
        "INVALID_PAYMENT",
        "Paid UPI and Cash amounts cannot be negative.",
      );
    }

    const hasPositiveItem = input.deliveredItems.some(
      (i) => i.deliveredQty > 0,
    );
    if (!hasPositiveItem) {
      throw new AppError(
        400,
        "EMPTY_INVOICE",
        "Invoice must contain at least one item with quantity greater than 0.",
      );
    }

    return await prisma.$transaction(async (tx) => {
      const order = await tx.retailerOrder.findUnique({
        where: { id: orderId },
        include: {
          items: true,
          retailer: true,
        },
      });

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Invoice not found.");
      }
      if (order.status !== OrderStatus.DELIVERED) {
        throw new AppError(
          400,
          "NOT_DELIVERED",
          "Only billed/delivered invoices can be edited.",
        );
      }
      if (
        actor.role === Role.DSE &&
        order.dseId !== actor.id &&
        order.retailer.assignedDseId !== actor.id
      ) {
        throw new AppError(
          403,
          "FORBIDDEN_OWNERSHIP",
          "You can only edit invoices for your assigned retailers.",
        );
      }

      const existingQtyByProduct = new Map<string, number>();
      for (const item of order.items) {
        existingQtyByProduct.set(item.productId, item.deliveredQty);
      }

      const incomingQtyByProduct = new Map<string, number>();
      for (const item of input.deliveredItems) {
        incomingQtyByProduct.set(item.productId, item.deliveredQty);
      }

      const allProductIds = Array.from(
        new Set([
          ...existingQtyByProduct.keys(),
          ...incomingQtyByProduct.keys(),
        ]),
      );

      const products = await tx.product.findMany({
        where: { id: { in: allProductIds } },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      const stockDseId =
        actor.role === Role.DSE ? actor.id : order.dseId || null;

      let billSubtotalPaise = 0n;
      let totalTaxablePaise = 0n;
      let totalGstPaise = 0n;

      for (const productId of allProductIds) {
        const oldQty = existingQtyByProduct.get(productId) || 0;
        const newQty = incomingQtyByProduct.get(productId) || 0;
        const delta = newQty - oldQty;

        const product = productMap.get(productId);
        if (!product) {
          if (newQty > 0) {
            throw new AppError(
              404,
              "PRODUCT_NOT_FOUND",
              `Product ${productId} not found.`,
            );
          }
          continue;
        }

        // Apply stock delta if quantity changed
        if (delta !== 0) {
          if (stockDseId) {
            let dseStock = await tx.dseStock.findUnique({
              where: {
                dseId_productId: {
                  dseId: stockDseId,
                  productId: product.id,
                },
              },
            });

            if (delta > 0) {
              if (!dseStock || dseStock.liveQty < delta) {
                throw new AppError(
                  400,
                  "INSUFFICIENT_VEHICLE_STOCK",
                  `Insufficient Vehicle Stock for ${product.name}: available ${dseStock?.liveQty || 0} units, need ${delta} additional units.`,
                );
              }
              const updatedStock = await tx.dseStock.update({
                where: { id: dseStock.id },
                data: { liveQty: { decrement: delta } },
              });
              await tx.stockMovement.create({
                data: {
                  productId: product.id,
                  dseId: stockDseId,
                  recordedById: actor.id,
                  movementType: StockMovementType.RETAILER_SALE_DEDUCTION,
                  quantity: delta,
                  godownBalanceAfter: product.godownStockQty,
                  dseBalanceAfter: updatedStock.liveQty,
                  referenceId: order.invoiceNumber,
                  notes: `Invoice edit (+ ${delta} billed) on ${order.invoiceNumber}`,
                },
              });
            } else {
              const returnQty = Math.abs(delta);
              const updatedStock = dseStock
                ? await tx.dseStock.update({
                    where: { id: dseStock.id },
                    data: { liveQty: { increment: returnQty } },
                  })
                : await tx.dseStock.create({
                    data: {
                      dseId: stockDseId,
                      productId: product.id,
                      liveQty: returnQty,
                    },
                  });
              await tx.stockMovement.create({
                data: {
                  productId: product.id,
                  dseId: stockDseId,
                  recordedById: actor.id,
                  movementType: StockMovementType.DSE_RETURN,
                  quantity: returnQty,
                  godownBalanceAfter: product.godownStockQty,
                  dseBalanceAfter: updatedStock.liveQty,
                  referenceId: order.invoiceNumber,
                  notes: `Invoice edit (returned ${returnQty} to vehicle) on ${order.invoiceNumber}`,
                },
              });
            }
          } else {
            const currentGodownQty = product.godownStockQty ?? 0;
            const nextGodownQty = Math.max(0, currentGodownQty - delta);
            const updatedProd = await tx.product.update({
              where: { id: product.id },
              data: { godownStockQty: nextGodownQty },
            });
            product.godownStockQty = updatedProd.godownStockQty;

            await tx.stockMovement.create({
              data: {
                productId: product.id,
                recordedById: actor.id,
                movementType:
                  delta > 0
                    ? StockMovementType.RETAILER_SALE_DEDUCTION
                    : StockMovementType.DSE_RETURN,
                quantity: Math.abs(delta),
                godownBalanceAfter: updatedProd.godownStockQty,
                referenceId: order.invoiceNumber,
                notes: `Invoice edit adjustment (${delta > 0 ? "+" : ""}${delta}) on ${order.invoiceNumber}`,
              },
            });
          }
        }

        const editChannel: SaleChannel =
          order.saleChannel ||
          (order.retailer.isTeaShop
            ? SaleChannel.TEA_SHOP
            : order.isUnregistered
              ? SaleChannel.ROADSIDE
              : SaleChannel.RETAILER);
        const effectiveEditPriceStr = this.resolveOrderUnitPrice(
          product,
          editChannel,
        );
        const lineTotalPaise =
          newQty > 0
            ? Money.multiplyQty(effectiveEditPriceStr, newQty)
            : 0n;
        const gstPct = Number(product.gstPercentage.toString());
        const { taxablePaise, gstPaise } = this.computeInclusiveGstSplit(
          lineTotalPaise,
          Boolean(input.isGstBill),
          gstPct,
        );

        billSubtotalPaise += lineTotalPaise;
        totalTaxablePaise += taxablePaise;
        totalGstPaise += gstPaise;

        const existingLine = order.items.find((i) => i.productId === productId);
        if (existingLine) {
          await tx.retailerOrderItem.update({
            where: { id: existingLine.id },
            data: {
              deliveredQty: newQty,
              unitPrice: Money.toDecimalString(
                Money.toPaise(effectiveEditPriceStr),
              ),
              gstPercentage: input.isGstBill ? gstPct.toFixed(2) : "0.00",
              taxableAmount: Money.toDecimalString(taxablePaise),
              gstAmount: Money.toDecimalString(gstPaise),
              lineTotal: Money.toDecimalString(lineTotalPaise),
            },
          });
        } else if (newQty > 0) {
          await tx.retailerOrderItem.create({
            data: {
              orderId: order.id,
              productId: product.id,
              indentedQty: newQty,
              deliveredQty: newQty,
              unitPrice: Money.toDecimalString(
                Money.toPaise(effectiveEditPriceStr),
              ),
              gstPercentage: input.isGstBill ? gstPct.toFixed(2) : "0.00",
              taxableAmount: Money.toDecimalString(taxablePaise),
              gstAmount: Money.toDecimalString(gstPaise),
              lineTotal: Money.toDecimalString(lineTotalPaise),
            },
          });
        }
      }

      const oldSubtotalPaise = Money.toPaise(order.subtotal.toString());
      const oldPaidUpiPaise = Money.toPaise(order.paidUpi.toString());
      const oldPaidCashPaise = Money.toPaise(order.paidCash.toString());
      const oldNetImpactPaise =
        oldSubtotalPaise - (oldPaidUpiPaise + oldPaidCashPaise);

      const newNetImpactPaise =
        billSubtotalPaise - (paidUpiPaise + paidCashPaise);
      const balanceDeltaPaise = newNetImpactPaise - oldNetImpactPaise;

      const prevDueSnapshotPaise = Money.toPaise(
        order.previousDueSnapshot.toString(),
      );
      if (order.isUnregistered && paidUpiPaise + paidCashPaise !== billSubtotalPaise) {
        throw new AppError(
          400,
          "UNREGISTERED_FULL_PAYMENT_REQUIRED",
          `Unregistered invoice must remain paid in full (Cash + UPI must equal ₹${Money.toDecimalString(billSubtotalPaise)}).`,
        );
      }

      const newTotalPayablePaise = prevDueSnapshotPaise + billSubtotalPaise;
      const newClosingDuePaise = order.isUnregistered
        ? 0n
        : newTotalPayablePaise - (paidUpiPaise + paidCashPaise);

      const updatedOrder = await tx.retailerOrder.update({
        where: { id: order.id },
        data: {
          isGstBill: Boolean(input.isGstBill),
          taxableSubtotal: Money.toDecimalString(totalTaxablePaise),
          gstAmount: Money.toDecimalString(totalGstPaise),
          subtotal: Money.toDecimalString(billSubtotalPaise),
          totalPayable: Money.toDecimalString(newTotalPayablePaise),
          paidUpi: Money.toDecimalString(paidUpiPaise),
          paidCash: Money.toDecimalString(paidCashPaise),
          closingDue: Money.toDecimalString(newClosingDuePaise),
        },
        include: {
          retailer: {
            select: { id: true, name: true, shopName: true, phone: true },
          },
          dse: { select: { id: true, name: true, phone: true } },
          items: { include: { product: true } },
        },
      });

      if (!order.isUnregistered && balanceDeltaPaise !== 0n) {
        const currentBal = await tx.retailerBalance.findUnique({
          where: { retailerId: order.retailerId },
        });
        const currentDuePaise = Money.toPaise(
          currentBal ? currentBal.currentDue.toString() : "0.00",
        );
        const adjustedDuePaise = currentDuePaise + balanceDeltaPaise;

        await tx.retailerBalance.upsert({
          where: { retailerId: order.retailerId },
          update: { currentDue: Money.toDecimalString(adjustedDuePaise) },
          create: {
            retailerId: order.retailerId,
            currentDue: Money.toDecimalString(adjustedDuePaise),
          },
        });

        await tx.ledgerTransaction.create({
          data: {
            userId: order.retailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.MANUAL_ADJUSTMENT,
            amount: Money.toDecimalString(
              balanceDeltaPaise < 0n ? -balanceDeltaPaise : balanceDeltaPaise,
            ),
            referenceId: order.invoiceNumber,
            notes:
              input.notes ||
              `Invoice ${order.invoiceNumber} edited (Net due ${balanceDeltaPaise > 0n ? "+" : "-"}₹${Money.toDecimalString(balanceDeltaPaise < 0n ? -balanceDeltaPaise : balanceDeltaPaise)})`,
          },
        });
      }

      return updatedOrder;
    });
  }

  async collectStandaloneDue(
    actor: AuthenticatedUser,
    input: z.infer<typeof collectDueBodySchema>,
  ) {
    const paidUpiPaise = Money.toPaise(input.paidUpi);
    const paidCashPaise = Money.toPaise(input.paidCash);
    if (paidUpiPaise <= 0n && paidCashPaise <= 0n) {
      throw new AppError(
        400,
        "INVALID_PAYMENT",
        "Enter a positive UPI or Cash amount.",
      );
    }

    return await prisma.$transaction(async (tx) => {
      const balanceRecord = await tx.retailerBalance.findUnique({
        where: { retailerId: input.retailerId },
      });
      const currentDuePaise = Money.toPaise(
        balanceRecord ? balanceRecord.currentDue.toString() : "0.00",
      );
      const closingDuePaise = currentDuePaise - (paidUpiPaise + paidCashPaise);
      const refId = `DUE-${Date.now().toString().slice(-6)}`;

      if (paidUpiPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: input.retailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_UPI_CREDIT,
            amount: Money.toDecimalString(paidUpiPaise),
            referenceId: refId,
            notes: input.notes || `Standalone UPI due collection (${refId})`,
          },
        });
      }

      if (paidCashPaise > 0n) {
        await tx.ledgerTransaction.create({
          data: {
            userId: input.retailerId,
            recordedById: actor.id,
            entryType: LedgerEntryType.PAYMENT_CASH_CREDIT,
            amount: Money.toDecimalString(paidCashPaise),
            referenceId: refId,
            notes: input.notes || `Standalone Cash due collection (${refId})`,
          },
        });
      }

      const updatedBalance = await tx.retailerBalance.upsert({
        where: { retailerId: input.retailerId },
        update: { currentDue: Money.toDecimalString(closingDuePaise) },
        create: {
          retailerId: input.retailerId,
          currentDue: Money.toDecimalString(closingDuePaise),
        },
      });

      return {
        retailerId: input.retailerId,
        previousDue: Money.toDecimalString(currentDuePaise),
        paidUpi: Money.toDecimalString(paidUpiPaise),
        paidCash: Money.toDecimalString(paidCashPaise),
        currentDue: updatedBalance.currentDue.toString(),
      };
    });
  }

  async getRetailerOrderHistoryAndPassbook(retailerId: string) {
    const [retailer, balance, orders, ledger] = await Promise.all([
      prisma.user.findUnique({
        where: { id: retailerId },
        select: {
          id: true,
          name: true,
          shopName: true,
          phone: true,
          address: true,
          assignedDseId: true,
        },
      }),
      prisma.retailerBalance.findUnique({ where: { retailerId } }),
      prisma.retailerOrder.findMany({
        where: { retailerId },
        include: { items: { include: { product: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.ledgerTransaction.findMany({
        where: { userId: retailerId },
        include: {
          recordedBy: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    if (!retailer) {
      throw new AppError(404, "RETAILER_NOT_FOUND", "Retailer not found.");
    }

    return {
      retailer,
      currentDue: balance ? balance.currentDue.toString() : "0.00",
      orders: orders.map((o) => ({
        ...o,
        isGstBill: o.isGstBill,
        previousDueSnapshot: o.previousDueSnapshot.toString(),
        taxableSubtotal: o.taxableSubtotal.toString(),
        gstAmount: o.gstAmount.toString(),
        subtotal: o.subtotal.toString(),
        totalPayable: o.totalPayable.toString(),
        paidUpi: o.paidUpi.toString(),
        paidCash: o.paidCash.toString(),
        closingDue: o.closingDue.toString(),
      })),
      ledger: ledger.map((l) => ({
        id: l.id,
        entryType: l.entryType,
        amount: l.amount.toString(),
        referenceId: l.referenceId,
        notes: l.notes,
        createdAt: l.createdAt.toISOString(),
        recordedByName: l.recordedBy.name,
      })),
    };
  }
}

export const retailerOrdersService = new RetailerOrdersService();
