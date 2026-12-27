"use client";

import React, { useState } from "react";
import { useDseManagement } from "./hooks/useDseManagement";
import { DseScorecardGrid } from "./components/DseScorecardGrid";
import { DseReconciliationTable } from "./components/DseReconciliationTable";
import { CreateDseModal } from "./components/CreateDseModal";
import { StockManagementPanel } from "./components/StockManagementPanel";
import { DseEodCashHandoverPanel } from "./components/DseEodCashHandoverPanel";
import { DseProfileSettlementModal } from "./components/DseProfileSettlementModal";
import { DseExecutive } from "./types/types";
import {
  ResetPasswordModal,
  ResetPasswordTarget,
} from "@/components/ResetPasswordModal";

export function DseManagementFeature() {
  const {
    dses,
    allDses,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    loading,
    error,
    feedback,
    togglingDseId,
    isModalOpen,
    setIsModalOpen,
    handleCreateDse,
    handleUpdateDse,
    handleToggleDseStatus,
    refresh,
  } = useDseManagement();

  const [resetTarget, setResetTarget] = useState<ResetPasswordTarget | null>(
    null,
  );
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [profileTarget, setProfileTarget] = useState<{
    dse: DseExecutive;
    tab: "RETURN" | "MONEY" | "HISTORY";
  } | null>(null);
  const [panelRefreshKey, setPanelRefreshKey] = useState(0);
  const [editingDse, setEditingDse] = useState<DseExecutive | null>(null);

  const activeCount = allDses.filter((d) => d.isActive !== false).length;
  const inactiveCount = allDses.length - activeCount;

  const handleSettlementCompleted = () => {
    setPanelRefreshKey((k) => k + 1);
    refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs font-mono text-indigo-600 font-semibold">
            /dse-management
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
            DSE Management, Vehicle Stock Allocation &amp; Cash/UPI Audit
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Open any DSE profile below to view their full record, take EOD stock returns (with live mismatch warnings), collect cash/UPI, or deactivate an account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs shrink-0"
        >
          + Create DSE Account
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}
      {(feedback || resetMessage) && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{resetMessage || feedback}</span>
          {resetMessage && (
            <button
              type="button"
              onClick={() => setResetMessage(null)}
              className="text-emerald-700 font-bold"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* User-friendly DSE Profiles & Quick Settlement Section */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { key: "ALL", label: `All DSEs (${allDses.length})` },
                { key: "ACTIVE", label: `Active (${activeCount})` },
                { key: "INACTIVE", label: `Deactivated (${inactiveCount})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  statusFilter === pill.key
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search DSE by name, phone, or beat..."
            className="w-full sm:w-72 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium"
          />
        </div>

        {loading ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-500">
            Loading DSE executives and collection scorecards...
          </div>
        ) : (
          <DseScorecardGrid
            dses={dses}
            togglingDseId={togglingDseId}
            onOpenProfile={(dse, tab = "RETURN") =>
              setProfileTarget({ dse, tab })
            }
            onEditDse={(dse) => {
              setEditingDse(dse);
              setIsModalOpen(true);
            }}
            onToggleStatus={handleToggleDseStatus}
            onResetPassword={(dse) =>
              setResetTarget({
                id: dse.id,
                name: dse.name,
                phone: dse.phone,
                role: "DSE",
              })
            }
          />
        )}
      </div>

      {/* Live Amul Godown Stock, DSE Vehicle Allocation & End-of-Day Return Panel */}
      <StockManagementPanel key={`stock-${panelRefreshKey}`} />

      {/* End-of-Day DSE Cash & UPI Money Handover to Admin */}
      <DseEodCashHandoverPanel key={`cash-${panelRefreshKey}`} />

      {!loading && <DseReconciliationTable dses={dses} />}

      <DseProfileSettlementModal
        dse={profileTarget?.dse || null}
        initialTab={profileTarget?.tab || "RETURN"}
        onClose={() => setProfileTarget(null)}
        onActionCompleted={handleSettlementCompleted}
        onToggleStatus={handleToggleDseStatus}
        onResetPassword={(dse) =>
          setResetTarget({
            id: dse.id,
            name: dse.name,
            phone: dse.phone,
            role: "DSE",
          })
        }
      />

      <CreateDseModal
        isOpen={isModalOpen}
        editingDse={editingDse}
        onClose={() => {
          setIsModalOpen(false);
          setEditingDse(null);
        }}
        onCreate={(data) => handleCreateDse({ ...data, role: "DSE" })}
        onSubmit={(data) => handleCreateDse({ ...data, role: "DSE" })}
        onUpdate={async (dseId, data) => {
          await handleUpdateDse(dseId, data);
          setPanelRefreshKey((k) => k + 1);
        }}
      />

      <ResetPasswordModal
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onSuccess={(msg) => setResetMessage(msg)}
      />
    </div>
  );
}

export default DseManagementFeature;
