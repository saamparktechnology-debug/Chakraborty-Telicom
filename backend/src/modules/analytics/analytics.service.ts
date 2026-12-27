import {
  Role,
  OrderStatus,
  SubscriptionStatus,
  LedgerEntryType,
  OneTimeOrderStatus,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { Money } from "../../config/money";
import { usersService } from "../users/users.service";
import { env } from "../../config/env";

export class AnalyticsService {
  async getExecutiveOverview(targetDateStr?: string) {
    const targetDate = targetDateStr || new Date().toISOString().slice(0, 10);
    const targetDateObj = new Date(`${targetDate}T00:00:00.000Z`);

    const [
      products,
      users,
      retailerBalances,
      customerWallets,
      orders,
      subscriptions,
      skipDays,
      ledgerEntries,
      oneTimeOrdersForOverview,
    ] = await Promise.all([
      prisma.product.findMany({ orderBy: { name: "asc" } }),
      prisma.user.findMany({ where: { isActive: true } }),
      prisma.retailerBalance.findMany(),
      prisma.customerWallet.findMany(),
      prisma.retailerOrder.findMany({
        include: {
          items: { include: { product: true } },
          retailer: {
            select: { id: true, name: true, shopName: true, phone: true },
          },
          dse: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.customerSubscription.findMany({
        where: { status: SubscriptionStatus.ACTIVE },
        include: { product: true },
      }),
      prisma.customerSkipDay.findMany({
        where: { skipDate: targetDateObj },
      }),
      prisma.ledgerTransaction.findMany({
        include: {
          user: {
            select: { id: true, name: true, shopName: true, role: true },
          },
          recordedBy: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.customerOneTimeOrder.findMany({
        where: {
          deliveryDate: targetDateObj,
          status: OneTimeOrderStatus.PENDING,
        },
      }),
    ]);

    let todayRevenuePaise = 0n;
    let todayCashPaise = 0n;
    let todayUpiPaise = 0n;

    for (const ord of orders) {
      if (ord.status === OrderStatus.DELIVERED) {
        todayRevenuePaise += Money.toPaise(ord.subtotal.toString());
      }
    }

    for (const led of ledgerEntries) {
      if (led.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
        todayCashPaise += Money.toPaise(led.amount.toString());
      } else if (led.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
        todayUpiPaise += Money.toPaise(led.amount.toString());
      }
    }

    let marketReceivablesPaise = 0n;
    const balanceMap = new Map<string, string>();
    for (const rb of retailerBalances) {
      const val = rb.currentDue.toString();
      balanceMap.set(rb.retailerId, val);
      marketReceivablesPaise += Money.toPaise(val);
    }

    let walletLiabilityPaise = 0n;
    let lowWalletCount = 0;
    const lowThresholdPaise = Money.toPaise("150.00");
    for (const cw of customerWallets) {
      const p = Money.toPaise(cw.walletBalance.toString());
      walletLiabilityPaise += p;
      if (p < lowThresholdPaise) {
        lowWalletCount++;
      }
    }

    let activeDailyUnits = 0;
    for (const sub of subscriptions) {
      activeDailyUnits += sub.dailyQty;
    }

    // DSE Reconciliation
    const dses = users.filter((u) => u.role === Role.DSE);
    const dsePerformance = dses.map((dse) => {
      let cashPaise = 0n;
      let upiPaise = 0n;
      let billedPaise = 0n;

      for (const led of ledgerEntries) {
        if (led.recordedById === dse.id) {
          if (led.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
            cashPaise += Money.toPaise(led.amount.toString());
          } else if (led.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
            upiPaise += Money.toPaise(led.amount.toString());
          } else if (led.entryType === LedgerEntryType.INVOICE_DEBIT) {
            billedPaise += Money.toPaise(led.amount.toString());
          }
        }
      }

      const assignedRetailers = users.filter(
        (u) => u.role === Role.RETAILER && u.assignedDseId === dse.id,
      ).length;
      const assignedCustomers = users.filter(
        (u) => u.role === Role.CUSTOMER && u.assignedDseId === dse.id,
      ).length;
      const pendingIndents = orders.filter(
        (o) => o.dseId === dse.id && o.status === OrderStatus.INDENTED,
      ).length;

      return {
        dseId: dse.id,
        dseName: dse.name,
        dsePhone: dse.phone,
        beat: dse.address || "Assigned Beat",
        cashCollected: Money.toDecimalString(cashPaise),
        upiCollected: Money.toDecimalString(upiPaise),
        totalBilled: Money.toDecimalString(billedPaise),
        assignedRetailers,
        assignedCustomers,
        pendingIndents,
      };
    });

    // Overdue Retailers Table
    const retailers = users.filter((u) => u.role === Role.RETAILER);
    const overdueRetailers = retailers
      .map((r) => {
        const dse = r.assignedDseId
          ? users.find((u) => u.id === r.assignedDseId)
          : null;
        const currentDue = balanceMap.get(r.id) || "0.00";
        return {
          retailerId: r.id,
          shopName: r.shopName || r.name,
          ownerName: r.name,
          phone: r.phone,
          assignedDseName: dse ? dse.name : null,
          currentDue,
        };
      })
      .sort((a, b) => Number(b.currentDue) - Number(a.currentDue));

    // Next-Day Morning Vehicle Loading Sheet WITH 4-Side Product Pictures & Stock
    const skippedCustomerIds = new Set(skipDays.map((s) => s.customerId));
    const loadingSheet = products.map((prod) => {
      let indentedQty = 0;
      for (const ord of orders) {
        if (
          ord.status === OrderStatus.INDENTED ||
          ord.status === OrderStatus.OUT_FOR_DELIVERY
        ) {
          for (const item of ord.items) {
            if (item.productId === prod.id) {
              indentedQty += item.indentedQty;
            }
          }
        }
      }

      let activeSubQty = 0;
      let skippedQty = 0;
      for (const sub of subscriptions) {
        if (sub.productId === prod.id) {
          activeSubQty += sub.dailyQty;
          if (skippedCustomerIds.has(sub.customerId)) {
            skippedQty += sub.dailyQty;
          }
        }
      }

      let oneTimeOrderQty = 0;
      for (const oto of oneTimeOrdersForOverview) {
        if (oto.productId === prod.id) {
          oneTimeOrderQty += oto.quantity;
        }
      }

      const totalUnitsNeeded = Math.max(
        0,
        indentedQty + activeSubQty - skippedQty + oneTimeOrderQty,
      );
      const crates = Math.floor(
        totalUnitsNeeded / Math.max(1, prod.unitsPerCrate),
      );
      const loose = totalUnitsNeeded % Math.max(1, prod.unitsPerCrate);

      const primaryImage =
        prod.imageFrontUrl ||
        prod.imageUrl ||
        prod.imageBackUrl ||
        prod.imageLeftUrl ||
        prod.imageRightUrl ||
        null;

      return {
        productId: prod.id,
        skuCode: prod.skuCode,
        productName: prod.name,
        category: prod.category,
        unitType: prod.unitType,
        unitsPerCrate: prod.unitsPerCrate,
        retailerPrice: prod.retailerPrice.toString(),
        customerPrice: prod.customerPrice.toString(),
        gstPercentage: prod.gstPercentage
          ? Number(prod.gstPercentage.toString())
          : 0,
        godownStockQty: prod.godownStockQty ?? 0,
        imageUrl: primaryImage,
        imageFrontUrl: prod.imageFrontUrl || null,
        imageBackUrl: prod.imageBackUrl || null,
        imageLeftUrl: prod.imageLeftUrl || null,
        imageRightUrl: prod.imageRightUrl || null,
        indentedQty,
        activeSubQty,
        skippedQty,
        oneTimeOrderQty,
        totalUnitsNeeded,
        crates,
        loose,
      };
    });

    return {
      kpis: {
        todayRevenue: Money.toDecimalString(todayRevenuePaise),
        cashCollected: Money.toDecimalString(todayCashPaise),
        upiCollected: Money.toDecimalString(todayUpiPaise),
        marketReceivables: Money.toDecimalString(marketReceivablesPaise),
        walletLiability: Money.toDecimalString(walletLiabilityPaise),
        activeSubscriptions: subscriptions.length,
        activeDailyLitres: (activeDailyUnits * 0.5).toFixed(1),
        lowWalletAlerts: lowWalletCount,
      },
      dsePerformance,
      overdueRetailers,
      loadingSheetDate: targetDate,
      loadingSheet,
      recentLedger: ledgerEntries.slice(0, 20).map((l) => ({
        id: l.id,
        entryType: l.entryType,
        partyName: l.user.shopName || l.user.name,
        recordedByName: l.recordedBy.name,
        amount: l.amount.toString(),
        referenceId: l.referenceId,
        notes: l.notes,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }
  async getOverview(loadingDateStr?: string) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const tomorrow = new Date(todayStart);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const targetLoadingDate = loadingDateStr
      ? new Date(loadingDateStr)
      : tomorrow;

    const [
      todayDeliveredOrders,
      todayLedger,
      retailerBalances,
      customerWallets,
      activeSubscriptions,
      dseCollections,
      products,
      indentedOrdersForLoading,
      skipDaysForLoading,
      oneTimeOrdersForLoading,
    ] = await Promise.all([
      prisma.retailerOrder.findMany({
        where: { status: OrderStatus.DELIVERED, billedAt: { gte: todayStart } },
      }),
      prisma.ledgerTransaction.findMany({
        where: { createdAt: { gte: todayStart } },
      }),
      prisma.retailerBalance.findMany({
        include: {
          retailer: {
            select: {
              id: true,
              name: true,
              shopName: true,
              phone: true,
              assignedDseId: true,
            },
          },
        },
        orderBy: { currentDue: "desc" },
      }),
      prisma.customerWallet.findMany(),
      prisma.customerSubscription.findMany({
        where: { status: SubscriptionStatus.ACTIVE },
        include: { product: true },
      }),
      usersService.listDses(),
      prisma.product.findMany({ orderBy: { name: "asc" } }),
      prisma.retailerOrder.findMany({
        where: {
          deliveryDate: targetLoadingDate,
          status: { in: [OrderStatus.INDENTED, OrderStatus.OUT_FOR_DELIVERY] },
        },
        include: { items: true },
      }),
      prisma.customerSkipDay.findMany({
        where: { skipDate: targetLoadingDate },
      }),
      prisma.customerOneTimeOrder.findMany({
        where: {
          deliveryDate: targetLoadingDate,
          status: OneTimeOrderStatus.PENDING,
        },
      }),
    ]);

    let todayRevenuePaise = 0n;
    for (const o of todayDeliveredOrders) {
      todayRevenuePaise += Money.toPaise(o.subtotal.toString());
    }

    let todayCashPaise = 0n;
    let todayUpiPaise = 0n;
    for (const l of todayLedger) {
      if (l.entryType === LedgerEntryType.PAYMENT_CASH_CREDIT) {
        todayCashPaise += Money.toPaise(l.amount.toString());
      } else if (l.entryType === LedgerEntryType.PAYMENT_UPI_CREDIT) {
        todayUpiPaise += Money.toPaise(l.amount.toString());
      }
    }

    let marketReceivablesPaise = 0n;
    for (const b of retailerBalances) {
      marketReceivablesPaise += Money.toPaise(b.currentDue.toString());
    }

    let walletLiabilityPaise = 0n;
    let lowWalletAlertsCount = 0;
    const thresholdPaise = Money.toPaise(env.LOW_WALLET_THRESHOLD_INR);
    for (const w of customerWallets) {
      const bal = Money.toPaise(w.walletBalance.toString());
      walletLiabilityPaise += bal;
      if (bal < thresholdPaise) lowWalletAlertsCount++;
    }

    const skippedCustomerIds = new Set(
      skipDaysForLoading.map((s) => s.customerId),
    );

    // Compute Next-Day Morning Loading Sheet per SKU
    const nextDayLoadingSheet = products.map((product) => {
      let indentedQty = 0;
      for (const ord of indentedOrdersForLoading) {
        for (const item of ord.items) {
          if (item.productId === product.id) {
            indentedQty += item.indentedQty;
          }
        }
      }

      let activeSubQty = 0;
      let skippedQty = 0;
      for (const sub of activeSubscriptions) {
        if (sub.productId === product.id) {
          activeSubQty += sub.dailyQty;
          if (skippedCustomerIds.has(sub.customerId)) {
            skippedQty += sub.dailyQty;
          }
        }
      }

      let oneTimeOrderQty = 0;
      for (const oto of oneTimeOrdersForLoading) {
        if (oto.productId === product.id) {
          oneTimeOrderQty += oto.quantity;
        }
      }

      const totalUnitsNeeded = Math.max(
        0,
        indentedQty + activeSubQty - skippedQty + oneTimeOrderQty,
      );
      const crates = Math.floor(totalUnitsNeeded / product.unitsPerCrate);
      const looseUnits = totalUnitsNeeded % product.unitsPerCrate;

      return {
        productId: product.id,
        skuCode: product.skuCode,
        name: product.name,
        unitType: product.unitType,
        unitsPerCrate: product.unitsPerCrate,
        indentedQty,
        activeSubQty,
        skippedQty,
        oneTimeOrderQty,
        totalUnitsNeeded,
        crates,
        looseUnits,
      };
    });

    return {
      kpis: {
        todayRevenue: Money.toDecimalString(todayRevenuePaise),
        cashCollected: Money.toDecimalString(todayCashPaise),
        upiCollected: Money.toDecimalString(todayUpiPaise),
        marketReceivables: Money.toDecimalString(marketReceivablesPaise),
        customerWalletLiability: Money.toDecimalString(walletLiabilityPaise),
        activeCustomerSubscriptions: activeSubscriptions.length,
        lowWalletCustomerAlerts: lowWalletAlertsCount,
      },
      dseCollections,
      nextDayLoadingSheet,
      overdueRetailers: retailerBalances.slice(0, 10).map((b) => ({
        retailerId: b.retailerId,
        name: b.retailer.name,
        shopName: b.retailer.shopName,
        phone: b.retailer.phone,
        assignedDseId: b.retailer.assignedDseId,
        currentDue: b.currentDue.toString(),
      })),
    };
  }
  async getTaxReport(filters: {
    from?: string;
    to?: string;
    billType?: "ALL" | "GST" | "NON_GST";
    channel?: "ALL" | "B2B" | "B2C";
  }) {
    const billType = filters.billType || "ALL";
    const channel = filters.channel || "ALL";

    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (filters.from) {
      dateFilter.gte = new Date(`${filters.from}T00:00:00.000Z`);
    }
    if (filters.to) {
      dateFilter.lte = new Date(`${filters.to}T23:59:59.999Z`);
    }

    const hasDateFilter = Boolean(dateFilter.gte || dateFilter.lte);

    const splitGst = (gstStr: string, isGst: boolean) => {
      if (!isGst) {
        return { cgst: "0.00", sgst: "0.00", totalGst: "0.00" };
      }
      const totalPaise = Money.toPaise(gstStr || "0.00");
      const cgstPaise = totalPaise / 2n;
      const sgstPaise = totalPaise - cgstPaise;
      return {
        cgst: Money.toDecimalString(cgstPaise),
        sgst: Money.toDecimalString(sgstPaise),
        totalGst: Money.toDecimalString(totalPaise),
      };
    };

    interface TaxRow {
      invoiceNumber: string;
      invoiceDate: string;
      channel: "B2B" | "B2C";
      billType: "GST" | "NON_GST";
      partyName: string;
      shopName: string;
      phone: string;
      address: string;
      handledBy: string;
      status: string;
      skuSummary: string;
      totalQty: number;
      taxableValue: string;
      gstRatePercent: string;
      cgstRatePercent: string;
      cgstAmount: string;
      sgstRatePercent: string;
      sgstAmount: string;
      totalGstAmount: string;
      invoiceTotal: string;
      paidUpi: string;
      paidCash: string;
      closingDue: string;
    }

    const rows: TaxRow[] = [];

    if (channel === "ALL" || channel === "B2B") {
      const orderWhere: Record<string, unknown> = {
        status: OrderStatus.DELIVERED,
      };
      if (hasDateFilter) {
        orderWhere.deliveryDate = dateFilter;
      }
      if (billType === "GST") {
        orderWhere.isGstBill = true;
      } else if (billType === "NON_GST") {
        orderWhere.isGstBill = false;
      }

      const orders = await prisma.retailerOrder.findMany({
        where: orderWhere,
        include: {
          retailer: {
            select: { name: true, shopName: true, phone: true, address: true },
          },
          dse: { select: { name: true } },
          items: { include: { product: { select: { skuCode: true, name: true } } } },
        },
        orderBy: { deliveryDate: "asc" },
      });

      for (const ord of orders) {
        let totalQty = 0;
        const rateSet = new Set<string>();
        const skuParts: string[] = [];

        for (const item of ord.items) {
          const qty = item.deliveredQty > 0 ? item.deliveredQty : item.indentedQty;
          if (qty <= 0) continue;
          totalQty += qty;
          const rateNum = Number(item.gstPercentage?.toString() || "0");
          if (ord.isGstBill && rateNum > 0) {
            rateSet.add(rateNum.toFixed(2));
          }
          skuParts.push(`${item.product.skuCode} (${qty})`);
        }

        const gstSplit = splitGst(ord.gstAmount.toString(), ord.isGstBill);
        const taxableVal = ord.isGstBill
          ? ord.taxableSubtotal.toString()
          : ord.subtotal.toString();

        const gstRateDisplay = ord.isGstBill
          ? rateSet.size === 1
            ? Array.from(rateSet)[0]
            : rateSet.size > 1
              ? "MIXED"
              : "0.00"
          : "0.00";
        const halfRateDisplay =
          gstRateDisplay === "MIXED"
            ? "MIXED"
            : (parseFloat(gstRateDisplay) / 2).toFixed(2);

        rows.push({
          invoiceNumber: ord.invoiceNumber,
          invoiceDate: (ord.billedAt || ord.deliveryDate).toISOString().slice(0, 10),
          channel: "B2B",
          billType: ord.isGstBill ? "GST" : "NON_GST",
          partyName: ord.retailer.name,
          shopName: ord.retailer.shopName || ord.retailer.name,
          phone: ord.retailer.phone,
          address: ord.retailer.address || "",
          handledBy: ord.dse?.name || "Direct Admin",
          status: ord.status,
          skuSummary: skuParts.join("; "),
          totalQty,
          taxableValue: Money.toDecimalString(Money.toPaise(taxableVal)),
          gstRatePercent: gstRateDisplay,
          cgstRatePercent: halfRateDisplay,
          cgstAmount: gstSplit.cgst,
          sgstRatePercent: halfRateDisplay,
          sgstAmount: gstSplit.sgst,
          totalGstAmount: gstSplit.totalGst,
          invoiceTotal: Money.toDecimalString(Money.toPaise(ord.subtotal.toString())),
          paidUpi: Money.toDecimalString(Money.toPaise(ord.paidUpi.toString())),
          paidCash: Money.toDecimalString(Money.toPaise(ord.paidCash.toString())),
          closingDue: Money.toDecimalString(Money.toPaise(ord.closingDue.toString())),
        });
      }
    }

    if (channel === "ALL" || channel === "B2C") {
      const dropWhere: Record<string, unknown> = {};
      if (hasDateFilter) {
        dropWhere.deliveryDate = dateFilter;
      }
      if (billType === "GST") {
        dropWhere.isGstBill = true;
      } else if (billType === "NON_GST") {
        dropWhere.isGstBill = false;
      }

      const drops = await prisma.customerDailyDelivery.findMany({
        where: dropWhere,
        include: {
          customer: {
            select: { name: true, phone: true, address: true },
          },
          dse: { select: { name: true } },
          product: { select: { skuCode: true, name: true } },
        },
        orderBy: { deliveryDate: "asc" },
      });

      for (const drop of drops) {
        const rateNum = drop.isGstBill
          ? Number(drop.gstPercentage?.toString() || "0")
          : 0;
        const gstSplit = splitGst(drop.gstAmount.toString(), drop.isGstBill);
        const taxableVal = drop.isGstBill
          ? drop.taxableAmount.toString()
          : drop.deductedAmount.toString();

        rows.push({
          invoiceNumber: `DROP-${drop.id.slice(0, 8).toUpperCase()}`,
          invoiceDate: drop.deliveryDate.toISOString().slice(0, 10),
          channel: "B2C",
          billType: drop.isGstBill ? "GST" : "NON_GST",
          partyName: drop.customer.name,
          shopName: "Household Customer",
          phone: drop.customer.phone,
          address: drop.customer.address || "",
          handledBy: drop.dse?.name || "Direct Admin",
          status: "DELIVERED",
          skuSummary: `${drop.product.skuCode} (${drop.deliveredQty})`,
          totalQty: drop.deliveredQty,
          taxableValue: Money.toDecimalString(Money.toPaise(taxableVal)),
          gstRatePercent: rateNum.toFixed(2),
          cgstRatePercent: (rateNum / 2).toFixed(2),
          cgstAmount: gstSplit.cgst,
          sgstRatePercent: (rateNum / 2).toFixed(2),
          sgstAmount: gstSplit.sgst,
          totalGstAmount: gstSplit.totalGst,
          invoiceTotal: Money.toDecimalString(
            Money.toPaise(drop.deductedAmount.toString()),
          ),
          paidUpi: "0.00",
          paidCash: "0.00",
          closingDue: "0.00",
        });
      }
    }

    rows.sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

    let totalTaxablePaise = 0n;
    let totalCgstPaise = 0n;
    let totalSgstPaise = 0n;
    let totalGstPaise = 0n;
    let totalInvoicePaise = 0n;

    for (const r of rows) {
      totalTaxablePaise += Money.toPaise(r.taxableValue);
      totalCgstPaise += Money.toPaise(r.cgstAmount);
      totalSgstPaise += Money.toPaise(r.sgstAmount);
      totalGstPaise += Money.toPaise(r.totalGstAmount);
      totalInvoicePaise += Money.toPaise(r.invoiceTotal);
    }

    return {
      filters: {
        from: filters.from || null,
        to: filters.to || null,
        billType,
        channel,
      },
      summary: {
        recordCount: rows.length,
        totalTaxableValue: Money.toDecimalString(totalTaxablePaise),
        totalCgst: Money.toDecimalString(totalCgstPaise),
        totalSgst: Money.toDecimalString(totalSgstPaise),
        totalGst: Money.toDecimalString(totalGstPaise),
        totalInvoiceValue: Money.toDecimalString(totalInvoicePaise),
      },
      rows,
    };
  }

  formatTaxReportCsv(
    rows: Array<{
      invoiceNumber: string;
      invoiceDate: string;
      channel: string;
      billType: string;
      partyName: string;
      shopName: string;
      phone: string;
      address: string;
      handledBy: string;
      status: string;
      skuSummary: string;
      totalQty: number;
      taxableValue: string;
      gstRatePercent: string;
      cgstRatePercent: string;
      cgstAmount: string;
      sgstRatePercent: string;
      sgstAmount: string;
      totalGstAmount: string;
      invoiceTotal: string;
      paidUpi: string;
      paidCash: string;
      closingDue: string;
    }>,
  ): string {
    const headers = [
      "Invoice Number",
      "Invoice Date",
      "Channel",
      "Bill Type",
      "Party Name",
      "Shop Name",
      "Phone",
      "Address",
      "Handled By",
      "Status",
      "SKU Summary (Qty)",
      "Total Qty",
      "Taxable Value (INR)",
      "GST Rate (%)",
      "CGST Rate (%)",
      "CGST Amount (INR)",
      "SGST Rate (%)",
      "SGST Amount (INR)",
      "Total GST (INR)",
      "Invoice Total (INR)",
      "Paid UPI (INR)",
      "Paid Cash (INR)",
      "Closing Due (INR)",
    ];

    const escapeCell = (val: string | number | null | undefined) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;

    const lines = [headers.map(escapeCell).join(",")];

    for (const r of rows) {
      lines.push(
        [
          r.invoiceNumber,
          r.invoiceDate,
          r.channel,
          r.billType,
          r.partyName,
          r.shopName,
          r.phone,
          r.address,
          r.handledBy,
          r.status,
          r.skuSummary,
          r.totalQty,
          r.taxableValue,
          r.gstRatePercent,
          r.cgstRatePercent,
          r.cgstAmount,
          r.sgstRatePercent,
          r.sgstAmount,
          r.totalGstAmount,
          r.invoiceTotal,
          r.paidUpi,
          r.paidCash,
          r.closingDue,
        ]
          .map(escapeCell)
          .join(","),
      );
    }

    return "\uFEFF" + lines.join("\r\n");
  }

  async getProfitLossReport(filters: {
    from?: string;
    to?: string;
    channel?: "ALL" | "B2B" | "B2C";
  }) {
    const channel = filters.channel || "ALL";
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 29 * 86400000)
      .toISOString()
      .slice(0, 10);
    const defaultTo = now.toISOString().slice(0, 10);

    const fromStr = filters.from || defaultFrom;
    const toStr = filters.to || defaultTo;
    const fromDate = new Date(`${fromStr}T00:00:00.000Z`);
    const toDate = new Date(`${toStr}T23:59:59.999Z`);

    const [b2bOrders, b2cDeliveries] = await Promise.all([
      channel === "B2C"
        ? Promise.resolve([])
        : prisma.retailerOrder.findMany({
            where: {
              status: OrderStatus.DELIVERED,
              deliveryDate: { gte: fromDate, lte: toDate },
            },
            include: {
              items: {
                include: {
                  product: true,
                },
              },
            },
          }),
      channel === "B2B"
        ? Promise.resolve([])
        : prisma.customerDailyDelivery.findMany({
            where: {
              deliveryDate: { gte: fromDate, lte: toDate },
            },
            include: {
              product: true,
            },
          }),
    ]);

    type ProductAgg = {
      productId: string;
      skuCode: string;
      productName: string;
      category: string;
      unitType: string;
      currentPurchasePricePaise: bigint;
      b2bUnits: number;
      b2cUnits: number;
      totalUnits: number;
      grossSalesPaise: bigint;
      gstPaise: bigint;
      netRevenuePaise: bigint;
      purchaseCostPaise: bigint;
    };

    const productMap = new Map<string, ProductAgg>();
    const dailyMap = new Map<
      string,
      {
        date: string;
        grossSalesPaise: bigint;
        purchaseCostPaise: bigint;
        gstPaise: bigint;
      }
    >();

    const getOrCreateProduct = (prod: {
      id: string;
      skuCode: string;
      name: string;
      category: string;
      unitType: string;
      purchasePrice: { toString(): string };
    }): ProductAgg => {
      let entry = productMap.get(prod.id);
      if (!entry) {
        entry = {
          productId: prod.id,
          skuCode: prod.skuCode,
          productName: prod.name,
          category: prod.category,
          unitType: prod.unitType,
          currentPurchasePricePaise: Money.toPaise(
            prod.purchasePrice.toString(),
          ),
          b2bUnits: 0,
          b2cUnits: 0,
          totalUnits: 0,
          grossSalesPaise: 0n,
          gstPaise: 0n,
          netRevenuePaise: 0n,
          purchaseCostPaise: 0n,
        };
        productMap.set(prod.id, entry);
      }
      return entry;
    };

    const addDaily = (
      dateKey: string,
      grossSalesPaise: bigint,
      purchaseCostPaise: bigint,
      gstPaise: bigint,
    ) => {
      const existing = dailyMap.get(dateKey) || {
        date: dateKey,
        grossSalesPaise: 0n,
        purchaseCostPaise: 0n,
        gstPaise: 0n,
      };
      existing.grossSalesPaise += grossSalesPaise;
      existing.purchaseCostPaise += purchaseCostPaise;
      existing.gstPaise += gstPaise;
      dailyMap.set(dateKey, existing);
    };

    let b2bGrossPaise = 0n;
    let b2bCostPaise = 0n;
    let b2bGstPaise = 0n;
    let b2cGrossPaise = 0n;
    let b2cCostPaise = 0n;
    let b2cGstPaise = 0n;

    for (const order of b2bOrders) {
      const dateKey = order.deliveryDate.toISOString().slice(0, 10);
      for (const item of order.items) {
        const qty = item.deliveredQty;
        if (qty <= 0) continue;

        const agg = getOrCreateProduct(item.product);
        const snapPurchasePaise = Money.toPaise(item.purchasePrice.toString());
        const unitCostPaise =
          snapPurchasePaise > 0n
            ? snapPurchasePaise
            : agg.currentPurchasePricePaise;

        const lineGrossPaise = Money.toPaise(item.lineTotal.toString());
        const lineGstPaise = order.isGstBill
          ? Money.toPaise(item.gstAmount.toString())
          : 0n;
        const lineNetPaise = lineGrossPaise - lineGstPaise;
        const lineCostPaise = unitCostPaise * BigInt(qty);

        agg.b2bUnits += qty;
        agg.totalUnits += qty;
        agg.grossSalesPaise += lineGrossPaise;
        agg.gstPaise += lineGstPaise;
        agg.netRevenuePaise += lineNetPaise;
        agg.purchaseCostPaise += lineCostPaise;

        b2bGrossPaise += lineGrossPaise;
        b2bCostPaise += lineCostPaise;
        b2bGstPaise += lineGstPaise;

        addDaily(dateKey, lineGrossPaise, lineCostPaise, lineGstPaise);
      }
    }

    for (const del of b2cDeliveries) {
      const qty = del.deliveredQty;
      if (qty <= 0) continue;

      const dateKey = del.deliveryDate.toISOString().slice(0, 10);
      const agg = getOrCreateProduct(del.product);
      const snapPurchasePaise = Money.toPaise(del.purchasePrice.toString());
      const unitCostPaise =
        snapPurchasePaise > 0n
          ? snapPurchasePaise
          : agg.currentPurchasePricePaise;

      const lineGrossPaise = Money.toPaise(del.deductedAmount.toString());
      const lineGstPaise = del.isGstBill
        ? Money.toPaise(del.gstAmount.toString())
        : 0n;
      const lineNetPaise = lineGrossPaise - lineGstPaise;
      const lineCostPaise = unitCostPaise * BigInt(qty);

      agg.b2cUnits += qty;
      agg.totalUnits += qty;
      agg.grossSalesPaise += lineGrossPaise;
      agg.gstPaise += lineGstPaise;
      agg.netRevenuePaise += lineNetPaise;
      agg.purchaseCostPaise += lineCostPaise;

      b2cGrossPaise += lineGrossPaise;
      b2cCostPaise += lineCostPaise;
      b2cGstPaise += lineGstPaise;

      addDaily(dateKey, lineGrossPaise, lineCostPaise, lineGstPaise);
    }

    const totalGrossSalesPaise = b2bGrossPaise + b2cGrossPaise;
    const totalGstPaise = b2bGstPaise + b2cGstPaise;
    const totalNetRevenuePaise = totalGrossSalesPaise - totalGstPaise;
    const totalPurchaseCostPaise = b2bCostPaise + b2cCostPaise;
    const grossProfitLossPaise = totalGrossSalesPaise - totalPurchaseCostPaise;
    const netProfitLossAfterGstPaise =
      totalNetRevenuePaise - totalPurchaseCostPaise;

    const marginPercent =
      totalGrossSalesPaise > 0n
        ? Number((grossProfitLossPaise * 10000n) / totalGrossSalesPaise) / 100
        : 0;

    const productBreakdown = Array.from(productMap.values())
      .map((p) => {
        const profitLossPaise = p.grossSalesPaise - p.purchaseCostPaise;
        const avgSellPaise =
          p.totalUnits > 0 ? p.grossSalesPaise / BigInt(p.totalUnits) : 0n;
        const avgCostPaise =
          p.totalUnits > 0 ? p.purchaseCostPaise / BigInt(p.totalUnits) : 0n;
        const prodMargin =
          p.grossSalesPaise > 0n
            ? Number((profitLossPaise * 10000n) / p.grossSalesPaise) / 100
            : 0;

        return {
          productId: p.productId,
          skuCode: p.skuCode,
          productName: p.productName,
          category: p.category,
          unitType: p.unitType,
          b2bUnits: p.b2bUnits,
          b2cUnits: p.b2cUnits,
          totalUnits: p.totalUnits,
          avgPurchasePrice: Money.toDecimalString(avgCostPaise),
          avgSellingPrice: Money.toDecimalString(avgSellPaise),
          totalPurchaseCost: Money.toDecimalString(p.purchaseCostPaise),
          grossSalesRevenue: Money.toDecimalString(p.grossSalesPaise),
          gstCollected: Money.toDecimalString(p.gstPaise),
          netRevenueExGst: Money.toDecimalString(p.netRevenuePaise),
          profitLoss: Money.toDecimalString(profitLossPaise),
          marginPercent: prodMargin,
          status:
            profitLossPaise > 0n
              ? "PROFIT"
              : profitLossPaise < 0n
                ? "LOSS"
                : "BREAKEVEN",
        };
      })
      .sort(
        (a, b) => Number(b.grossSalesRevenue) - Number(a.grossSalesRevenue),
      );

    const dailyComparison = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        const plPaise = d.grossSalesPaise - d.purchaseCostPaise;
        return {
          date: d.date,
          grossSales: Number(Money.toDecimalString(d.grossSalesPaise)),
          purchaseCost: Number(Money.toDecimalString(d.purchaseCostPaise)),
          gstCollected: Number(Money.toDecimalString(d.gstPaise)),
          profitLoss: Number(Money.toDecimalString(plPaise)),
        };
      });

    const lossMakingSkuCount = productBreakdown.filter(
      (p) => p.status === "LOSS",
    ).length;

    return {
      filters: {
        from: fromStr,
        to: toStr,
        channel,
      },
      summary: {
        grossSalesRevenue: Money.toDecimalString(totalGrossSalesPaise),
        totalGstCollected: Money.toDecimalString(totalGstPaise),
        netRevenueExGst: Money.toDecimalString(totalNetRevenuePaise),
        totalPurchaseCost: Money.toDecimalString(totalPurchaseCostPaise),
        grossProfitLoss: Money.toDecimalString(grossProfitLossPaise),
        netProfitLossAfterGst: Money.toDecimalString(
          netProfitLossAfterGstPaise,
        ),
        marginPercent,
        overallStatus:
          grossProfitLossPaise > 0n
            ? "PROFIT"
            : grossProfitLossPaise < 0n
              ? "LOSS"
              : "BREAKEVEN",
        lossMakingSkuCount,
        b2bSales: Money.toDecimalString(b2bGrossPaise),
        b2bCost: Money.toDecimalString(b2bCostPaise),
        b2bProfitLoss: Money.toDecimalString(b2bGrossPaise - b2bCostPaise),
        b2cSales: Money.toDecimalString(b2cGrossPaise),
        b2cCost: Money.toDecimalString(b2cCostPaise),
        b2cProfitLoss: Money.toDecimalString(b2cGrossPaise - b2cCostPaise),
      },
      productBreakdown,
      dailyComparison,
    };
  }

}

export const analyticsService = new AnalyticsService();
