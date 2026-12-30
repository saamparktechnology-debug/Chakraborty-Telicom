import { useState, useEffect, useCallback } from "react";
import { dseService } from "../services/dse.service";
import { useAuthStore } from "../../../store/useAuthStore";
import {
  DseActiveTab,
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
import { getErrorMessage } from "../../../lib/api";

export function useDseWorkspace() {
  const user = useAuthStore((s) => s.user);
  const connectionType = user?.dseConnectionType || "BOTH";

  const [activeTab, setActiveTab] = useState<DseActiveTab>(() =>
    connectionType === "HOME"
      ? "DROPS"
      : connectionType === "RETAIL"
        ? "BILLING"
        : "BEAT",
  );
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [vehicleStockMap, setVehicleStockMap] = useState<
    Record<string, DseVehicleStockRow>
  >({});
  const [retailers, setRetailers] = useState<RetailerParty[]>([]);
  const [customers, setCustomers] = useState<CustomerParty[]>([]);
  const [orders, setOrders] = useState<RetailerOrder[]>([]);
  const [oneTimeOrders, setOneTimeOrders] = useState<DseOneTimeOrderItem[]>([]);
  const [eodCash, setEodCash] = useState<DseEodCashSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        prodList,
        stockMap,
        retList,
        custList,
        ordList,
        eodSummary,
        extraOrders,
      ] = await Promise.all([
        dseService.listProducts(),
        dseService.getMyVehicleStock(),
        dseService.listRetailers(),
        dseService.listCustomers(),
        dseService.listOrders(),
        dseService.getMyEodCashSummary(),
        connectionType === "RETAIL"
          ? Promise.resolve([] as DseOneTimeOrderItem[])
          : dseService.listPendingOneTimeOrders(),
      ]);
      setProducts(prodList);
      setVehicleStockMap(stockMap);
      setRetailers(retList);
      setCustomers(custList);
      setOrders(ordList);
      setEodCash(eodSummary);
      setOneTimeOrders(extraOrders);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [connectionType]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const submitIndent = async (input: CreateIndentInput): Promise<boolean> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await dseService.createIndent(input);
      setFeedback("Next-day indent saved to Morning Loading Sheet!");
      await loadWorkspace();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const submitInstantBill = async (
    input: InstantBillInput,
  ): Promise<RetailerOrder | null> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const order = await dseService.convertIndentToInstantBill(input);
      setFeedback(
        `Instant ${input.isGstBill ? "GST" : "Non-GST"} Bill (${order.invoiceNumber}) posted & DSE Vehicle Stock deducted!`,
      );
      await loadWorkspace();
      return order;
    } catch (err) {
      setError(getErrorMessage(err));
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const submitSpotBill = async (
    input: SpotBillInput,
  ): Promise<RetailerOrder | null> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const order = await dseService.createSpotBill(input);
      setFeedback(
        `Spot ${input.isGstBill ? "GST" : "Non-GST"} Bill (${order.invoiceNumber}) posted & DSE Vehicle Stock deducted!`,
      );
      await loadWorkspace();
      return order;
    } catch (err) {
      setError(getErrorMessage(err));
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const submitUnregisteredBill = async (
    input: UnregisteredBillInput,
  ): Promise<RetailerOrder | null> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const order = await dseService.createUnregisteredBill(input);
      setFeedback(
        `${input.saleChannel === "TEA_SHOP" ? "Tea Shop" : "Roadside"} ${input.isGstBill ? "GST" : "Non-GST"} Bill (${order.invoiceNumber}) posted & Vehicle Stock deducted!`,
      );
      await loadWorkspace();
      return order;
    } catch (err) {
      setError(getErrorMessage(err));
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const submitUpdateInvoice = async (
    input: UpdateInvoiceInput,
  ): Promise<RetailerOrder | null> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const order = await dseService.updateInvoice(input);
      setFeedback(
        `Invoice ${order.invoiceNumber} updated! Stock & Khata balance adjusted automatically.`,
      );
      await loadWorkspace();
      return order;
    } catch (err) {
      setError(getErrorMessage(err));
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const submitCollectDue = async (input: CollectDueInput): Promise<boolean> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await dseService.collectStandaloneDue(input);
      setFeedback("Standalone Khata due payment recorded!");
      await loadWorkspace();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const submitCustomerDrop = async (payload: {
    customerId: string;
    deliveryDate?: string;
    deliveredQty?: number;
    isGstBill?: boolean;
  }): Promise<boolean> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await dseService.confirmCustomerDrop(payload);
      setFeedback(
        `Milk drop confirmed! Deducted ₹${res.deductedAmount || ""} from wallet & updated Vehicle Stock.`,
      );
      await loadWorkspace();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const submitDeliverOneTimeOrder = async (
    orderId: string,
    isGstBill?: boolean,
  ): Promise<boolean> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await dseService.deliverOneTimeOrder(orderId, isGstBill);
      setFeedback(
        `1-Day extra order delivered! Deducted ₹${res?.deductedAmount || ""} from wallet & updated Vehicle Stock.`,
      );
      await loadWorkspace();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const submitOnboardParty = async (
    input: OnboardPartyInput,
  ): Promise<boolean> => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await dseService.onboardParty(input);
      setFeedback(
        `${input.role} onboarded successfully with the password you set!`,
      );
      await loadWorkspace();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return {
    activeTab,
    setActiveTab,
    products,
    vehicleStockMap,
    retailers,
    customers,
    orders,
    oneTimeOrders,
    eodCash,
    loading,
    submitting,
    error,
    feedback,
    setError,
    setFeedback,
    refresh: loadWorkspace,
    submitIndent,
    submitInstantBill,
    submitSpotBill,
    submitUnregisteredBill,
    submitUpdateInvoice,
    submitCollectDue,
    submitCustomerDrop,
    submitDeliverOneTimeOrder,
    submitOnboardParty,
  };
}
