import { z } from "zod";
import { LedgerEntryType, ProductCategoryScope, ProductType, Role, StockMovementType } from "@prisma/client";
import { Money } from "../../config/money";
import { prisma } from "../../config/database";
import { AppError } from "../../middlewares/error.middleware";
import { AuthenticatedUser } from "../../middlewares/auth.middleware";
import {
  amulInwardStockBodySchema,
  allocateToDseBodySchema,
  returnFromDseBodySchema,
  recordDseCashHandoverBodySchema,
} from "./stock.validation";

export class StockService {
  private computeTotalUnits(
    line: { cratesQty?: number; looseQty?: number; totalUnits?: number },
    unitsPerCrate: number,
  ): number {
    if (line.totalUnits !== undefined && line.totalUnits > 0) {
      return line.totalUnits;
    }
    return (
      Number(line.cratesQty || 0) * unitsPerCrate + Number(line.looseQty || 0)
    );
  }

  async getStockOverview(actor: AuthenticatedUser) {
    const [products, dses, dseStocks, recentMovements] = await Promise.all([
      prisma.product.findMany({ orderBy: { name: "asc" } }),
      prisma.user.findMany({
        where: { role: Role.DSE, isActive: true },
        select: { id: true, name: true, phone: true, address: true, productCategoryScope: true, dseConnectionType: true },
      }),
      prisma.dseStock.findMany({
        where: actor.role === Role.DSE ? { dseId: actor.id } : {},
        include: {
          product: true,
          dse: { select: { id: true, name: true, phone: true } },
        },
      }),
      prisma.stockMovement.findMany({
        where: actor.role === Role.DSE ? { dseId: actor.id } : {},
        include: {
          product: {
            select: {
              id: true,
              skuCode: true,
              name: true,
              unitType: true,
              unitsPerCrate: true,
            },
          },
          dse: { select: { id: true, name: true, phone: true } },
          recordedBy: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

    const godownStock = products.map((p) => ({
      productId: p.id,
      skuCode: p.skuCode,
      name: p.name,
      category: p.category,
      productType: p.productType,
      unitType: p.unitType,
      unitsPerCrate: p.unitsPerCrate,
      godownStockQty: p.godownStockQty,
      crates: Math.floor(p.godownStockQty / p.unitsPerCrate),
      loose: p.godownStockQty % p.unitsPerCrate,
    }));

    const dseLiveInventory = dses
      .filter((d) => (actor.role === Role.DSE ? d.id === actor.id : true))
      .map((dse) => {
        const scope = dse.productCategoryScope || ProductCategoryScope.BOTH;
        const items = products
          .filter((prod) => {
            const row = dseStocks.find(
              (s) => s.dseId === dse.id && s.productId === prod.id,
            );
            if (row && row.liveQty > 0) return true;
            if (scope === ProductCategoryScope.BOTH) return true;
            return String(prod.productType || ProductType.DAIRY) === String(scope);
          })
          .map((prod) => {
          const row = dseStocks.find(
            (s) => s.dseId === dse.id && s.productId === prod.id,
          );
          const liveQty = row ? row.liveQty : 0;
          return {
            productId: prod.id,
            skuCode: prod.skuCode,
            productName: prod.name,
            unitType: prod.unitType,
            unitsPerCrate: prod.unitsPerCrate,
            liveQty,
            crates: Math.floor(liveQty / prod.unitsPerCrate),
            loose: liveQty % prod.unitsPerCrate,
          };
        });
        return {
          dseId: dse.id,
          dseName: dse.name,
          dsePhone: dse.phone,
          beat: dse.address,
          items,
        };
      });

    return {
      godownStock,
      dseLiveInventory,
      recentMovements: recentMovements.map((m) => ({
        id: m.id,
        movementType: m.movementType,
        productId: m.productId,
        skuCode: m.product.skuCode,
        productName: m.product.name,
        dseId: m.dseId,
        dseName: m.dse?.name || null,
        quantity: m.quantity,
        godownBalanceAfter: m.godownBalanceAfter,
        dseBalanceAfter: m.dseBalanceAfter,
        referenceId: m.referenceId,
        notes: m.notes,
        recordedByName: m.recordedBy.name,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /**
   * 1. Admin receives stock from AMUL Dairy into Main Godown
   */
  async addAmulInwardStock(
    actor: AuthenticatedUser,
    input: z.infer<typeof amulInwardStockBodySchema>,
  ) {
    return await prisma.$transaction(async (tx) => {
      const results = [];

      for (const item of input.items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
        });
        if (!product) {
          throw new AppError(
            404,
            "PRODUCT_NOT_FOUND",
            `Product ${item.productId} not found.`,
          );
        }

        const addUnits = this.computeTotalUnits(item, product.unitsPerCrate);
        if (addUnits <= 0) continue;

        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: { godownStockQty: { increment: addUnits } },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            recordedById: actor.id,
            movementType: StockMovementType.AMUL_INWARD,
            quantity: addUnits,
            godownBalanceAfter: updatedProduct.godownStockQty,
            referenceId:
              input.referenceId || `INWARD-${Date.now().toString().slice(-6)}`,
            notes:
              input.notes ||
              `Received ${addUnits} units from Amul Dairy into Godown`,
          },
        });

        results.push({
          productId: product.id,
          name: product.name,
          addedQty: addUnits,
          godownStockQty: updatedProduct.godownStockQty,
        });
      }

      if (results.length === 0) {
        throw new AppError(
          400,
          "EMPTY_STOCK_INWARD",
          "Enter quantity > 0 for at least one product.",
        );
      }

      return results;
    });
  }

  /**
   * 2. Admin allocates stock from Godown to DSE Vehicle
   */
  async allocateStockToDse(
    actor: AuthenticatedUser,
    input: z.infer<typeof allocateToDseBodySchema>,
  ) {
    const dse = await prisma.user.findUnique({ where: { id: input.dseId } });
    if (!dse || dse.role !== Role.DSE) {
      throw new AppError(404, "DSE_NOT_FOUND", "Target DSE account not found.");
    }

    return await prisma.$transaction(async (tx) => {
      const allocated = [];

      for (const item of input.items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
        });
        if (!product) {
          throw new AppError(
            404,
            "PRODUCT_NOT_FOUND",
            `Product ${item.productId} not found.`,
          );
        }

        const assignUnits = this.computeTotalUnits(item, product.unitsPerCrate);
        if (assignUnits <= 0) continue;

        if (
          dse.productCategoryScope &&
          dse.productCategoryScope !== ProductCategoryScope.BOTH &&
          String(product.productType || ProductType.DAIRY) !==
            String(dse.productCategoryScope)
        ) {
          throw new AppError(
            403,
            "CATEGORY_NOT_PERMITTED",
            `Cannot allocate ${product.name} (${product.productType}) to ${dse.name}, who is restricted to ${dse.productCategoryScope} products.`,
          );
        }

        if (product.godownStockQty < assignUnits) {
          throw new AppError(
            400,
            "INSUFFICIENT_GODOWN_STOCK",
            `Insufficient Godown stock for ${product.name}: available ${product.godownStockQty}, requested ${assignUnits}.`,
          );
        }

        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: { godownStockQty: { decrement: assignUnits } },
        });

        const updatedDseStock = await tx.dseStock.upsert({
          where: { dseId_productId: { dseId: dse.id, productId: product.id } },
          update: { liveQty: { increment: assignUnits } },
          create: {
            dseId: dse.id,
            productId: product.id,
            liveQty: assignUnits,
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            dseId: dse.id,
            recordedById: actor.id,
            movementType: StockMovementType.DSE_ALLOCATION,
            quantity: assignUnits,
            godownBalanceAfter: updatedProduct.godownStockQty,
            dseBalanceAfter: updatedDseStock.liveQty,
            referenceId: `ALLOC-${Date.now().toString().slice(-6)}`,
            notes:
              input.notes || `Allocated ${assignUnits} units to ${dse.name}`,
          },
        });

        allocated.push({
          productId: product.id,
          name: product.name,
          allocatedQty: assignUnits,
          godownStockQty: updatedProduct.godownStockQty,
          dseLiveQty: updatedDseStock.liveQty,
        });
      }

      if (allocated.length === 0) {
        throw new AppError(
          400,
          "EMPTY_ALLOCATION",
          "Enter quantity > 0 for at least one product.",
        );
      }

      return allocated;
    });
  }

  /**
   * 3. End-of-Day Return from DSE back to Admin's Main Godown Stock (with Mismatch Tracking)
   */
  async returnStockFromDse(
    actor: AuthenticatedUser,
    input: z.infer<typeof returnFromDseBodySchema>,
  ) {
    const dse = await prisma.user.findUnique({ where: { id: input.dseId } });
    if (!dse || dse.role !== Role.DSE) {
      throw new AppError(404, "DSE_NOT_FOUND", "Target DSE account not found.");
    }

    const targetDate =
      input.returnDate || new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDate}T23:59:59.999Z`);
    const batchRef = `RET-${Date.now().toString().slice(-6)}`;

    return await prisma.$transaction(async (tx) => {
      // Fetch today's movements for this DSE so we snapshot issuedQty and soldQty accurately
      const dayMovements = await tx.stockMovement.findMany({
        where: {
          dseId: dse.id,
          createdAt: { gte: dayStart, lte: dayEnd },
        },
      });

      const issuedByProd = new Map<string, number>();
      const soldByProd = new Map<string, number>();
      for (const m of dayMovements) {
        if (m.movementType === StockMovementType.DSE_ALLOCATION) {
          issuedByProd.set(
            m.productId,
            (issuedByProd.get(m.productId) || 0) + m.quantity,
          );
        } else if (
          m.movementType === StockMovementType.RETAILER_SALE_DEDUCTION ||
          m.movementType === StockMovementType.CUSTOMER_DROP_DEDUCTION
        ) {
          soldByProd.set(
            m.productId,
            (soldByProd.get(m.productId) || 0) + Math.abs(m.quantity),
          );
        }
      }

      const returned: Array<{
        productId: string;
        name: string;
        unitsPerCrate: number;
        issuedQty: number;
        soldQty: number;
        expectedReturnQty: number;
        returnedQty: number;
        mismatchQty: number;
        isMismatch: boolean;
        godownStockQty: number;
        dseLiveQty: number;
      }> = [];

      if (input.returnAllRemaining) {
        const activeStocks = await tx.dseStock.findMany({
          where: { dseId: dse.id, liveQty: { gt: 0 } },
          include: { product: true },
        });

        for (const st of activeStocks) {
          const expectedReturnQty = st.liveQty;
          const returnQty = st.liveQty;
          const issuedQty = issuedByProd.get(st.productId) || expectedReturnQty;
          const soldQty = soldByProd.get(st.productId) || 0;

          const updatedProduct = await tx.product.update({
            where: { id: st.productId },
            data: { godownStockQty: { increment: returnQty } },
          });

          const updatedDseStock = await tx.dseStock.update({
            where: { id: st.id },
            data: { liveQty: 0 },
          });

          await tx.stockMovement.create({
            data: {
              productId: st.productId,
              dseId: dse.id,
              recordedById: actor.id,
              movementType: StockMovementType.DSE_RETURN,
              quantity: returnQty,
              godownBalanceAfter: updatedProduct.godownStockQty,
              dseBalanceAfter: updatedDseStock.liveQty,
              referenceId: batchRef,
              notes:
                input.notes ||
                `End-of-day full unsold stock return from ${dse.name}`,
            },
          });

          await tx.dseStockReturnLog.create({
            data: {
              dseId: dse.id,
              productId: st.productId,
              recordedById: actor.id,
              returnDate: dayStart,
              issuedQty,
              soldQty,
              expectedReturnQty,
              actualReturnedQty: returnQty,
              mismatchQty: 0,
              isMismatch: false,
              clearVehicleStock: true,
              referenceId: batchRef,
              notes:
                input.notes ||
                `Full expected unsold stock returned by ${dse.name}`,
            },
          });

          returned.push({
            productId: st.productId,
            name: st.product.name,
            unitsPerCrate: st.product.unitsPerCrate,
            issuedQty,
            soldQty,
            expectedReturnQty,
            returnedQty: returnQty,
            mismatchQty: 0,
            isMismatch: false,
            godownStockQty: updatedProduct.godownStockQty,
            dseLiveQty: 0,
          });
        }
      } else {
        for (const item of input.items || []) {
          const product = await tx.product.findUnique({
            where: { id: item.productId },
          });
          if (!product) continue;

          const returnUnits = this.computeTotalUnits(
            item,
            product.unitsPerCrate,
          );

          const dseStock = await tx.dseStock.findUnique({
            where: {
              dseId_productId: { dseId: dse.id, productId: product.id },
            },
          });

          const expectedReturnQty = dseStock ? dseStock.liveQty : 0;

          // Skip untouched zero rows unless explicitly recording a zero return against expected stock
          if (returnUnits <= 0 && !item.recordZeroReturn) continue;
          if (returnUnits <= 0 && expectedReturnQty <= 0) continue;

          const issuedQty = issuedByProd.get(product.id) || expectedReturnQty;
          const soldQty = soldByProd.get(product.id) || 0;
          const mismatchQty = expectedReturnQty - returnUnits;
          const isMismatch = mismatchQty !== 0;

          const updatedProduct =
            returnUnits > 0
              ? await tx.product.update({
                  where: { id: product.id },
                  data: { godownStockQty: { increment: returnUnits } },
                })
              : product;

          let nextDseLiveQty = 0;
          if (dseStock) {
            if (input.clearRemainingOnMismatch || returnUnits >= dseStock.liveQty) {
              nextDseLiveQty = 0;
            } else {
              nextDseLiveQty = Math.max(0, dseStock.liveQty - returnUnits);
            }
            await tx.dseStock.update({
              where: { id: dseStock.id },
              data: { liveQty: nextDseLiveQty },
            });
          }

          if (returnUnits > 0) {
            await tx.stockMovement.create({
              data: {
                productId: product.id,
                dseId: dse.id,
                recordedById: actor.id,
                movementType: StockMovementType.DSE_RETURN,
                quantity: returnUnits,
                godownBalanceAfter: updatedProduct.godownStockQty,
                dseBalanceAfter: nextDseLiveQty,
                referenceId: batchRef,
                notes: isMismatch
                  ? `${input.notes ? `${input.notes} | ` : ""}MISMATCH: expected ${expectedReturnQty}, returned ${returnUnits} (${mismatchQty > 0 ? `${mismatchQty} short` : `${Math.abs(mismatchQty)} excess`})`
                  : input.notes || `End-of-day return from ${dse.name}`,
              },
            });
          }

          await tx.dseStockReturnLog.create({
            data: {
              dseId: dse.id,
              productId: product.id,
              recordedById: actor.id,
              returnDate: dayStart,
              issuedQty,
              soldQty,
              expectedReturnQty,
              actualReturnedQty: returnUnits,
              mismatchQty,
              isMismatch,
              clearVehicleStock: Boolean(input.clearRemainingOnMismatch),
              referenceId: batchRef,
              notes:
                input.notes ||
                (isMismatch
                  ? `Mismatch recorded: expected ${expectedReturnQty}, returned ${returnUnits} (${mismatchQty > 0 ? `shortage ${mismatchQty}` : `excess ${Math.abs(mismatchQty)}`})`
                  : `Exact EOD return from ${dse.name}`),
            },
          });

          returned.push({
            productId: product.id,
            name: product.name,
            unitsPerCrate: product.unitsPerCrate,
            issuedQty,
            soldQty,
            expectedReturnQty,
            returnedQty: returnUnits,
            mismatchQty,
            isMismatch,
            godownStockQty: updatedProduct.godownStockQty,
            dseLiveQty: nextDseLiveQty,
          });
        }
      }

      if (returned.length === 0) {
        throw new AppError(
          400,
          "NO_STOCK_TO_RETURN",
          "No stock return quantities were provided or remaining on vehicle.",
        );
      }

      const mismatches = returned.filter((r) => r.isMismatch);

      return {
        returned,
        hasMismatch: mismatches.length > 0,
        mismatchCount: mismatches.length,
        mismatches,
      };
    });
  }

  /**
   * 4. End-of-Day DSE Cash & UPI Handover Summary (Collected vs Handed Over to Admin)
   */
  async getEodCashSummary(actor: AuthenticatedUser, dateStr?: string) {
    const targetDate = dateStr || new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDate}T23:59:59.999Z`);

    const dseWhere =
      actor.role === Role.DSE
        ? { id: actor.id, role: Role.DSE }
        : { role: Role.DSE, isActive: true };

    const [dses, dayLedgers, dayHandovers, recentHandovers] = await Promise.all([
      prisma.user.findMany({
        where: dseWhere,
        select: { id: true, name: true, phone: true, address: true },
        orderBy: { name: "asc" },
      }),
      prisma.ledgerTransaction.findMany({
        where: {
          createdAt: { gte: dayStart, lte: dayEnd },
          entryType: {
            in: [
              LedgerEntryType.PAYMENT_CASH_CREDIT,
              LedgerEntryType.PAYMENT_UPI_CREDIT,
            ],
          },
          ...(actor.role === Role.DSE ? { recordedById: actor.id } : {}),
        },
      }),
      prisma.dseCashHandover.findMany({
        where: {
          handoverDate: { gte: dayStart, lte: dayEnd },
          ...(actor.role === Role.DSE ? { dseId: actor.id } : {}),
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.dseCashHandover.findMany({
        where: actor.role === Role.DSE ? { dseId: actor.id } : {},
        include: {
          dse: { select: { id: true, name: true, phone: true } },
          receivedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    const dseSettlements = dses.map((dse) => {
      let collectedCashPaise = 0n;
      let collectedUpiPaise = 0n;

      for (const l of dayLedgers) {
        if (l.recordedById !== dse.id) continue;
        const amt = Money.toPaise(l.amount.toString());
        if (l.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
          collectedCashPaise += amt;
        } else if (l.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
          collectedUpiPaise += amt;
        }
      }

      let handedOverCashPaise = 0n;
      let handedOverUpiPaise = 0n;
      let handoverCount = 0;

      for (const h of dayHandovers) {
        if (h.dseId !== dse.id) continue;
        handedOverCashPaise += Money.toPaise(h.handedOverCash.toString());
        handedOverUpiPaise += Money.toPaise(h.handedOverUpi.toString());
        handoverCount += 1;
      }

      const collectedTotalPaise = collectedCashPaise + collectedUpiPaise;
      const handedOverTotalPaise = handedOverCashPaise + handedOverUpiPaise;
      const pendingCashPaise = collectedCashPaise - handedOverCashPaise;
      const pendingUpiPaise = collectedUpiPaise - handedOverUpiPaise;
      const pendingTotalPaise = collectedTotalPaise - handedOverTotalPaise;

      let status: "NO_COLLECTION" | "PENDING" | "PARTIAL" | "SETTLED" | "EXCESS";
      if (collectedTotalPaise === 0n && handedOverTotalPaise === 0n) {
        status = "NO_COLLECTION";
      } else if (pendingTotalPaise === 0n) {
        status = "SETTLED";
      } else if (pendingTotalPaise < 0n) {
        status = "EXCESS";
      } else if (handedOverTotalPaise > 0n) {
        status = "PARTIAL";
      } else {
        status = "PENDING";
      }

      return {
        dseId: dse.id,
        dseName: dse.name,
        dsePhone: dse.phone,
        beat: dse.address,
        collectedCash: Money.toDecimalString(collectedCashPaise),
        collectedUpi: Money.toDecimalString(collectedUpiPaise),
        collectedTotal: Money.toDecimalString(collectedTotalPaise),
        handedOverCash: Money.toDecimalString(handedOverCashPaise),
        handedOverUpi: Money.toDecimalString(handedOverUpiPaise),
        handedOverTotal: Money.toDecimalString(handedOverTotalPaise),
        pendingCash: Money.toDecimalString(pendingCashPaise),
        pendingUpi: Money.toDecimalString(pendingUpiPaise),
        pendingTotal: Money.toDecimalString(pendingTotalPaise),
        handoverCount,
        status,
      };
    });

    let totalCollectedCashPaise = 0n;
    let totalCollectedUpiPaise = 0n;
    let totalHandedOverCashPaise = 0n;
    let totalHandedOverUpiPaise = 0n;

    for (const row of dseSettlements) {
      totalCollectedCashPaise += Money.toPaise(row.collectedCash);
      totalCollectedUpiPaise += Money.toPaise(row.collectedUpi);
      totalHandedOverCashPaise += Money.toPaise(row.handedOverCash);
      totalHandedOverUpiPaise += Money.toPaise(row.handedOverUpi);
    }

    const totalCollectedPaise = totalCollectedCashPaise + totalCollectedUpiPaise;
    const totalHandedOverPaise =
      totalHandedOverCashPaise + totalHandedOverUpiPaise;

    return {
      date: targetDate,
      totals: {
        collectedCash: Money.toDecimalString(totalCollectedCashPaise),
        collectedUpi: Money.toDecimalString(totalCollectedUpiPaise),
        collectedTotal: Money.toDecimalString(totalCollectedPaise),
        handedOverCash: Money.toDecimalString(totalHandedOverCashPaise),
        handedOverUpi: Money.toDecimalString(totalHandedOverUpiPaise),
        handedOverTotal: Money.toDecimalString(totalHandedOverPaise),
        pendingCash: Money.toDecimalString(
          totalCollectedCashPaise - totalHandedOverCashPaise,
        ),
        pendingUpi: Money.toDecimalString(
          totalCollectedUpiPaise - totalHandedOverUpiPaise,
        ),
        pendingTotal: Money.toDecimalString(
          totalCollectedPaise - totalHandedOverPaise,
        ),
      },
      dseSettlements,
      recentHandovers: recentHandovers.map((h) => {
        const cashP = Money.toPaise(h.handedOverCash.toString());
        const upiP = Money.toPaise(h.handedOverUpi.toString());
        return {
          id: h.id,
          dseId: h.dseId,
          dseName: h.dse.name,
          dsePhone: h.dse.phone,
          handoverDate: h.handoverDate.toISOString().slice(0, 10),
          expectedCash: h.expectedCash.toString(),
          expectedUpi: h.expectedUpi.toString(),
          handedOverCash: h.handedOverCash.toString(),
          handedOverUpi: h.handedOverUpi.toString(),
          handedOverTotal: Money.toDecimalString(cashP + upiP),
          shortageAmount: h.shortageAmount.toString(),
          referenceNo: h.referenceNo,
          notes: h.notes,
          receivedByName: h.receivedBy.name,
          createdAt: h.createdAt.toISOString(),
        };
      }),
    };
  }

  /**
   * 5. Admin records End-of-Day Cash / UPI money received from a DSE
   */
  async recordDseCashHandover(
    actor: AuthenticatedUser,
    input: z.infer<typeof recordDseCashHandoverBodySchema>,
  ) {
    const dse = await prisma.user.findUnique({ where: { id: input.dseId } });
    if (!dse || dse.role !== Role.DSE) {
      throw new AppError(404, "DSE_NOT_FOUND", "Target DSE account not found.");
    }

    const cashPaise = Money.toPaise(input.handedOverCash ?? 0);
    const upiPaise = Money.toPaise(input.handedOverUpi ?? 0);
    if (cashPaise < 0n || upiPaise < 0n || cashPaise + upiPaise <= 0n) {
      throw new AppError(
        400,
        "INVALID_HANDOVER_AMOUNT",
        "Enter a positive Cash or UPI handover amount greater than ₹0.",
      );
    }

    const targetDate =
      input.handoverDate || new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDate}T23:59:59.999Z`);

    const [dayLedgers, priorHandovers] = await Promise.all([
      prisma.ledgerTransaction.findMany({
        where: {
          recordedById: dse.id,
          createdAt: { gte: dayStart, lte: dayEnd },
          entryType: {
            in: [
              LedgerEntryType.PAYMENT_CASH_CREDIT,
              LedgerEntryType.PAYMENT_UPI_CREDIT,
            ],
          },
        },
      }),
      prisma.dseCashHandover.findMany({
        where: {
          dseId: dse.id,
          handoverDate: { gte: dayStart, lte: dayEnd },
        },
      }),
    ]);

    let expectedCashPaise = 0n;
    let expectedUpiPaise = 0n;
    for (const l of dayLedgers) {
      const amt = Money.toPaise(l.amount.toString());
      if (l.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
        expectedCashPaise += amt;
      } else if (l.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
        expectedUpiPaise += amt;
      }
    }

    let alreadyHandedPaise = 0n;
    for (const h of priorHandovers) {
      alreadyHandedPaise +=
        Money.toPaise(h.handedOverCash.toString()) +
        Money.toPaise(h.handedOverUpi.toString());
    }

    const expectedTotalPaise = expectedCashPaise + expectedUpiPaise;
    const newTotalHandedPaise = alreadyHandedPaise + cashPaise + upiPaise;
    const shortagePaise = expectedTotalPaise - newTotalHandedPaise;

    const handover = await prisma.dseCashHandover.create({
      data: {
        dseId: dse.id,
        receivedById: actor.id,
        handoverDate: dayStart,
        expectedCash: Money.toDecimalString(expectedCashPaise),
        expectedUpi: Money.toDecimalString(expectedUpiPaise),
        handedOverCash: Money.toDecimalString(cashPaise),
        handedOverUpi: Money.toDecimalString(upiPaise),
        shortageAmount: Money.toDecimalString(shortagePaise),
        referenceNo:
          input.referenceNo || `EOD-CASH-${Date.now().toString().slice(-6)}`,
        notes:
          input.notes ||
          `EOD cash/UPI handover received from ${dse.name} by ${actor.name}`,
      },
      include: {
        dse: { select: { id: true, name: true, phone: true } },
        receivedBy: { select: { id: true, name: true } },
      },
    });

    return {
      handover: {
        id: handover.id,
        dseId: handover.dseId,
        dseName: handover.dse.name,
        handoverDate: targetDate,
        handedOverCash: handover.handedOverCash.toString(),
        handedOverUpi: handover.handedOverUpi.toString(),
        shortageAmount: handover.shortageAmount.toString(),
        referenceNo: handover.referenceNo,
        notes: handover.notes,
        receivedByName: handover.receivedBy.name,
        createdAt: handover.createdAt.toISOString(),
      },
    };
  }

  /**
   * 6. Full Unified DSE Profile & EOD Settlement Workspace (Stock Reconciliation + Mismatches + Money Handover + Orders)
   */
  async getDseProfile(
    actor: AuthenticatedUser,
    dseId: string,
    dateStr?: string,
  ) {
    if (actor.role === Role.DSE && actor.id !== dseId) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You can only view your own DSE profile.",
      );
    }

    const dse = await prisma.user.findUnique({
      where: { id: dseId },
      select: {
        id: true,
        role: true,
        name: true,
        phone: true,
        address: true,
        isActive: true,
        createdAt: true,
      },
    });
    if (!dse || dse.role !== Role.DSE) {
      throw new AppError(404, "DSE_NOT_FOUND", "DSE account not found.");
    }

    const targetDate = dateStr || new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDate}T23:59:59.999Z`);

    const [
      assignedRetailers,
      assignedCustomers,
      products,
      dseStocks,
      dayMovements,
      dayReturnLogs,
      recentReturnLogs,
      dayLedgers,
      dayHandovers,
      recentHandovers,
      recentOrders,
    ] = await Promise.all([
      prisma.user.count({
        where: { role: Role.RETAILER, assignedDseId: dse.id },
      }),
      prisma.user.count({
        where: { role: Role.CUSTOMER, assignedDseId: dse.id },
      }),
      prisma.product.findMany({ orderBy: { name: "asc" } }),
      prisma.dseStock.findMany({ where: { dseId: dse.id } }),
      prisma.stockMovement.findMany({
        where: {
          dseId: dse.id,
          createdAt: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.dseStockReturnLog.findMany({
        where: {
          dseId: dse.id,
          returnDate: { gte: dayStart, lte: dayEnd },
        },
      }),
      prisma.dseStockReturnLog.findMany({
        where: { dseId: dse.id },
        include: {
          product: {
            select: {
              id: true,
              skuCode: true,
              name: true,
              unitType: true,
              unitsPerCrate: true,
            },
          },
          recordedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.ledgerTransaction.findMany({
        where: {
          recordedById: dse.id,
          createdAt: { gte: dayStart, lte: dayEnd },
        },
      }),
      prisma.dseCashHandover.findMany({
        where: {
          dseId: dse.id,
          handoverDate: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.dseCashHandover.findMany({
        where: { dseId: dse.id },
        include: {
          receivedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      prisma.retailerOrder.findMany({
        where: { dseId: dse.id },
        include: {
          retailer: { select: { id: true, name: true, shopName: true, phone: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
    ]);

    const stockMap = new Map(dseStocks.map((s) => [s.productId, s.liveQty]));
    const allocatedMap = new Map<string, number>();
    const soldMap = new Map<string, number>();
    const returnedMap = new Map<string, number>();
    const mismatchTodayMap = new Map<string, number>();

    for (const m of dayMovements) {
      if (m.movementType === StockMovementType.DSE_ALLOCATION) {
        allocatedMap.set(
          m.productId,
          (allocatedMap.get(m.productId) || 0) + m.quantity,
        );
      } else if (
        m.movementType === StockMovementType.RETAILER_SALE_DEDUCTION ||
        m.movementType === StockMovementType.CUSTOMER_DROP_DEDUCTION
      ) {
        soldMap.set(
          m.productId,
          (soldMap.get(m.productId) || 0) + Math.abs(m.quantity),
        );
      } else if (m.movementType === StockMovementType.DSE_RETURN) {
        returnedMap.set(
          m.productId,
          (returnedMap.get(m.productId) || 0) + m.quantity,
        );
      }
    }

    for (const log of dayReturnLogs) {
      mismatchTodayMap.set(
        log.productId,
        (mismatchTodayMap.get(log.productId) || 0) + log.mismatchQty,
      );
    }

    const stockReconciliation = products
      .map((p) => {
        const expectedReturnQty = stockMap.get(p.id) || 0;
        const allocatedTodayQty = allocatedMap.get(p.id) || 0;
        const soldTodayQty = soldMap.get(p.id) || 0;
        const returnedTodayQty = returnedMap.get(p.id) || 0;
        const mismatchTodayQty = mismatchTodayMap.get(p.id) || 0;
        const upc = Math.max(1, p.unitsPerCrate);

        return {
          productId: p.id,
          skuCode: p.skuCode,
          productName: p.name,
          unitType: p.unitType,
          unitsPerCrate: upc,
          allocatedTodayQty,
          allocatedCrates: Math.floor(allocatedTodayQty / upc),
          allocatedLoose: allocatedTodayQty % upc,
          soldTodayQty,
          soldCrates: Math.floor(soldTodayQty / upc),
          soldLoose: soldTodayQty % upc,
          returnedTodayQty,
          returnedCrates: Math.floor(returnedTodayQty / upc),
          returnedLoose: returnedTodayQty % upc,
          expectedReturnQty,
          expectedCrates: Math.floor(expectedReturnQty / upc),
          expectedLoose: expectedReturnQty % upc,
          mismatchTodayQty,
          mismatchCrates: Math.trunc(mismatchTodayQty / upc),
          mismatchLoose: mismatchTodayQty % upc,
        };
      })
      .filter(
        (r) =>
          r.expectedReturnQty > 0 ||
          r.allocatedTodayQty > 0 ||
          r.soldTodayQty > 0 ||
          r.returnedTodayQty > 0 ||
          r.mismatchTodayQty !== 0,
      );

    let collectedCashPaise = 0n;
    let collectedUpiPaise = 0n;
    let billedTotalPaise = 0n;
    for (const l of dayLedgers) {
      const amt = Money.toPaise(l.amount.toString());
      if (l.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
        collectedCashPaise += amt;
      } else if (l.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
        collectedUpiPaise += amt;
      } else if (l.entryType === LedgerEntryType.INVOICE_DEBIT) {
        billedTotalPaise += amt;
      }
    }

    let handedOverCashPaise = 0n;
    let handedOverUpiPaise = 0n;
    for (const h of dayHandovers) {
      handedOverCashPaise += Money.toPaise(h.handedOverCash.toString());
      handedOverUpiPaise += Money.toPaise(h.handedOverUpi.toString());
    }

    const collectedTotalPaise = collectedCashPaise + collectedUpiPaise;
    const handedOverTotalPaise = handedOverCashPaise + handedOverUpiPaise;
    const pendingCashPaise = collectedCashPaise - handedOverCashPaise;
    const pendingUpiPaise = collectedUpiPaise - handedOverUpiPaise;
    const pendingTotalPaise = collectedTotalPaise - handedOverTotalPaise;

    let moneyStatus: "NO_COLLECTION" | "PENDING" | "PARTIAL" | "SETTLED" | "EXCESS";
    if (collectedTotalPaise === 0n && handedOverTotalPaise === 0n) {
      moneyStatus = "NO_COLLECTION";
    } else if (pendingTotalPaise === 0n) {
      moneyStatus = "SETTLED";
    } else if (pendingTotalPaise < 0n) {
      moneyStatus = "EXCESS";
    } else if (handedOverTotalPaise > 0n) {
      moneyStatus = "PARTIAL";
    } else {
      moneyStatus = "PENDING";
    }

    const totalExpectedReturnUnits = stockReconciliation.reduce(
      (sum, r) => sum + r.expectedReturnQty,
      0,
    );
    const totalMismatchEventsToday = dayReturnLogs.filter(
      (l) => l.isMismatch,
    ).length;
    const totalMismatchUnitsToday = dayReturnLogs.reduce(
      (sum, l) => sum + l.mismatchQty,
      0,
    );
    const totalLifetimeMismatchEvents = recentReturnLogs.filter(
      (l) => l.isMismatch,
    ).length;

    return {
      date: targetDate,
      dse: {
        id: dse.id,
        name: dse.name,
        phone: dse.phone,
        address: dse.address,
        isActive: dse.isActive,
        assignedRetailers,
        assignedCustomers,
        createdAt: dse.createdAt.toISOString(),
      },
      mismatchSummary: {
        totalExpectedReturnUnits,
        totalMismatchEventsToday,
        totalMismatchUnitsToday,
        totalLifetimeMismatchEvents,
      },
      stockReconciliation,
      moneyReconciliation: {
        billedTotal: Money.toDecimalString(billedTotalPaise),
        collectedCash: Money.toDecimalString(collectedCashPaise),
        collectedUpi: Money.toDecimalString(collectedUpiPaise),
        collectedTotal: Money.toDecimalString(collectedTotalPaise),
        handedOverCash: Money.toDecimalString(handedOverCashPaise),
        handedOverUpi: Money.toDecimalString(handedOverUpiPaise),
        handedOverTotal: Money.toDecimalString(handedOverTotalPaise),
        pendingCash: Money.toDecimalString(pendingCashPaise),
        pendingUpi: Money.toDecimalString(pendingUpiPaise),
        pendingTotal: Money.toDecimalString(pendingTotalPaise),
        handoverCount: dayHandovers.length,
        status: moneyStatus,
      },
      returnLogs: recentReturnLogs.map((l) => ({
        id: l.id,
        returnDate: l.returnDate.toISOString().slice(0, 10),
        productId: l.productId,
        skuCode: l.product.skuCode,
        productName: l.product.name,
        unitType: l.product.unitType,
        unitsPerCrate: l.product.unitsPerCrate,
        issuedQty: l.issuedQty,
        soldQty: l.soldQty,
        expectedReturnQty: l.expectedReturnQty,
        actualReturnedQty: l.actualReturnedQty,
        mismatchQty: l.mismatchQty,
        isMismatch: l.isMismatch,
        clearVehicleStock: l.clearVehicleStock,
        referenceId: l.referenceId,
        notes: l.notes,
        recordedByName: l.recordedBy.name,
        createdAt: l.createdAt.toISOString(),
      })),
      recentHandovers: recentHandovers.map((h) => {
        const cashP = Money.toPaise(h.handedOverCash.toString());
        const upiP = Money.toPaise(h.handedOverUpi.toString());
        return {
          id: h.id,
          handoverDate: h.handoverDate.toISOString().slice(0, 10),
          expectedCash: h.expectedCash.toString(),
          expectedUpi: h.expectedUpi.toString(),
          handedOverCash: h.handedOverCash.toString(),
          handedOverUpi: h.handedOverUpi.toString(),
          handedOverTotal: Money.toDecimalString(cashP + upiP),
          shortageAmount: h.shortageAmount.toString(),
          referenceNo: h.referenceNo,
          notes: h.notes,
          receivedByName: h.receivedBy.name,
          createdAt: h.createdAt.toISOString(),
        };
      }),
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        invoiceNumber: o.invoiceNumber,
        deliveryDate: o.deliveryDate.toISOString().slice(0, 10),
        status: o.status,
        retailerName: o.retailer.shopName || o.retailer.name,
        retailerPhone: o.retailer.phone,
        subtotal: o.subtotal.toString(),
        paidCash: o.paidCash.toString(),
        paidUpi: o.paidUpi.toString(),
        closingDue: o.closingDue.toString(),
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }

}

export const stockService = new StockService();
