"use client";

import React, { useState, useEffect, useCallback } from "react";
import { apiRequest } from "@/lib/api";
import { formatInr, downloadCsv } from "@/lib/export-utils";

interface DseSettlementRow {
  dseId: string;
  dseName: string;
  dsePhone: string;
  beat?: string | null;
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

interface RecentHandoverRow {
  id: string;
  dseId: string;
  dseName: string;
  dsePhone: string;
  handoverDate: string;
  handedOverCash: string;
  handedOverUpi: string;
  handedOverTotal: string;
  shortageAmount: string;
  referenceNo?: string | null;
  notes?: string | null;
  receivedByName: string;
  createdAt: string;
}

interface EodCashResponse {
  date: string;
  totals: {
    collectedCash: string;
    collectedUpi: string;
    collectedTotal: string;
    handedOverCash: string;
    handedOverUpi: string;
    handedOverTotal: string;
    pendingCash: string;
    pendingUpi: string;
    pendingTotal: string;
  };
  dseSettlements: DseSettlementRow[];
  recentHandovers: RecentHandoverRow[];
}

export function DseEodCashHandoverPanel() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<EodCashResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedDseId, setSelectedDseId] = useState<string>("");
  const [handedOverCash, setHandedOverCash] = useState<string>("");
  const [handedOverUpi, setHandedOverUpi] = useState<string>("");
  const [referenceNo, setReferenceNo] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const loadEodCash = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<EodCashResponse>(
        `/stock/eod-cash?date=${encodeURIComponent(date)}`,
      );
      setData(res);
      if (!selectedDseId && res.dseSettlements?.[0]?.dseId) {
        setSelectedDseId(res.dseSettlements[0].dseId);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load EOD DSE money handover summary.",
      );
    } finally {
      setLoading(false);
    }
  }, [date, selectedDseId]);

  useEffect(() => {
    loadEodCash();
  }, [loadEodCash]);

  const prefillForDse = (row: DseSettlementRow) => {
    setSelectedDseId(row.dseId);
    const remCash = Math.max(0, Number(row.pendingCash));
    const remUpi = Math.max(0, Number(row.pendingUpi));
    setHandedOverCash(remCash > 0 ? remCash.toFixed(2) : "");
    setHandedOverUpi(remUpi > 0 ? remUpi.toFixed(2) : "");
    setReferenceNo("");
    setNotes("");
    setError(null);
    setFeedback(null);
  };

  const handleRecordHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDseId) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      await apiRequest("/stock/eod-cash", {
        method: "POST",
        body: JSON.stringify({
          dseId: selectedDseId,
          handoverDate: date,
          handedOverCash: handedOverCash || "0",
          handedOverUpi: handedOverUpi || "0",
          referenceNo: referenceNo.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      setFeedback("EOD DSE money handover recorded and reconciled!");
      setHandedOverCash("");
      setHandedOverUpi("");
      setReferenceNo("");
      setNotes("");
      await loadEodCash();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to record EOD cash handover.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsv(
      `dse_eod_money_handover_${data.date}.csv`,
      [
        "Date",
        "DSE Name",
        "Phone",
        "Collected Cash (INR)",
        "Collected UPI (INR)",
        "Handed Over Cash (INR)",
        "Handed Over UPI (INR)",
        "Pending Cash (INR)",
        "Pending UPI (INR)",
        "Total Pending (INR)",
        "Status",
      ],
      data.dseSettlements.map((r) => [
        data.date,
        r.dseName,
        r.dsePhone,
        r.collectedCash,
        r.collectedUpi,
        r.handedOverCash,
        r.handedOverUpi,
        r.pendingCash,
        r.pendingUpi,
        r.pendingTotal,
        r.status,
      ]),
    );
  };

  const statusBadgeClass = (status: DseSettlementRow["status"]) => {
    switch (status) {
      case "SETTLED":
        return "bg-emerald-100 text-emerald-800";
      case "PARTIAL":
        return "bg-amber-100 text-amber-800";
      case "PENDING":
        return "bg-rose-100 text-rose-800";
      case "EXCESS":
        return "bg-indigo-100 text-indigo-800";
      default:
        return "bg-slate-100 text-slate-600";
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
            End-of-Day Cash &amp; UPI Settlement
          </span>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            DSE End-of-Day Money Handover to Admin
          </h2>
          <p className="text-xs text-slate-500">
            Track physical cash and UPI collections handed over by each DSE at
            end of day against their recorded field collections.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-mono font-semibold"
          />
          <button
            type="button"
            onClick={loadEodCash}
            className="px-3 py-1.5 rounded-xl border border-slate-300 font-semibold hover:bg-slate-100"
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {feedback}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="text-[10.5px] font-bold uppercase text-slate-500">
              Total Collected by DSEs ({data.date})
            </div>
            <div className="text-lg font-mono font-extrabold text-slate-900 dark:text-white mt-0.5">
              {formatInr(data.totals.collectedTotal)}
            </div>
            <div className="text-[11px] text-slate-500">
              Cash {formatInr(data.totals.collectedCash)} • UPI{" "}
              {formatInr(data.totals.collectedUpi)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[10.5px] font-bold uppercase text-emerald-700">
              Total Received by Admin
            </div>
            <div className="text-lg font-mono font-extrabold text-emerald-800 mt-0.5">
              {formatInr(data.totals.handedOverTotal)}
            </div>
            <div className="text-[11px] text-emerald-700">
              Cash {formatInr(data.totals.handedOverCash)} • UPI{" "}
              {formatInr(data.totals.handedOverUpi)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-[10.5px] font-bold uppercase text-rose-700">
              Pending / Shortage Balance
            </div>
            <div className="text-lg font-mono font-extrabold text-rose-700 mt-0.5">
              {formatInr(data.totals.pendingTotal)}
            </div>
            <div className="text-[11px] text-rose-600">
              Cash {formatInr(data.totals.pendingCash)} • UPI{" "}
              {formatInr(data.totals.pendingUpi)}
            </div>
          </div>
        </div>
      )}

      {/* Record Handover Form */}
      <form
        onSubmit={handleRecordHandover}
        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
      >
        <div className="font-bold text-slate-800 dark:text-slate-100">
          Record Money Received from DSE ({date})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block font-semibold mb-1">DSE Executive</label>
            <select
              required
              value={selectedDseId}
              onChange={(e) => setSelectedDseId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
            >
              {(data?.dseSettlements || []).map((d) => (
                <option key={d.dseId} value={d.dseId}>
                  {d.dseName} ({d.dsePhone})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">
              Cash Handed Over (₹)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={handedOverCash}
              onChange={(e) => setHandedOverCash(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">
              UPI Settled / Verified (₹)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={handedOverUpi}
              onChange={(e) => setHandedOverUpi(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">
              Receipt / Ref No.
            </label>
            <input
              type="text"
              placeholder="Optional ref #"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <input
              type="text"
              placeholder="e.g. Evening cash count OK"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !selectedDseId}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold"
          >
            {submitting
              ? "Recording Handover..."
              : "Confirm & Record EOD Money Handover"}
          </button>
        </div>
      </form>

      {/* Per-DSE Settlement Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 text-slate-500 uppercase">
              <th className="py-2.5 px-3">DSE Name</th>
              <th className="py-2.5 px-3 text-right">Collected Cash / UPI</th>
              <th className="py-2.5 px-3 text-right">Handed Over Cash / UPI</th>
              <th className="py-2.5 px-3 text-right">Pending / Shortage</th>
              <th className="py-2.5 px-3 text-center">Status</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && !data ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  Loading DSE EOD cash reconciliation...
                </td>
              </tr>
            ) : (
              (data?.dseSettlements || []).map((row) => (
                <tr key={row.dseId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {row.dseName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {row.dsePhone}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {formatInr(row.collectedTotal)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      C: {formatInr(row.collectedCash)} | U:{" "}
                      {formatInr(row.collectedUpi)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    <div className="font-bold text-emerald-700">
                      {formatInr(row.handedOverTotal)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      C: {formatInr(row.handedOverCash)} | U:{" "}
                      {formatInr(row.handedOverUpi)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-extrabold">
                    <span
                      className={
                        Number(row.pendingTotal) > 0
                          ? "text-rose-600"
                          : "text-emerald-600"
                      }
                    >
                      {formatInr(row.pendingTotal)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${statusBadgeClass(row.status)}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => prefillForDse(row)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold"
                    >
                      Collect / Fill
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Recent Handover History */}
      {data && data.recentHandovers.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recent EOD Handover Receipts
          </h3>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">DSE</th>
                  <th className="py-2 px-3 text-right">Cash (₹)</th>
                  <th className="py-2 px-3 text-right">UPI (₹)</th>
                  <th className="py-2 px-3 text-right">Total (₹)</th>
                  <th className="py-2 px-3">Ref / Notes</th>
                  <th className="py-2 px-3">Received By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentHandovers.slice(0, 12).map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 px-3 font-mono">{h.handoverDate}</td>
                    <td className="py-2 px-3 font-bold">{h.dseName}</td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-700 font-bold">
                      {formatInr(h.handedOverCash)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-indigo-700 font-bold">
                      {formatInr(h.handedOverUpi)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold">
                      {formatInr(h.handedOverTotal)}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      <span className="font-mono text-[10.5px] font-bold">
                        {h.referenceNo || "—"}
                      </span>
                      {h.notes ? ` • ${h.notes}` : ""}
                    </td>
                    <td className="py-2 px-3 text-slate-500">
                      {h.receivedByName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
