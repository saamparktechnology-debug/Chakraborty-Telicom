import { apiClient } from "../../../lib/api";
import { DSE_ENDPOINTS } from "../constants/dse.constants";
import {
  ProductItem,
  RetailerParty,
  CustomerParty,
  RetailerOrder,
  DseVehicleStockRow,
  DseEodCashSummary,
  DseOneTimeOrderItem,
  CreateIndentInput,
  InstantBillInput,
  SpotBillInput,
  UnregisteredBillInput,
  UpdateInvoiceInput,
  CollectDueInput,
  OnboardPartyInput,
} from "../types/dse.types";

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeProduct(raw: Record<string, unknown>): ProductItem {
  const retailerPrice = toNum(raw.retailerPrice);
  const customerPrice = toNum(raw.customerPrice ?? raw.mrp, retailerPrice);
  const rawTea = toNum(raw.teaShopPrice, 0);
  const rawUnr = toNum(raw.unregisteredPrice, 0);
  const teaShopPrice = rawTea > 0 ? rawTea : rawUnr > 0 ? rawUnr : customerPrice;
  const unregisteredPrice = teaShopPrice;
  const unitType = String(raw.unitType || raw.unitLabel || "Pouch");

  return {
    id: String(raw.id || ""),
    skuCode: String(raw.skuCode || ""),
    name: String(raw.name || ""),
    category: String(raw.category || "Dairy"),
    unitType,
    unitLabel: unitType,
    unitsPerCrate: Math.max(1, toNum(raw.unitsPerCrate, 24)),
    retailerPrice,
    customerPrice,
    unregisteredPrice,
    teaShopPrice,
    mrp: customerPrice,
    gstPercentage: toNum(raw.gstPercentage, 0),
    godownStockQty: toNum(raw.godownStockQty, 0),
    imageUrl: (raw.imageFrontUrl || raw.imageUrl || null) as string | null,
    imageFrontUrl: (raw.imageFrontUrl || raw.imageUrl || null) as string | null,
    isAvailable: raw.isAvailable !== false,
  };
}

export function normalizeOrder(raw: Record<string, unknown>): RetailerOrder {
  const retailerObj = (raw.retailer ?? null) as Record<string, unknown> | null;
  const dseObj = (raw.dse ?? null) as Record<string, unknown> | null;
  const items = Array.isArray(raw.items) ? raw.items : [];

  return {
    id: String(raw.id || ""),
    invoiceNumber: String(raw.invoiceNumber || ""),
    saleChannel: (raw.saleChannel as RetailerOrder["saleChannel"]) || (raw.isUnregistered ? "ROADSIDE" : "RETAILER"),
    isUnregistered: Boolean(raw.isUnregistered),
    isTeaShop: Boolean(raw.isTeaShop || raw.saleChannel === "TEA_SHOP"),
    buyerName: raw.buyerName ? String(raw.buyerName) : null,
    buyerPhone: raw.buyerPhone ? String(raw.buyerPhone) : null,
    retailerId: String(raw.retailerId || retailerObj?.id || ""),
    retailerShopName: String(
      raw.retailerShopName ||
        raw.retailerName ||
        retailerObj?.shopName ||
        retailerObj?.name ||
        "Retailer",
    ),
    retailerPhone: String(raw.retailerPhone || retailerObj?.phone || ""),
    dseName: String(raw.dseName || dseObj?.name || ""),
    deliveryDate: String(raw.deliveryDate || "").slice(0, 10),
    billedAt: raw.billedAt ? String(raw.billedAt) : null,
    status: (raw.status as RetailerOrder["status"]) || "INDENTED",
    isGstBill: Boolean(raw.isGstBill),
    previousDueSnapshot: toNum(raw.previousDueSnapshot, 0),
    taxableSubtotal: toNum(raw.taxableSubtotal, 0),
    gstAmount: toNum(raw.gstAmount, 0),
    subtotal: toNum(raw.subtotal, 0),
    totalPayable: toNum(raw.totalPayable, 0),
    paidUpi: toNum(raw.paidUpi, 0),
    paidCash: toNum(raw.paidCash, 0),
    closingDue: toNum(raw.closingDue, 0),
    items: items.map((i: Record<string, unknown>) => {
      const prodObj = (i.product ?? null) as Record<string, unknown> | null;
      return {
        productId: String(i.productId || prodObj?.id || ""),
        productName: String(
          i.productName || prodObj?.name || "Amul Product",
        ),
        skuCode: String(i.skuCode || prodObj?.skuCode || ""),
        indentedQty: toNum(i.indentedQty, 0),
        deliveredQty: toNum(i.deliveredQty, 0),
        unitPrice: toNum(i.unitPrice, 0),
        gstPercentage: toNum(i.gstPercentage, 0),
        taxableAmount: toNum(i.taxableAmount, 0),
        gstAmount: toNum(i.gstAmount, 0),
        lineTotal: toNum(i.lineTotal, 0),
      };
    }),
  };
}

export const dseService = {
  async listProducts(): Promise<ProductItem[]> {
    const res = await apiClient.get(DSE_ENDPOINTS.PRODUCTS);
    const list = res.data?.products ?? res.data?.data ?? [];
    return (Array.isArray(list) ? list : []).map(normalizeProduct);
  },

  async getMyVehicleStock(): Promise<Record<string, DseVehicleStockRow>> {
    try {
      const res = await apiClient.get(DSE_ENDPOINTS.STOCK_OVERVIEW);
      const data = res.data?.data ?? res.data;
      const dseCards = Array.isArray(data?.dseLiveInventory)
        ? data.dseLiveInventory
        : [];
      const map: Record<string, DseVehicleStockRow> = {};

      if (dseCards.length > 0 && Array.isArray(dseCards[0].items)) {
        for (const item of dseCards[0].items) {
          map[String(item.productId)] = {
            productId: String(item.productId),
            skuCode: String(item.skuCode || ""),
            productName: String(item.productName || ""),
            unitType: String(item.unitType || "Pouch"),
            unitsPerCrate: Math.max(1, toNum(item.unitsPerCrate, 24)),
            liveQty: toNum(item.liveQty, 0),
            crates: toNum(item.crates, 0),
            loose: toNum(item.loose, 0),
          };
        }
      }
      return map;
    } catch {
      return {};
    }
  },

  async getMyEodCashSummary(): Promise<DseEodCashSummary | null> {
    try {
      const res = await apiClient.get(DSE_ENDPOINTS.EOD_CASH);
      const data = res.data?.data ?? res.data;
      const list = Array.isArray(data?.dseSettlements)
        ? data.dseSettlements
        : [];
      const row = list[0];
      if (!row) return null;
      return {
        date: String(data?.date || new Date().toISOString().slice(0, 10)),
        collectedCash: toNum(row.collectedCash, 0),
        collectedUpi: toNum(row.collectedUpi, 0),
        collectedTotal: toNum(row.collectedTotal, 0),
        handedOverCash: toNum(row.handedOverCash, 0),
        handedOverUpi: toNum(row.handedOverUpi, 0),
        handedOverTotal: toNum(row.handedOverTotal, 0),
        pendingCash: toNum(row.pendingCash, 0),
        pendingUpi: toNum(row.pendingUpi, 0),
        pendingTotal: toNum(row.pendingTotal, 0),
        status: row.status || "NO_COLLECTION",
      };
    } catch {
      return null;
    }
  },

  async listRetailers(): Promise<RetailerParty[]> {
    const res = await apiClient.get(DSE_ENDPOINTS.RETAILERS);
    const list = res.data?.retailers ?? res.data?.data ?? [];
    return (Array.isArray(list) ? list : []).map(
      (r: Record<string, unknown>) => ({
        id: String(r.id || ""),
        name: String(r.name || ""),
        shopName: String(r.shopName || r.name || "Retailer Shop"),
        phone: String(r.phone || ""),
        address: String(r.address || ""),
        isTeaShop: Boolean(r.isTeaShop),
        currentRunningDue: toNum(r.currentDue ?? r.currentRunningDue, 0),
      }),
    );
  },

  async listCustomers(): Promise<CustomerParty[]> {
    const res = await apiClient.get(DSE_ENDPOINTS.CUSTOMERS);
    const list = res.data?.customers ?? res.data?.data ?? [];
    return (Array.isArray(list) ? list : []).map(
      (c: Record<string, unknown>) => {
        const subs = Array.isArray(c.subscriptions) ? c.subscriptions : [];
        const firstSub = subs[0] as Record<string, unknown> | undefined;
        const subProduct = firstSub?.product as
          | Record<string, unknown>
          | undefined;
        const skipDays = Array.isArray(c.skipDays) ? c.skipDays : [];

        return {
          id: String(c.id || ""),
          name: String(c.name || ""),
          phone: String(c.phone || ""),
          address: String(c.address || ""),
          walletBalance: toNum(c.walletBalance, 0),
          dailySubscriptionQty: toNum(
            firstSub?.dailyQty ?? c.dailySubscriptionQty,
            1,
          ),
          subscribedProductId: String(
            firstSub?.productId ||
              subProduct?.id ||
              c.subscribedProductId ||
              "",
          ),
          subscribedProductName: String(
            subProduct?.name ||
              firstSub?.productName ||
              c.subscribedProductName ||
              "Amul Milk Pouch",
          ),
          customerPrice: toNum(
            subProduct?.customerPrice ?? firstSub?.customerPrice,
            28,
          ),
          gstPercentage: toNum(
            subProduct?.gstPercentage ?? firstSub?.gstPercentage,
            0,
          ),
          skippedDates: skipDays.map((sk: unknown) => {
            if (typeof sk === "string") return sk.slice(0, 10);
            const obj = sk as Record<string, unknown>;
            return String(obj.skipDate || "").slice(0, 10);
          }),
        };
      },
    );
  },

  async listOrders(): Promise<RetailerOrder[]> {
    const res = await apiClient.get(DSE_ENDPOINTS.ORDERS);
    const list = res.data?.orders ?? res.data?.data ?? [];
    return (Array.isArray(list) ? list : []).map(normalizeOrder);
  },

  async createIndent(input: CreateIndentInput) {
    const items = input.items
      .map((line) => {
        const upc = Math.max(1, line.unitsPerCrate || 24);
        const indentedQty = line.cratesQty * upc + line.looseUnitsQty;
        return {
          productId: line.productId,
          indentedQty,
        };
      })
      .filter((i) => i.indentedQty > 0);

    const res = await apiClient.post(DSE_ENDPOINTS.CREATE_INDENT, {
      retailerId: input.retailerId,
      deliveryDate: input.deliveryDate,
      items,
    });
    return res.data;
  },

  async convertIndentToInstantBill(
    input: InstantBillInput,
  ): Promise<RetailerOrder> {
    const deliveredItems = input.deliveredItems
      .map((line) => {
        const upc = Math.max(1, line.unitsPerCrate || 24);
        const deliveredQty =
          line.totalUnits !== undefined
            ? line.totalUnits
            : line.cratesQty * upc + line.looseUnitsQty;
        return {
          productId: line.productId,
          deliveredQty,
        };
      })
      .filter((i) => i.deliveredQty >= 0);

    const res = await apiClient.post(
      DSE_ENDPOINTS.INSTANT_BILL(input.orderId),
      {
        isGstBill: Boolean(input.isGstBill),
        deliveredItems,
        paidUpi: input.paidUpi.toFixed(2),
        paidCash: input.paidCash.toFixed(2),
        notes: input.notes,
      },
    );
    const rawOrder = (res.data?.order ?? res.data?.data ?? res.data) as Record<
      string,
      unknown
    >;
    return normalizeOrder(rawOrder);
  },

  async createSpotBill(input: SpotBillInput): Promise<RetailerOrder> {
    const deliveredItems = input.deliveredItems
      .map((line) => {
        const upc = Math.max(1, line.unitsPerCrate || 24);
        const deliveredQty =
          line.totalUnits !== undefined
            ? line.totalUnits
            : line.cratesQty * upc + line.looseUnitsQty;
        return {
          productId: line.productId,
          deliveredQty,
        };
      })
      .filter((i) => i.deliveredQty > 0);

    const res = await apiClient.post(DSE_ENDPOINTS.SPOT_BILL, {
      retailerId: input.retailerId,
      isGstBill: Boolean(input.isGstBill),
      deliveredItems,
      paidUpi: input.paidUpi.toFixed(2),
      paidCash: input.paidCash.toFixed(2),
      notes: input.notes,
    });
    const rawOrder = (res.data?.order ?? res.data?.data ?? res.data) as Record<
      string,
      unknown
    >;
    return normalizeOrder(rawOrder);
  },

  async createUnregisteredBill(
    input: UnregisteredBillInput,
  ): Promise<RetailerOrder> {
    const deliveredItems = input.deliveredItems
      .map((line) => {
        const upc = Math.max(1, line.unitsPerCrate || 24);
        const deliveredQty =
          line.totalUnits !== undefined
            ? line.totalUnits
            : line.cratesQty * upc + line.looseUnitsQty;
        return {
          productId: line.productId,
          deliveredQty,
        };
      })
      .filter((i) => i.deliveredQty > 0);

    const res = await apiClient.post(DSE_ENDPOINTS.UNREGISTERED_BILL, {
      saleChannel: input.saleChannel || "ROADSIDE",
      buyerName: input.buyerName?.trim() || undefined,
      buyerPhone: input.buyerPhone?.trim() || undefined,
      isGstBill: Boolean(input.isGstBill),
      deliveredItems,
      paidUpi: input.paidUpi.toFixed(2),
      paidCash: input.paidCash.toFixed(2),
      notes: input.notes,
    });
    const rawOrder = (res.data?.order ?? res.data?.data ?? res.data) as Record<
      string,
      unknown
    >;
    return normalizeOrder(rawOrder);
  },

  async updateInvoice(input: UpdateInvoiceInput): Promise<RetailerOrder> {
    const deliveredItems = input.deliveredItems
      .map((line) => {
        const upc = Math.max(1, line.unitsPerCrate || 24);
        const deliveredQty =
          line.totalUnits !== undefined
            ? line.totalUnits
            : line.cratesQty * upc + line.looseUnitsQty;
        return {
          productId: line.productId,
          deliveredQty,
        };
      })
      .filter((i) => i.deliveredQty >= 0);

    const res = await apiClient.put(
      DSE_ENDPOINTS.UPDATE_INVOICE(input.orderId),
      {
        isGstBill: Boolean(input.isGstBill),
        deliveredItems,
        paidUpi: input.paidUpi.toFixed(2),
        paidCash: input.paidCash.toFixed(2),
        notes: input.notes,
      },
    );
    const rawOrder = (res.data?.order ?? res.data?.data ?? res.data) as Record<
      string,
      unknown
    >;
    return normalizeOrder(rawOrder);
  },

  async collectStandaloneDue(input: CollectDueInput) {
    const res = await apiClient.post(DSE_ENDPOINTS.COLLECT_DUE, {
      retailerId: input.retailerId,
      paidUpi: input.paidUpi.toFixed(2),
      paidCash: input.paidCash.toFixed(2),
      notes: input.notes,
    });
    return res.data;
  },

  async confirmCustomerDrop(payload: {
    customerId: string;
    deliveryDate?: string;
    deliveredQty?: number;
    isGstBill?: boolean;
  }) {
    const res = await apiClient.post(DSE_ENDPOINTS.CONFIRM_CUSTOMER_DELIVERY, {
      customerId: payload.customerId,
      deliveryDate:
        payload.deliveryDate || new Date().toISOString().slice(0, 10),
      deliveredQty: payload.deliveredQty,
      isGstBill: Boolean(payload.isGstBill),
    });
    return res.data;
  },

  async onboardParty(input: OnboardPartyInput) {
    const body: Record<string, unknown> = {
      role: input.role,
      name: input.name.trim(),
      phone: input.phone.trim(),
      password: input.password,
      address: input.address || "Howrah Beat",
    };
    if (input.role === "RETAILER") {
      body.shopName = input.shopName?.trim() || input.name.trim();
    } else if (input.role === "CUSTOMER" && input.subscribedProductId) {
      body.initialSubscription = {
        productId: input.subscribedProductId,
        dailyQty: Math.max(1, Number(input.dailySubscriptionQty || 1)),
      };
    }
    const res = await apiClient.post(DSE_ENDPOINTS.ONBOARD_USER, body);
    return res.data;
  },

  async listPendingOneTimeOrders(): Promise<DseOneTimeOrderItem[]> {
    try {
      const res = await apiClient.get(DSE_ENDPOINTS.ONE_TIME_ORDERS, {
        params: { status: "PENDING" },
      });
      const list = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
          ? res.data
          : [];
      return list.map((o: Record<string, unknown>) => ({
        id: String(o.id || ""),
        customerId: String(o.customerId || ""),
        customerName: String(o.customerName || "Customer"),
        customerPhone: String(o.customerPhone || ""),
        customerAddress: o.customerAddress ? String(o.customerAddress) : null,
        productId: String(o.productId || ""),
        productName: String(o.productName || "Amul Item"),
        productType:
          String(o.productType || "DAIRY") === "BEVERAGES"
            ? "BEVERAGES"
            : "DAIRY",
        productImageUrl: o.productImageUrl ? String(o.productImageUrl) : null,
        deliveryDate: String(o.deliveryDate || "").slice(0, 10),
        quantity: Number(o.quantity || 1),
        status:
          (o.status as "PENDING" | "DELIVERED" | "CANCELLED") || "PENDING",
        unitPrice: parseFloat(String(o.unitPrice ?? "0")) || 0,
        totalAmount: parseFloat(String(o.totalAmount ?? "0")) || 0,
        notes: o.notes ? String(o.notes) : null,
      }));
    } catch {
      return [];
    }
  },

  async deliverOneTimeOrder(orderId: string, isGstBill?: boolean) {
    const res = await apiClient.post(
      DSE_ENDPOINTS.DELIVER_ONE_TIME_ORDER(orderId),
      { isGstBill: Boolean(isGstBill) },
    );
    return res.data?.data ?? res.data;
  },
};
