"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { apiRequest } from "@/lib/api";

interface GodownStockRow {
  productId: string;
  skuCode: string;
  name: string;
  category: string;
  productType?: "DAIRY" | "BEVERAGES";
  unitType: string;
  unitsPerCrate: number;
  godownStockQty: number;
  crates: number;
  loose: number;
}

interface StockMovementRow {
  id: string;
  movementType: string;
  productId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  godownBalanceAfter: number;
  referenceId?: string | null;
  notes?: string | null;
  recordedByName: string;
  createdAt: string;
}

export function AddStockFeature() {
  const [godownStock, setGodownStock] = useState<GodownStockRow[]>([]);
  const [recentInwards, setRecentInwards] = useState<StockMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "DAIRY" | "BEVERAGES">(
    "ALL",
  );
  const [referenceId, setReferenceId] = useState("");
  const [notes, setNotes] = useState("");
  const [cratesInputMap, setCratesInputMap] = useState<Record<string, number>>(
    {},
  );
  const [looseInputMap, setLooseInputMap] = useState<Record<string, number>>(
    {},
  );

  const loadStock = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        godownStock: GodownStockRow[];
        recentMovements?: StockMovementRow[];
      }>("/stock/overview");
      setGodownStock(res.godownStock || []);
      const inwards = (res.recentMovements || []).filter(
        (m) => m.movementType === "AMUL_INWARD",
      );
      setRecentInwards(inwards);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Main Godown stock.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStock();
  }, [loadStock]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return godownStock.filter((p) => {
      const pType = p.productType || "DAIRY";
      if (typeFilter !== "ALL" && pType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.skuCode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [godownStock, searchQuery, typeFilter]);

  const queuedSummary = useMemo(() => {
    let skuCount = 0;
    let totalUnits = 0;
    for (const p of godownStock) {
      const c = Number(cratesInputMap[p.productId] || 0);
      const l = Number(looseInputMap[p.productId] || 0);
      const added = c * p.unitsPerCrate + l;
      if (added > 0) {
        skuCount += 1;
        totalUnits += added;
      }
    }
    return { skuCount, totalUnits };
  }, [godownStock, cratesInputMap, looseInputMap]);

  const totalGodownUnits = useMemo(
    () => godownStock.reduce((acc, p) => acc + p.godownStockQty, 0),
    [godownStock],
  );

  const lowStockCount = useMemo(
    () =>
      godownStock.filter((p) => p.godownStockQty < p.unitsPerCrate).length,
    [godownStock],
  );

  const handleClearInputs = () => {
    setCratesInputMap({});
    setLooseInputMap({});
    setReferenceId("");
    setNotes("");
  };

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const items = godownStock
      .map((p) => ({
        productId: p.productId,
        cratesQty: Math.max(0, Number(cratesInputMap[p.productId] || 0)),
        looseQty: Math.max(0, Number(looseInputMap[p.productId] || 0)),
      }))
      .filter((i) => i.cratesQty > 0 || i.looseQty > 0);

    if (items.length === 0) {
      setError("Enter crates or loose units for at least one product to add stock.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/stock/inward", {
        method: "POST",
        body: JSON.stringify({
          items,
          referenceId: referenceId.trim() || undefined,
          notes: notes.trim() || "Received fresh stock batch into Main Godown",
        }),
      });
      setFeedback(
        `Added ${queuedSummary.totalUnits} units across ${queuedSummary.skuCount} product(s) to Main Godown stock.`,
      );
      handleClearInputs();
      await loadStock();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to add stock to Godown.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <span className="text-xs font-mono text-emerald-600 font-semibold">
            /add-stock • Main Amul Godown Inward
          </span>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Add Stock to Main Godown
          </h1>
          <p className="text-xs text-slate-500">
            Enter incoming crates and loose units received from Amul Dairy — stock updates immediately for DSE allocation and billing
          </p>
        </div>

        <button
          type="button"
          onClick={loadStock}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          ↻ Refresh Live Stock
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Total Products
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {godownStock.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Total Godown Units
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {totalGodownUnits.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Low Stock (&lt; 1 Crate)
          </div>
          <div
            className={`text-2xl font-extrabold mt-1 ${
              lowStockCount > 0 ? "text-rose-600" : "text-slate-900 dark:text-white"
            }`}
          >
            {lowStockCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
          <div className="text-[11px] font-bold uppercase text-emerald-700">
            Ready to Add Now
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            +{queuedSummary.totalUnits} units
          </div>
          <div className="text-[10px] text-emerald-700/80 font-semibold">
            across {queuedSummary.skuCount} SKU(s)
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-bold text-emerald-700"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Add Stock Card */}
      <form
        onSubmit={handleAddStock}
        className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4"
      >
        {/* Batch Info & Filter Controls */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-bold mb-1">
              Search Product / SKU
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. Amul Gold, Curd, Kool..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Product Type</label>
            <div className="inline-flex w-full rounded-xl bg-slate-100 dark:bg-slate-800 p-1 font-bold">
              {(["ALL", "DAIRY", "BEVERAGES"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] ${
                    typeFilter === t
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {t === "ALL" ? "All" : t === "DAIRY" ? "Dairy" : "Beverages"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block font-bold mb-1">
              Dairy Challan / Ref # (Optional)
            </label>
            <input
              type="text"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              placeholder="e.g. AMUL-CH-2041"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Morning truck batch"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
            />
          </div>
        </div>

        {/* Simple Crates + Loose Entry Table */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500 font-semibold">
            Loading Godown products...
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                  <th className="py-2.5 px-3">SKU / Product</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">
                    Current Godown Stock
                  </th>
                  <th className="py-2.5 px-3 text-right">Add Crates</th>
                  <th className="py-2.5 px-3 text-right">Add Loose Units</th>
                  <th className="py-2.5 px-3 text-right">New Total Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const cratesVal = cratesInputMap[p.productId] || 0;
                  const looseVal = looseInputMap[p.productId] || 0;
                  const addingUnits =
                    cratesVal * p.unitsPerCrate + looseVal;
                  const newTotal = p.godownStockQty + addingUnits;
                  const pType = p.productType || "DAIRY";

                  return (
                    <tr
                      key={p.productId}
                      className={
                        addingUnits > 0
                          ? "bg-emerald-50/50 dark:bg-emerald-950/20"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      }
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {p.skuCode} • {p.unitsPerCrate} {p.unitType}/crate
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            pType === "BEVERAGES"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {pType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        <span
                          className={
                            p.godownStockQty < p.unitsPerCrate
                              ? "text-rose-600"
                              : "text-emerald-700"
                          }
                        >
                          {p.godownStockQty} ({p.crates}C + {p.loose}L)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={cratesInputMap[p.productId] ?? ""}
                          onChange={(e) =>
                            setCratesInputMap((prev) => ({
                              ...prev,
                              [p.productId]: Math.max(
                                0,
                                parseInt(e.target.value || "0", 10) || 0,
                              ),
                            }))
                          }
                          placeholder="0"
                          className="w-20 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={looseInputMap[p.productId] ?? ""}
                          onChange={(e) =>
                            setLooseInputMap((prev) => ({
                              ...prev,
                              [p.productId]: Math.max(
                                0,
                                parseInt(e.target.value || "0", 10) || 0,
                              ),
                            }))
                          }
                          placeholder="0"
                          className="w-20 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {addingUnits > 0 ? (
                          <div>
                            <span className="text-emerald-700 font-extrabold">
                              +{addingUnits}
                            </span>{" "}
                            <span className="text-slate-500">→ {newTotal}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Action Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {queuedSummary.skuCount > 0 ? (
              <span>
                Queued:{" "}
                <strong className="text-emerald-700">
                  +{queuedSummary.totalUnits} units
                </strong>{" "}
                across <strong>{queuedSummary.skuCount}</strong> product(s)
              </span>
            ) : (
              <span>Enter crates or loose units in any row above.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearInputs}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Clear Inputs
            </button>
            <button
              type="submit"
              disabled={submitting || queuedSummary.skuCount === 0}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs disabled:opacity-50"
            >
              {submitting
                ? "Adding Stock..."
                : `+ Add Stock to Main Godown (${queuedSummary.totalUnits} units)`}
            </button>
          </div>
        </div>
      </form>

      {/* Recent Godown Inward History */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Recent Main Godown Stock Additions ({recentInwards.length})
        </h2>
        {recentInwards.length === 0 ? (
          <p className="text-xs text-slate-500">
            No inward stock additions recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 px-3">Date &amp; Time</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3 text-right">Added Qty</th>
                  <th className="py-2 px-3 text-right">Godown Balance After</th>
                  <th className="py-2 px-3">Ref / Notes</th>
                  <th className="py-2 px-3">Added By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentInwards.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                      {new Date(m.createdAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold">{m.productName}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {m.skuCode}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold text-emerald-700">
                      +{m.quantity}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">
                      {m.godownBalanceAfter}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {m.referenceId ? (
                        <span className="font-mono font-bold mr-1.5">
                          [{m.referenceId}]
                        </span>
                      ) : null}
                      {m.notes || "—"}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {m.recordedByName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
