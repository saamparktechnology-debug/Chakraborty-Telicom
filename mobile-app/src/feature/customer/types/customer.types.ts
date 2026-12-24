export type CustomerTab =
  | "CALENDAR"
  | "PRODUCTS"
  | "EXTRA"
  | "DELIVERIES"
  | "BILLS"
  | "PASSBOOK";

export interface CustomerSubscriptionItem {
  id: string;
  productId: string;
  productName: string;
  productImageUrl?: string | null;
  customerPrice: number;
  gstPercentage: number;
  dailyQty: number;
  status: "ACTIVE" | "PAUSED";
}

export interface CustomerDeliveryItem {
  id: string;
  deliveryDate: string;
  productName: string;
  productImageUrl?: string | null;
  deliveredQty: number;
  isGstBill: boolean;
  gstPercentage: number;
  taxableAmount: number;
  gstAmount: number;
  deductedAmount: number;
  walletBalanceAfter: number;
}

export interface CustomerMonthlyBillItem {
  id: string;
  billNumber: string;
  periodStart: string;
  periodEnd: string;
  isGstBill: boolean;
  taxableAmount: number;
  gstAmount: number;
  deliveriesAmount: number;
  topupsAmount: number;
  closingBalance: number;
  sentAt: string;
}

export interface CustomerLedgerItem {
  id: string;
  entryType: string;
  amount: number;
  referenceId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface CustomerOneTimeOrderItem {
  id: string;
  customerId: string;
  productId: string;
  productName: string;
  productType: "DAIRY" | "BEVERAGES";
  productImageUrl?: string | null;
  deliveryDate: string;
  quantity: number;
  status: "PENDING" | "DELIVERED" | "CANCELLED";
  unitPrice: number;
  totalAmount: number;
  notes: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface CustomerCatalogProduct {
  id: string;
  skuCode: string;
  name: string;
  category: string;
  productType: "DAIRY" | "BEVERAGES";
  unitType: string;
  unitsPerCrate?: number;
  customerPrice: number;
  mrp?: number;
  gstPercentage?: number;
  imageUrl?: string | null;
}

export interface CustomerDashboardResponse {
  customerId: string;
  name: string;
  phone: string;
  address: string;
  walletBalance: number;
  subscriptions: CustomerSubscriptionItem[];
  skippedDates: string[];
  deliveries: CustomerDeliveryItem[];
  bills: CustomerMonthlyBillItem[];
  ledger: CustomerLedgerItem[];
  oneTimeOrders: CustomerOneTimeOrderItem[];
  catalogProducts: CustomerCatalogProduct[];
}
