"use client";

import React, { useState } from "react";
import { API_BASE_URL } from "@/lib/api";

export function TaxReportExportCard() {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = `${today.slice(0, 8)}01`;

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [billType, setBillType] = useState<"ALL" | "GST" | "NON_GST">("ALL");
  const [channel, setChannel] = useState<"ALL" | "B2B" | "B2C">("ALL");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleDownloadCsv = async () => {
    setDownloading(true);
    setError(null);
    setSuccess(null);

    try {
      const params = new URLSearchParams({
        format: "csv",
        billType,
        channel,
      });
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const token =
        typeof window !== "undefined"
          ? window.localStorage.getItem("amul_access_token")
          : null;

      const res = await fetch(
        `${API_BASE_URL}/analytics/tax-report?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        let msg = `Failed to download tax CSV (HTTP ${res.status}).`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.error?.message) msg = parsed.error.message;
          else if (parsed?.message) msg = parsed.message;
        } catch {
          // ignore non-json error body
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `amul_tax_report_${billType.toLowerCase()}_${fromDate || "all"}_to_${toDate || "all"}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setSuccess("Tax filing CSV downloaded successfully.");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Unable to export tax report CSV.",
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
            GST &amp; Tax Filing Export
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Download Tax Report CSV
          </h3>
          <p className="text-xs text-slate-500">
            Export B2B &amp; B2C invoices with Taxable Value, GST Rate, CGST,
            SGST, Total GST, UPI/Cash split, and Closing Due.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            From Date
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            To Date
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Bill Type
          </label>
          <select
            value={billType}
            onChange={(e) =>
              setBillType(e.target.value as "ALL" | "GST" | "NON_GST")
            }
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">All Bills (GST + Non-GST)</option>
            <option value="GST">GST Bills Only</option>
            <option value="NON_GST">Non-GST Bills Only</option>
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Channel
          </label>
          <select
            value={channel}
            onChange={(e) =>
              setChannel(e.target.value as "ALL" | "B2B" | "B2C")
            }
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">All (B2B + B2C)</option>
            <option value="B2B">B2B Retailers Only</option>
            <option value="B2C">B2C Customers Only</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={downloading}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold shadow-xs transition-colors"
        >
          {downloading ? "Generating CSV..." : "Download Tax CSV"}
        </button>
      </div>
    </div>
  );
}
