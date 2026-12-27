export type DseConnectionType = "HOME" | "RETAIL" | "BOTH";
export type ProductCategoryScope = "DAIRY" | "BEVERAGES" | "BOTH";

export interface DseExecutive {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  isActive: boolean;
  dseConnectionType?: DseConnectionType;
  homeConnectionRate?: string;
  retailConnectionRate?: string;
  productCategoryScope?: ProductCategoryScope;
  assignedRetailers: number;
  assignedCustomers: number;
  pendingDeliveries: number;
  todayCashCollected: string;
  todayUpiCollected: string;
  todayTotalBilled: string;
}

export interface CreateDsePayload {
  role: "DSE";
  name: string;
  phone: string;
  password: string;
  address: string;
  dseConnectionType: DseConnectionType;
  homeConnectionRate: number;
  retailConnectionRate: number;
  productCategoryScope: ProductCategoryScope;
}

export interface UpdateDsePayload {
  name: string;
  phone: string;
  address: string;
  dseConnectionType: DseConnectionType;
  homeConnectionRate: number;
  retailConnectionRate: number;
  productCategoryScope: ProductCategoryScope;
}

export interface DseRecord {
  dseId: string;
  dseName: string;
  dsePhone: string;
  beat: string;
  cashCollected: string;
  upiCollected: string;
  totalBilled: string;
  assignedRetailers: number;
  assignedCustomers: number;
  pendingIndents: number;
}

export interface DseStockReconciliationRow {
  productId: string;
  skuCode: string;
  productName: string;
  unitType: string;
  unitsPerCrate: number;
  allocatedTodayQty: number;
  allocatedCrates: number;
  allocatedLoose: number;
  soldTodayQty: number;
  soldCrates: number;
  soldLoose: number;
  returnedTodayQty: number;
  returnedCrates: number;
  returnedLoose: number;
  expectedReturnQty: number;
  expectedCrates: number;
  expectedLoose: number;
  mismatchTodayQty: number;
  mismatchCrates: number;
  mismatchLoose: number;
}

export interface DseStockReturnLogRow {
  id: string;
  returnDate: string;
  productId: string;
  skuCode: string;
  productName: string;
  unitType: string;
  unitsPerCrate: number;
  issuedQty: number;
  soldQty: number;
  expectedReturnQty: number;
  actualReturnedQty: number;
  mismatchQty: number;
  isMismatch: boolean;
  clearVehicleStock: boolean;
  referenceId: string | null;
  notes: string | null;
  recordedByName: string;
  createdAt: string;
}

export interface DseMoneyReconciliation {
  billedTotal: string;
  collectedCash: string;
  collectedUpi: string;
  collectedTotal: string;
  handedOverCash: string;
  handedOverUpi: string;
  handedOverTotal: string;
  pendingCash: string;
  pendingUpi: string;
  pendingTotal: string;
  handoverCount: number;
  status: "NO_COLLECTION" | "PENDING" | "PARTIAL" | "SETTLED" | "EXCESS";
}

export interface DseProfileResponse {
  date: string;
  dse: {
    id: string;
    name: string;
    phone: string;
    address: string | null;
    isActive: boolean;
    assignedRetailers: number;
    assignedCustomers: number;
    createdAt: string;
  };
  mismatchSummary: {
    totalExpectedReturnUnits: number;
    totalMismatchEventsToday: number;
    totalMismatchUnitsToday: number;
    totalLifetimeMismatchEvents: number;
  };
  stockReconciliation: DseStockReconciliationRow[];
  moneyReconciliation: DseMoneyReconciliation;
  returnLogs: DseStockReturnLogRow[];
  recentHandovers: Array<{
    id: string;
    handoverDate: string;
    expectedCash: string;
    expectedUpi: string;
    handedOverCash: string;
    handedOverUpi: string;
    handedOverTotal: string;
    shortageAmount: string;
    referenceNo: string | null;
    notes: string | null;
    receivedByName: string;
    createdAt: string;
  }>;
  recentOrders: Array<{
    id: string;
    invoiceNumber: string;
    deliveryDate: string;
    status: string;
    retailerName: string;
    retailerPhone: string;
    subtotal: string;
    paidCash: string;
    paidUpi: string;
    closingDue: string;
    createdAt: string;
  }>;
}
