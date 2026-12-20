"use client";

import React, { useState, useEffect, useCallback } from "react";
import { apiRequest } from "@/lib/api";
import { formatInr, downloadCsv } from "@/lib/export-utils";

interface ProductPlRow {
  productId: string;
  skuCode: string;
  productName: string;
  category: string;
  unitType: string;
  b2bUnits: number;
  b2cUnits: number;
  totalUnits: number;
  avgPurchasePrice: string;
  avgSellingPrice: string;
  totalPurchaseCost: string;
  grossSalesRevenue: string;
  gstCollected: string;
  netRevenueExGst: string;
  profitLoss: string;
  marginPercent: number;
  status: "PROFIT" | "LOSS" | "BREAKEVEN";
}

interface ProfitLossResponse {
  filters: { from: string; to: string; channel: string };
  summary: {
    grossSalesRevenue: string;
    totalGstCollected: string;
    netRevenueExGst: string;
    totalPurchaseCost: string;
    grossProfitLoss: string;
    netProfitLossAfterGst: string;
    marginPercent: number;
    overallStatus: "PROFIT" | "LOSS" | "BREAKEVEN";
    lossMakingSkuCount: number;
    b2bSales: string;
    b2bCost: string;
    b2bProfitLoss: string;
    b2cSales: string;
    b2cCost: string;
    b2cProfitLoss: string;
  };
  productBreakdown: ProductPlRow[];
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

export function ProfitLossComparisonCard() {
  const [from, setFrom] = useState(() => daysAgoIso(29));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [channel, setChannel] = useState<"ALL" | "B2B" | "B2C">("ALL");
  const [data, setData] = useState<ProfitLossResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ from, to, channel });
      const res = await apiRequest<ProfitLossResponse>(
        `/analytics/profit-loss?${qs.toString()}`,
      );
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Profit & Loss comparison.",
      );
    } finally {
      setLoading(false);
    }
  }, [from, to, channel]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsv(
      `amul_profit_loss_${data.filters.from}_to_${data.filters.to}.csv`,
      [
        "SKU",
        "Product Name",
        "Category",
        "B2B Units",
        "B2C Units",
        "Total Units",
        "Avg Purchase Price (INR)",
        "Avg Selling Price (INR)",
        "Total Purchase Cost (INR)",
        "Gross Sales Revenue (INR)",
        "GST Collected (INR)",
        "Profit / Loss (INR)",
        "Margin (%)",
        "Status",
      ],
      data.productBreakdown.map((r) => [
        r.skuCode,
        r.productName,
        r.category,
        r.b2bUnits,
        r.b2cUnits,
        r.totalUnits,
        r.avgPurchasePrice,
        r.avgSellingPrice,
        r.totalPurchaseCost,
        r.grossSalesRevenue,
        r.gstCollected,
        r.profitLoss,
        r.marginPercent.toFixed(2),
        r.status,
      ]),
    );
  };

  const summary = data?.summary;
  const isLoss = summary?.overallStatus === "LOSS";

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
            Purchase Price vs Sales Revenue
          </span>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Income &amp; Profit / Loss Comparison
          </h2>
          <p className="text-xs text-slate-500">
            Compares product purchase cost (COGS) against actual B2B &amp; B2C
            billed sales to highlight profit margins and loss-making SKUs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-mono"
          />
          <span className="text-slate-400 font-bold">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-mono"
          />
          <select
            value={channel}
            onChange={(e) =>
              setChannel(e.target.value as "ALL" | "B2B" | "B2C")
            }
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
          >
            <option value="ALL">All Channels (B2B + B2C)</option>
            <option value="B2B">B2B Retailers Only</option>
            <option value="B2C">B2C Customers Only</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || data.productBreakdown.length === 0}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold"
          >
            Export P&amp;L CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <div className="py-6 text-center text-xs text-slate-500 font-medium">
          Calculating Purchase Cost vs Sales Income...
        </div>
      ) : summary ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">
                Total Sales Revenue
              </div>
              <div className="text-lg font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                {formatInr(summary.grossSalesRevenue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                B2B {formatInr(summary.b2bSales)} • B2C{" "}
                {formatInr(summary.b2cSales)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
              <div className="text-[10.5px] font-bold uppercase text-amber-800 dark:text-amber-300">
                Total Purchase Cost (COGS)
              </div>
              <div className="text-lg font-mono font-extrabold text-amber-900 dark:text-amber-200 mt-1">
                {formatInr(summary.totalPurchaseCost)}
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                B2B {formatInr(summary.b2bCost)} • B2C{" "}
                {formatInr(summary.b2cCost)}
              </div>
            </div>

            <div
              className={`p-3.5 rounded-xl border ${
                isLoss
                  ? "bg-rose-50 border-rose-200"
                  : "bg-emerald-50 border-emerald-200"
              }`}
            >
              <div
                className={`text-[10.5px] font-bold uppercase ${
                  isLoss ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                Gross {isLoss ? "Loss" : "Profit"} (Sales − Purchase)
              </div>
              <div
                className={`text-lg font-mono font-extrabold mt-1 ${
                  isLoss ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {Number(summary.grossProfitLoss) >= 0 ? "+" : ""}
                {formatInr(summary.grossProfitLoss)}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Ex-GST Net: {formatInr(summary.netProfitLossAfterGst)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
              <div className="text-[10.5px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                Overall Margin &amp; Alerts
              </div>
              <div className="text-lg font-mono font-extrabold text-indigo-900 dark:text-indigo-200 mt-1">
                {summary.marginPercent.toFixed(2)}%
              </div>
              <div
                className={`text-[11px] font-bold mt-0.5 ${
                  summary.lossMakingSkuCount > 0
                    ? "text-rose-600"
                    : "text-emerald-700"
                }`}
              >
                {summary.lossMakingSkuCount > 0
                  ? `${summary.lossMakingSkuCount} SKU(s) selling at a loss`
                  : "All sold SKUs profitable"}
              </div>
            </div>
          </div>

          {/* Per-Product P&L Comparison Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2.5 px-3">Product / SKU</th>
                  <th className="py-2.5 px-3 text-right">Units Sold</th>
                  <th className="py-2.5 px-3 text-right">Purchase / Unit</th>
                  <th className="py-2.5 px-3 text-right">Avg Sell / Unit</th>
                  <th className="py-2.5 px-3 text-right">Purchase Cost</th>
                  <th className="py-2.5 px-3 text-right">Sales Revenue</th>
                  <th className="py-2.5 px-3 text-right">Profit / Loss</th>
                  <th className="py-2.5 px-3 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.productBreakdown.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-6 text-center text-slate-500"
                    >
                      No delivered sales found in this date range.
                    </td>
                  </tr>
                ) : (
                  data.productBreakdown.map((r) => {
                    const rowLoss = r.status === "LOSS";
                    return (
                      <tr
                        key={r.productId}
                        className={
                          rowLoss
                            ? "bg-rose-50/50 hover:bg-rose-50"
                            : "hover:bg-slate-50"
                        }
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {r.productName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {r.skuCode} • {r.category}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {r.totalUnits}
                          <div className="text-[10px] font-normal text-slate-500">
                            B2B:{r.b2bUnits} / B2C:{r.b2cUnits}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-800 font-semibold">
                          {formatInr(r.avgPurchasePrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold">
                          {formatInr(r.avgSellingPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-900 font-bold">
                          {formatInr(r.totalPurchaseCost)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {formatInr(r.grossSalesRevenue)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-extrabold ${
                            rowLoss ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {Number(r.profitLoss) >= 0 ? "+" : ""}
                          {formatInr(r.profitLoss)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              rowLoss
                                ? "bg-rose-100 text-rose-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {r.marginPercent.toFixed(1)}% {r.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
