"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { apiRequest } from "@/lib/api";
import { formatInr } from "@/lib/export-utils";
import { dseManagementService } from "../services/dse-management.service";
import { DseExecutive, DseProfileResponse } from "../types/types";

interface DseProfileSettlementModalProps {
  dse: DseExecutive | null;
  initialTab?: "RETURN" | "MONEY" | "HISTORY";
  onClose: () => void;
  onActionCompleted: () => void;
  onResetPassword?: (dse: DseExecutive) => void;
  onToggleStatus?: (dse: DseExecutive) => Promise<void> | void;
}

function formatUnitsCrates(units: number, upc: number, unitType: string): string {
  const safeUpc = Math.max(1, upc);
  const abs = Math.abs(units);
  const crates = Math.floor(abs / safeUpc);
  const loose = abs % safeUpc;
  const sign = units < 0 ? "-" : "";
  if (crates > 0 && loose > 0) {
    return `${sign}${crates} cr + ${loose} ${unitType} (${units})`;
  }
  if (crates > 0) {
    return `${sign}${crates} cr (${units} ${unitType})`;
  }
  return `${sign}${loose} ${unitType}`;
}

export function DseProfileSettlementModal({
  dse,
  initialTab = "RETURN",
  onClose,
  onActionCompleted,
  onResetPassword,
  onToggleStatus,
}: DseProfileSettlementModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayIso);
  const [activeTab, setActiveTab] = useState<"RETURN" | "MONEY" | "HISTORY">(
    initialTab,
  );
  const [profile, setProfile] = useState<DseProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Stock Return Form State
  const [returnCratesMap, setReturnCratesMap] = useState<Record<string, string>>(
    {},
  );
  const [returnLooseMap, setReturnLooseMap] = useState<Record<string, string>>(
    {},
  );
  const [clearRemainingOnMismatch, setClearRemainingOnMismatch] =
    useState(false);
  const [returnNotes, setReturnNotes] = useState("");
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Money Handover Form State
  const [cashInput, setCashInput] = useState("");
  const [upiInput, setUpiInput] = useState("");
  const [refNoInput, setRefNoInput] = useState("");
  const [moneyNotes, setMoneyNotes] = useState("");
  const [submittingMoney, setSubmittingMoney] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, dse?.id]);

  const loadProfile = useCallback(async () => {
    if (!dse) return;
    setLoading(true);
    setError(null);
    try {
      const data = await dseManagementService.getDseProfile(dse.id, date);
      setProfile(data);

      // Initialize return inputs to expected return values so user can edit any mismatch directly
      const nextCrates: Record<string, string> = {};
      const nextLoose: Record<string, string> = {};
      for (const row of data.stockReconciliation) {
        if (row.expectedReturnQty > 0) {
          nextCrates[row.productId] = String(row.expectedCrates);
          nextLoose[row.productId] = String(row.expectedLoose);
        } else {
          nextCrates[row.productId] = "0";
          nextLoose[row.productId] = "0";
        }
      }
      setReturnCratesMap(nextCrates);
      setReturnLooseMap(nextLoose);

      // Prefill pending cash/UPI if positive
      const pCash = parseFloat(data.moneyReconciliation.pendingCash || "0");
      const pUpi = parseFloat(data.moneyReconciliation.pendingUpi || "0");
      setCashInput(pCash > 0 ? pCash.toFixed(2) : "");
      setUpiInput(pUpi > 0 ? pUpi.toFixed(2) : "");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load DSE profile.",
      );
    } finally {
      setLoading(false);
    }
  }, [dse, date]);

  useEffect(() => {
    if (dse) {
      loadProfile();
    }
  }, [dse, loadProfile]);

  const returnableRows = useMemo(
    () =>
      (profile?.stockReconciliation || []).filter(
        (r) =>
          r.expectedReturnQty > 0 ||
          r.allocatedTodayQty > 0 ||
          r.soldTodayQty > 0 ||
          r.returnedTodayQty > 0,
      ),
    [profile],
  );

  // Live mismatch computation across all products with expected return > 0 or entered qty > 0
  const liveStockMismatches = useMemo(() => {
    const list: Array<{
      productId: string;
      productName: string;
      unitType: string;
      unitsPerCrate: number;
      expectedQty: number;
      returningQty: number;
      diffQty: number; // positive = shortage, negative = excess
    }> = [];

    for (const row of returnableRows) {
      const cr = Math.max(0, parseInt(returnCratesMap[row.productId] || "0", 10) || 0);
      const lo = Math.max(0, parseInt(returnLooseMap[row.productId] || "0", 10) || 0);
      const returningQty = cr * row.unitsPerCrate + lo;
      if (row.expectedReturnQty === 0 && returningQty === 0) continue;
      const diffQty = row.expectedReturnQty - returningQty;
      if (diffQty !== 0) {
        list.push({
          productId: row.productId,
          productName: row.productName,
          unitType: row.unitType,
          unitsPerCrate: row.unitsPerCrate,
          expectedQty: row.expectedReturnQty,
          returningQty,
          diffQty,
        });
      }
    }
    return list;
  }, [returnableRows, returnCratesMap, returnLooseMap]);

  const liveMoneyMismatch = useMemo(() => {
    if (!profile) return null;
    const pendingTotal = parseFloat(profile.moneyReconciliation.pendingTotal || "0");
    const enteredCash = parseFloat(cashInput || "0") || 0;
    const enteredUpi = parseFloat(upiInput || "0") || 0;
    const enteredTotal = enteredCash + enteredUpi;
    if (enteredTotal <= 0 && pendingTotal <= 0) return null;
    const diff = Number((pendingTotal - enteredTotal).toFixed(2));
    if (Math.abs(diff) < 0.01) return null;
    return { pendingTotal, enteredTotal, diff };
  }, [profile, cashInput, upiInput]);

  if (!dse) return null;

  const isActive = profile ? profile.dse.isActive : dse.isActive !== false;

  const handleFillExpectedStock = () => {
    const nextCrates: Record<string, string> = {};
    const nextLoose: Record<string, string> = {};
    for (const row of returnableRows) {
      nextCrates[row.productId] = String(row.expectedCrates);
      nextLoose[row.productId] = String(row.expectedLoose);
    }
    setReturnCratesMap(nextCrates);
    setReturnLooseMap(nextLoose);
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const items = returnableRows
      .filter((row) => {
        const cr = Math.max(0, parseInt(returnCratesMap[row.productId] || "0", 10) || 0);
        const lo = Math.max(0, parseInt(returnLooseMap[row.productId] || "0", 10) || 0);
        return row.expectedReturnQty > 0 || cr > 0 || lo > 0;
      })
      .map((row) => {
        const cr = Math.max(0, parseInt(returnCratesMap[row.productId] || "0", 10) || 0);
        const lo = Math.max(0, parseInt(returnLooseMap[row.productId] || "0", 10) || 0);
        const returningQty = cr * row.unitsPerCrate + lo;
        return {
          productId: row.productId,
          cratesQty: cr,
          looseQty: lo,
          recordZeroReturn: returningQty === 0 && row.expectedReturnQty > 0,
        };
      });

    if (items.length === 0) {
      setError("No expected or entered stock items to return for this DSE.");
      return;
    }

    setSubmittingReturn(true);
    try {
      const res = await apiRequest<{
        success: boolean;
        hasMismatch?: boolean;
        mismatchCount?: number;
      }>("/stock/return", {
        method: "POST",
        body: JSON.stringify({
          dseId: dse.id,
          returnDate: date,
          returnAllRemaining: false,
          clearRemainingOnMismatch,
          items,
          notes:
            returnNotes.trim() ||
            (liveStockMismatches.length > 0
              ? `EOD return recorded with ${liveStockMismatches.length} mismatch warning(s)`
              : "EOD stock return verified"),
        }),
      });

      setReturnNotes("");
      setFeedback(
        res.hasMismatch
          ? `EOD Stock Return recorded with ${res.mismatchCount || liveStockMismatches.length} mismatch(es) logged in audit history.`
          : "EOD Stock Return recorded — all quantities matched expected balance.",
      );
      await loadProfile();
      onActionCompleted();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to record EOD stock return.",
      );
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleSubmitMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const cash = parseFloat(cashInput || "0") || 0;
    const upi = parseFloat(upiInput || "0") || 0;
    if (cash + upi <= 0) {
      setError("Enter a Cash or UPI amount greater than ₹0.");
      return;
    }

    setSubmittingMoney(true);
    try {
      await apiRequest("/stock/eod-cash", {
        method: "POST",
        body: JSON.stringify({
          dseId: dse.id,
          handoverDate: date,
          handedOverCash: cash,
          handedOverUpi: upi,
          referenceNo: refNoInput.trim() || undefined,
          notes: moneyNotes.trim() || undefined,
        }),
      });

      setRefNoInput("");
      setMoneyNotes("");
      setFeedback(
        `Recorded ${formatInr(cash + upi)} (Cash ${formatInr(cash)} + UPI ${formatInr(upi)}) from ${dse.name}.`,
      );
      await loadProfile();
      onActionCompleted();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to record money handover.",
      );
    } finally {
      setSubmittingMoney(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Profile Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/40">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                  isActive
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {isActive ? "ACTIVE DSE" : "DEACTIVATED"}
              </span>
              <span className="text-xs font-mono text-slate-500">
                {dse.phone} • {dse.address || "Assigned Beat"}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {dse.name} — Profile &amp; EOD Settlement
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            />
            {onToggleStatus && (
              <button
                type="button"
                onClick={async () => {
                  await onToggleStatus({ ...dse, isActive });
                  await loadProfile();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  isActive
                    ? "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                    : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                }`}
              >
                {isActive ? "Deactivate DSE" : "Reactivate DSE"}
              </button>
            )}
            {onResetPassword && (
              <button
                type="button"
                onClick={() => onResetPassword(dse)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Reset Password
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-extrabold"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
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

          {loading && !profile ? (
            <div className="p-8 text-center text-xs font-semibold text-slate-500">
              Loading full DSE record for {dse.name}...
            </div>
          ) : profile ? (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] font-bold uppercase text-amber-800">
                    Vehicle Stock To Return
                  </div>
                  <div className="text-lg font-extrabold font-mono text-amber-900 mt-0.5">
                    {profile.mismatchSummary.totalExpectedReturnUnits} units
                  </div>
                  <div className="text-[11px] text-amber-700">
                    Across {profile.stockReconciliation.filter((r) => r.expectedReturnQty > 0).length} SKU(s)
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    profile.mismatchSummary.totalMismatchEventsToday > 0 ||
                    profile.mismatchSummary.totalLifetimeMismatchEvents > 0
                      ? "bg-rose-50 border-rose-200"
                      : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-rose-700">
                    Stock Return Mismatches
                  </div>
                  <div className="text-lg font-extrabold font-mono text-rose-800 mt-0.5">
                    {profile.mismatchSummary.totalMismatchEventsToday} today
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {profile.mismatchSummary.totalMismatchUnitsToday !== 0
                      ? `${profile.mismatchSummary.totalMismatchUnitsToday > 0 ? `${profile.mismatchSummary.totalMismatchUnitsToday} units short` : `${Math.abs(profile.mismatchSummary.totalMismatchUnitsToday)} units excess`}`
                      : `${profile.mismatchSummary.totalLifetimeMismatchEvents} total in log`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Money Collected ({date})
                  </div>
                  <div className="text-lg font-extrabold font-mono text-emerald-800 mt-0.5">
                    {formatInr(profile.moneyReconciliation.collectedTotal)}
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    Cash {formatInr(profile.moneyReconciliation.collectedCash)} • UPI{" "}
                    {formatInr(profile.moneyReconciliation.collectedUpi)}
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    parseFloat(profile.moneyReconciliation.pendingTotal) > 0
                      ? "bg-rose-50 border-rose-200"
                      : "bg-indigo-50 border-indigo-200"
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    Pending Money To Admin
                  </div>
                  <div
                    className={`text-lg font-extrabold font-mono mt-0.5 ${
                      parseFloat(profile.moneyReconciliation.pendingTotal) > 0
                        ? "text-rose-700"
                        : "text-indigo-800"
                    }`}
                  >
                    {formatInr(profile.moneyReconciliation.pendingTotal)}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Given: {formatInr(profile.moneyReconciliation.handedOverTotal)} (
                    {profile.moneyReconciliation.status})
                  </div>
                </div>
              </div>

              {/* Action Tabs */}
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("RETURN")}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    activeTab === "RETURN"
                      ? "bg-amber-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  1. Return Stock (Mismatch Check)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("MONEY")}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    activeTab === "MONEY"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  2. Take Money (Cash &amp; UPI)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("HISTORY")}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    activeTab === "HISTORY"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  3. Full Record &amp; Mismatch History ({profile.returnLogs.length})
                </button>
              </div>

              {/* TAB 1: RETURN STOCK WITH MISMATCH WARNING */}
              {activeTab === "RETURN" && (
                <form onSubmit={handleSubmitReturn} className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      Compare <strong>Allocated − Sold = Expected Return</strong> against actual crates/units returned. Mismatches show a warning and are logged permanently without blocking submission.
                    </div>
                    <button
                      type="button"
                      onClick={handleFillExpectedStock}
                      className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold shrink-0"
                    >
                      Auto-Fill Exact Expected
                    </button>
                  </div>

                  {/* Live Mismatch Warning Banner */}
                  {liveStockMismatches.length > 0 && (
                    <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-400 text-amber-950 space-y-2">
                      <div className="flex items-center gap-2 font-extrabold text-xs uppercase tracking-wide text-amber-900">
                        <span>⚠️ Return Mismatch Warning ({liveStockMismatches.length} SKU)</span>
                      </div>
                      <p className="text-xs text-amber-900">
                        Actual returning stock does not match the expected balance. You can still submit — every mismatch below will be saved in this DSE&apos;s permanent mismatch record.
                      </p>
                      <ul className="space-y-1 text-xs font-mono">
                        {liveStockMismatches.map((m) => (
                          <li key={m.productId} className="font-bold text-rose-800">
                            • {m.productName}: Expected{" "}
                            {formatUnitsCrates(m.expectedQty, m.unitsPerCrate, m.unitType)} |
                            Returning{" "}
                            {formatUnitsCrates(m.returningQty, m.unitsPerCrate, m.unitType)} →{" "}
                            {m.diffQty > 0
                              ? `SHORTAGE of ${formatUnitsCrates(m.diffQty, m.unitsPerCrate, m.unitType)}`
                              : `EXCESS of ${formatUnitsCrates(Math.abs(m.diffQty), m.unitsPerCrate, m.unitType)}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {returnableRows.length === 0 ? (
                    <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 font-semibold">
                      No vehicle stock or daily dispatch activity found for {dse.name} on {date}.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                            <th className="py-2.5 px-3">Product</th>
                            <th className="py-2.5 px-3 text-right">Allocated</th>
                            <th className="py-2.5 px-3 text-right">Sold</th>
                            <th className="py-2.5 px-3 text-right">Expected Return</th>
                            <th className="py-2.5 px-3 text-right">Returning Crates</th>
                            <th className="py-2.5 px-3 text-right">Returning Loose</th>
                            <th className="py-2.5 px-3 text-right">Status / Diff</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {returnableRows.map((row) => {
                            const cr = Math.max(
                              0,
                              parseInt(returnCratesMap[row.productId] || "0", 10) || 0,
                            );
                            const lo = Math.max(
                              0,
                              parseInt(returnLooseMap[row.productId] || "0", 10) || 0,
                            );
                            const returningQty = cr * row.unitsPerCrate + lo;
                            const diffQty = row.expectedReturnQty - returningQty;
                            const isMismatch =
                              (row.expectedReturnQty > 0 || returningQty > 0) &&
                              diffQty !== 0;

                            return (
                              <tr
                                key={row.productId}
                                className={isMismatch ? "bg-amber-50/70" : ""}
                              >
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {row.productName}
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    {row.skuCode} • {row.unitsPerCrate} {row.unitType}/cr
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                                  {formatUnitsCrates(
                                    row.allocatedTodayQty,
                                    row.unitsPerCrate,
                                    row.unitType,
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                                  {formatUnitsCrates(
                                    row.soldTodayQty,
                                    row.unitsPerCrate,
                                    row.unitType,
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-extrabold text-indigo-700">
                                  {formatUnitsCrates(
                                    row.expectedReturnQty,
                                    row.unitsPerCrate,
                                    row.unitType,
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    value={returnCratesMap[row.productId] ?? "0"}
                                    onChange={(e) =>
                                      setReturnCratesMap((prev) => ({
                                        ...prev,
                                        [row.productId]: e.target.value,
                                      }))
                                    }
                                    className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-right font-mono font-bold bg-white"
                                  />
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    value={returnLooseMap[row.productId] ?? "0"}
                                    onChange={(e) =>
                                      setReturnLooseMap((prev) => ({
                                        ...prev,
                                        [row.productId]: e.target.value,
                                      }))
                                    }
                                    className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-right font-mono font-bold bg-white"
                                  />
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono">
                                  {row.expectedReturnQty === 0 && returningQty === 0 ? (
                                    <span className="text-[11px] text-slate-400">Settled</span>
                                  ) : diffQty === 0 ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                      Matched
                                    </span>
                                  ) : diffQty > 0 ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                                      ⚠️ Short {formatUnitsCrates(diffQty, row.unitsPerCrate, row.unitType)}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900">
                                      ⚠️ Excess {formatUnitsCrates(Math.abs(diffQty), row.unitsPerCrate, row.unitType)}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
                    <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearRemainingOnMismatch}
                        onChange={(e) =>
                          setClearRemainingOnMismatch(e.target.checked)
                        }
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span>
                        <strong>Clear unreturned shortage from vehicle stock</strong>{" "}
                        (sets vehicle balance to 0 while keeping shortage permanently logged)
                      </span>
                    </label>
                    <input
                      type="text"
                      value={returnNotes}
                      onChange={(e) => setReturnNotes(e.target.value)}
                      placeholder="Reason / remarks for return or mismatch (optional)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingReturn || returnableRows.length === 0}
                      className={`px-5 py-2.5 rounded-xl text-white text-xs font-extrabold shadow-xs disabled:opacity-50 ${
                        liveStockMismatches.length > 0
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      {submittingReturn
                        ? "Recording Return..."
                        : liveStockMismatches.length > 0
                          ? `⚠️ Confirm & Record Return (${liveStockMismatches.length} Mismatch Warning)`
                          : "Record EOD Stock Return"}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: TAKE MONEY (CASH & UPI) */}
              {activeTab === "MONEY" && (
                <form onSubmit={handleSubmitMoney} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Expected Cash / UPI Today
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1">
                        Cash: {formatInr(profile.moneyReconciliation.collectedCash)}
                      </div>
                      <div className="font-mono font-bold text-slate-900">
                        UPI: {formatInr(profile.moneyReconciliation.collectedUpi)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[10px] font-bold uppercase text-emerald-700">
                        Already Received Today
                      </div>
                      <div className="font-mono font-bold text-emerald-900 mt-1">
                        Cash: {formatInr(profile.moneyReconciliation.handedOverCash)}
                      </div>
                      <div className="font-mono font-bold text-emerald-900">
                        UPI: {formatInr(profile.moneyReconciliation.handedOverUpi)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="text-[10px] font-bold uppercase text-rose-700">
                        Pending Balance
                      </div>
                      <div className="font-mono font-bold text-rose-900 mt-1">
                        Cash: {formatInr(profile.moneyReconciliation.pendingCash)}
                      </div>
                      <div className="font-mono font-bold text-rose-900">
                        UPI: {formatInr(profile.moneyReconciliation.pendingUpi)}
                      </div>
                    </div>
                  </div>

                  {liveMoneyMismatch && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-400 text-amber-950 text-xs font-semibold">
                      ⚠️ <strong>Cash/UPI Mismatch Warning:</strong> Pending balance is{" "}
                      <span className="font-mono font-extrabold">
                        {formatInr(liveMoneyMismatch.pendingTotal)}
                      </span>
                      , but you entered{" "}
                      <span className="font-mono font-extrabold">
                        {formatInr(liveMoneyMismatch.enteredTotal)}
                      </span>{" "}
                      (
                      {liveMoneyMismatch.diff > 0
                        ? `Shortage of ${formatInr(liveMoneyMismatch.diff)}`
                        : `Excess of ${formatInr(Math.abs(liveMoneyMismatch.diff))}`}
                      ). You can still submit — the difference will be tracked.
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Cash Received (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cashInput}
                        onChange={(e) => setCashInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        UPI Received (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={upiInput}
                        onChange={(e) => setUpiInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Reference / Receipt #
                      </label>
                      <input
                        type="text"
                        value={refNoInput}
                        onChange={(e) => setRefNoInput(e.target.value)}
                        placeholder="Optional ref no"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Remarks / Notes
                      </label>
                      <input
                        type="text"
                        value={moneyNotes}
                        onChange={(e) => setMoneyNotes(e.target.value)}
                        placeholder="Optional note"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const pCash = Math.max(
                          0,
                          parseFloat(profile.moneyReconciliation.pendingCash || "0"),
                        );
                        const pUpi = Math.max(
                          0,
                          parseFloat(profile.moneyReconciliation.pendingUpi || "0"),
                        );
                        setCashInput(pCash > 0 ? pCash.toFixed(2) : "0");
                        setUpiInput(pUpi > 0 ? pUpi.toFixed(2) : "0");
                      }}
                      className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-bold"
                    >
                      Fill Exact Pending
                    </button>

                    <button
                      type="submit"
                      disabled={submittingMoney}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs disabled:opacity-50"
                    >
                      {submittingMoney
                        ? "Recording..."
                        : liveMoneyMismatch
                          ? "⚠️ Confirm & Record Money (Mismatch Tracked)"
                          : "Record Money Received from DSE"}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 3: FULL RECORD & MISMATCH HISTORY */}
              {activeTab === "HISTORY" && (
                <div className="space-y-5">
                  {/* Stock Return & Mismatch Audit Log */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      Stock Return &amp; Mismatch Audit Log
                    </h3>
                    {profile.returnLogs.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        No stock returns logged yet for {dse.name}.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                              <th className="py-2 px-3">Date</th>
                              <th className="py-2 px-3">Product</th>
                              <th className="py-2 px-3 text-right">Issued</th>
                              <th className="py-2 px-3 text-right">Sold</th>
                              <th className="py-2 px-3 text-right">Expected</th>
                              <th className="py-2 px-3 text-right">Returned</th>
                              <th className="py-2 px-3 text-right">Mismatch</th>
                              <th className="py-2 px-3">Notes / By</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {profile.returnLogs.map((log) => (
                              <tr
                                key={log.id}
                                className={log.isMismatch ? "bg-rose-50/60" : ""}
                              >
                                <td className="py-2 px-3 font-mono text-[11px]">
                                  {log.returnDate}
                                </td>
                                <td className="py-2 px-3 font-bold">
                                  {log.productName}
                                </td>
                                <td className="py-2 px-3 text-right font-mono">
                                  {formatUnitsCrates(
                                    log.issuedQty,
                                    log.unitsPerCrate,
                                    log.unitType,
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-emerald-700">
                                  {formatUnitsCrates(
                                    log.soldQty,
                                    log.unitsPerCrate,
                                    log.unitType,
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono">
                                  {formatUnitsCrates(
                                    log.expectedReturnQty,
                                    log.unitsPerCrate,
                                    log.unitType,
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold">
                                  {formatUnitsCrates(
                                    log.actualReturnedQty,
                                    log.unitsPerCrate,
                                    log.unitType,
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono">
                                  {log.isMismatch ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                                      {log.mismatchQty > 0
                                        ? `SHORT ${formatUnitsCrates(log.mismatchQty, log.unitsPerCrate, log.unitType)}`
                                        : `EXCESS ${formatUnitsCrates(Math.abs(log.mismatchQty), log.unitsPerCrate, log.unitType)}`}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                      Matched
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-[11px] text-slate-600">
                                  <div>{log.notes || "—"}</div>
                                  <div className="text-[10px] text-slate-400">
                                    By {log.recordedByName}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Money Handover Receipts */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      Recent Money Handover Receipts
                    </h3>
                    {profile.recentHandovers.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        No money handovers recorded yet for {dse.name}.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                              <th className="py-2 px-3">Date</th>
                              <th className="py-2 px-3 text-right">Cash</th>
                              <th className="py-2 px-3 text-right">UPI</th>
                              <th className="py-2 px-3 text-right">Total Given</th>
                              <th className="py-2 px-3 text-right">Shortage</th>
                              <th className="py-2 px-3">Ref / Received By</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {profile.recentHandovers.map((h) => {
                              const short = parseFloat(h.shortageAmount || "0");
                              return (
                                <tr
                                  key={h.id}
                                  className={short > 0 ? "bg-amber-50/50" : ""}
                                >
                                  <td className="py-2 px-3 font-mono">
                                    {h.handoverDate}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {formatInr(h.handedOverCash)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {formatInr(h.handedOverUpi)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                                    {formatInr(h.handedOverTotal)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold">
                                    {short > 0 ? (
                                      <span className="text-rose-700">
                                        {formatInr(short)}
                                      </span>
                                    ) : (
                                      <span className="text-emerald-700">₹0.00</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-[11px] text-slate-600">
                                    <span className="font-mono">{h.referenceNo || "—"}</span>{" "}
                                    • {h.receivedByName}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Recent Retailer Orders */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      Recent Invoices Billed by {dse.name}
                    </h3>
                    {profile.recentOrders.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        No retailer orders recorded yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                              <th className="py-2 px-3">Invoice</th>
                              <th className="py-2 px-3">Retailer</th>
                              <th className="py-2 px-3 text-right">Bill</th>
                              <th className="py-2 px-3 text-right">Cash</th>
                              <th className="py-2 px-3 text-right">UPI</th>
                              <th className="py-2 px-3 text-right">Closing Due</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {profile.recentOrders.map((o) => (
                              <tr key={o.id}>
                                <td className="py-2 px-3 font-mono font-bold">
                                  {o.invoiceNumber}
                                </td>
                                <td className="py-2 px-3">
                                  {o.retailerName}{" "}
                                  <span className="text-[10px] text-slate-400">
                                    ({o.deliveryDate})
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold">
                                  {formatInr(o.subtotal)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-emerald-700">
                                  {formatInr(o.paidCash)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-indigo-700">
                                  {formatInr(o.paidUpi)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-rose-700">
                                  {formatInr(o.closingDue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
