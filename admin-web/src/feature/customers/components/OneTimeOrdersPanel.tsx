"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { formatInr } from "@/lib/export-utils";
import { CustomerRecord } from "../types/types";

interface OneTimeOrderRow {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string | null;
  dseName: string | null;
  productId: string;
  productName: string;
  productType: string;
  deliveryDate: string;
  quantity: number;
  status: "PENDING" | "DELIVERED" | "CANCELLED";
  unitPrice: string;
  totalAmount: string;
  notes: string | null;
  deliveredByName: string | null;
}

interface CatalogProduct {
  id: string;
  name: string;
  productType?: string;
  customerPrice: string;
  unitType: string;
}

export function OneTimeOrdersPanel({
  customers,
  onOrderUpdated,
}: {
  customers: CustomerRecord[];
  onOrderUpdated: (msg: string) => void;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [orders, setOrders] = useState<OneTimeOrderRow[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [dateFilter, setDateFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "PENDING" | "DELIVERED" | "CANCELLED"
  >("PENDING");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Place new 1-day extra order form
  const [showForm, setShowForm] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [productId, setProductId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(todayIso);
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set("date", dateFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const q = params.toString() ? `?${params.toString()}` : "";
      const res = await apiRequest<{ orders: OneTimeOrderRow[] }>(
        `/customers/one-time-orders${q}`,
      );
      setOrders(res.orders || []);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load 1-day extra orders.",
      );
    } finally {
      setLoading(false);
    }
  }, [dateFilter, statusFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    apiRequest<{ products: CatalogProduct[] }>("/products")
      .then((res) => {
        setProducts(res.products || []);
        if (res.products?.[0]?.id) setProductId(res.products[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!customerId && customers[0]?.id) {
      setCustomerId(customers[0].id);
    }
  }, [customers, customerId]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !productId) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest("/customers/one-time-orders", {
        method: "POST",
        body: JSON.stringify({
          customerId,
          productId,
          deliveryDate,
          quantity: Math.max(1, parseInt(quantity || "1", 10) || 1),
          notes: notes.trim() || "1-Day Extra Order placed by Admin",
        }),
      });
      setQuantity("1");
      setNotes("");
      setShowForm(false);
      onOrderUpdated("1-Day extra household order created successfully.");
      await loadOrders();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to place 1-day extra order.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeliver = async (order: OneTimeOrderRow) => {
    setBusyOrderId(order.id);
    setError(null);
    try {
      const res = await apiRequest<{
        deductedAmount: string;
        walletBalanceAfter: string;
      }>(`/customers/one-time-orders/${order.id}/deliver`, {
        method: "POST",
        body: JSON.stringify({ isGstBill: false }),
      });
      onOrderUpdated(
        `Delivered ${order.quantity}x ${order.productName} to ${order.customerName}. Deducted ₹${res.deductedAmount}; Wallet: ₹${res.walletBalanceAfter}.`,
      );
      await loadOrders();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to mark order delivered.",
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancel = async (order: OneTimeOrderRow) => {
    setBusyOrderId(order.id);
    setError(null);
    try {
      await apiRequest(`/customers/one-time-orders/${order.id}`, {
        method: "DELETE",
      });
      onOrderUpdated(
        `Cancelled 1-day order of ${order.productName} for ${order.customerName}.`,
      );
      await loadOrders();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to cancel 1-day order.",
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
            1-Day Extra Household Orders (Curd, Paneer, Lassi, etc.)
          </span>
          <h2 className="text-base font-bold text-slate-900">
            One-Time Extra Item Orders (Included in Morning Loading Sheet)
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              className="text-xs text-indigo-600 font-semibold"
            >
              All Dates
            </button>
          )}
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "ALL" | "PENDING" | "DELIVERED" | "CANCELLED",
              )
            }
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold"
          >
            <option value="PENDING">Pending Delivery</option>
            <option value="DELIVERED">Delivered</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="ALL">All Statuses</option>
          </select>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
          >
            {showForm ? "Close Form" : "+ Place 1-Day Extra Order"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreateOrder}
          className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs"
        >
          <div className="lg:col-span-2">
            <label className="block font-bold mb-1">Household Customer</label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold mb-1">Extra Product (1 Day)</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — ₹{p.customerPrice}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1">Delivery Date</label>
            <input
              type="date"
              min={todayIso}
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Quantity</label>
            <input
              type="number"
              min={1}
              max={100}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
            />
          </div>
          <div className="lg:col-span-4">
            <label className="block font-bold mb-1">Note (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Morning milk drop + 2 Curd cups"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
          <div className="lg:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold disabled:opacity-50"
            >
              {submitting ? "Placing..." : "Confirm 1-Day Order"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-slate-500 font-semibold py-4">
          Loading 1-day extra household orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
          No 1-day extra household orders found for this filter.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                <th className="py-2.5 px-3">Delivery Date</th>
                <th className="py-2.5 px-3">Household Customer</th>
                <th className="py-2.5 px-3">Assigned DSE</th>
                <th className="py-2.5 px-3">Extra Item &amp; Qty</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono font-bold">
                    {o.deliveryDate}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900">
                      {o.customerName}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {o.customerPhone}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {o.dseName || "Direct Admin"}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900">
                      {o.quantity}x {o.productName}
                    </div>
                    {o.notes && (
                      <div className="text-[10px] text-slate-500">{o.notes}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">
                    {formatInr(o.totalAmount)}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        o.status === "DELIVERED"
                          ? "bg-emerald-100 text-emerald-800"
                          : o.status === "CANCELLED"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {o.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    {o.status === "PENDING" ? (
                      <>
                        <button
                          type="button"
                          disabled={busyOrderId === o.id}
                          onClick={() => handleDeliver(o)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] disabled:opacity-50"
                        >
                          ✓ Mark Delivered
                        </button>
                        <button
                          type="button"
                          disabled={busyOrderId === o.id}
                          onClick={() => handleCancel(o)}
                          className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        {o.deliveredByName ? `By ${o.deliveredByName}` : "—"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
