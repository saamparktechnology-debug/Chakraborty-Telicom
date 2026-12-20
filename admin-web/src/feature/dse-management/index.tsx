"use client";

import React, { useState } from "react";
import { useDseManagement } from "./hooks/useDseManagement";
import { DseScorecardGrid } from "./components/DseScorecardGrid";
import { DseReconciliationTable } from "./components/DseReconciliationTable";
import { CreateDseModal } from "./components/CreateDseModal";
import { StockManagementPanel } from "./components/StockManagementPanel";
import { DseEodCashHandoverPanel } from "./components/DseEodCashHandoverPanel";
import {
  ResetPasswordModal,
  ResetPasswordTarget,
} from "@/components/ResetPasswordModal";

export function DseManagementFeature() {
  const {
    dses,
    loading,
    error,
    feedback,
    isModalOpen,
    setIsModalOpen,
    handleCreateDse,
  } = useDseManagement();

  const [resetTarget, setResetTarget] = useState<ResetPasswordTarget | null>(
    null,
  );
  const [resetMessage, setResetMessage] = useState<string | null>(null);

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
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs"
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

      {/* Live Amul Godown Stock, DSE Vehicle Allocation & End-of-Day Return Panel */}
      <StockManagementPanel />

      {/* End-of-Day DSE Cash & UPI Money Handover to Admin */}
      <DseEodCashHandoverPanel />

      {loading ? (
        <div className="p-6 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-500">
          Loading DSE executives and collection scorecards...
        </div>
      ) : (
        <>
          <DseScorecardGrid
            dses={dses}
            onResetPassword={(dse) =>
              setResetTarget({
                id: dse.id,
                name: dse.name,
                phone: dse.phone,
                role: "DSE",
              })
            }
          />
          <DseReconciliationTable dses={dses} />
        </>
      )}

      <CreateDseModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreate={(data) => handleCreateDse({ ...data, role: "DSE" })}
        onSubmit={(data) => handleCreateDse({ ...data, role: "DSE" })}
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
