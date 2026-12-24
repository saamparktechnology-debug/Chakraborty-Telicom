'use client';

import React from 'react';
import { DseExecutive } from '../types/types';
import { formatInr } from '@/lib/export-utils';

export function DseScorecardGrid({
  dses,
  togglingDseId,
  onOpenProfile,
  onEditDse,
  onToggleStatus,
  onResetPassword,
}: {
  dses: DseExecutive[];
  togglingDseId?: string | null;
  onOpenProfile?: (dse: DseExecutive, tab?: 'RETURN' | 'MONEY' | 'HISTORY') => void;
  onEditDse?: (dse: DseExecutive) => void;
  onToggleStatus?: (dse: DseExecutive) => void;
  onResetPassword?: (dse: DseExecutive) => void;
}) {
  if (dses.length === 0) {
    return (
      <div className="p-6 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-500 text-center">
        No DSE executives match the selected filter.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {dses.map((dse) => {
        const isActive = dse.isActive !== false;
        const isToggling = togglingDseId === dse.id;
        const totalCollected =
          parseFloat(dse.todayCashCollected || '0') + parseFloat(dse.todayUpiCollected || '0');
        return (
          <div
            key={dse.id}
            className={`p-5 rounded-2xl border shadow-xs space-y-4 transition-colors ${
              isActive
                ? 'bg-white border-slate-200'
                : 'bg-slate-50 border-rose-200/80 opacity-85'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                    FIELD SALES EXECUTIVE (DSE)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {isActive ? 'ACTIVE' : 'DEACTIVATED'}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                    {dse.dseConnectionType === 'HOME'
                      ? `Home (₹${dse.homeConnectionRate || '0'})`
                      : dse.dseConnectionType === 'RETAIL'
                        ? `Retail (₹${dse.retailConnectionRate || '0'})`
                        : `Both (H:₹${dse.homeConnectionRate || '0'} / R:₹${dse.retailConnectionRate || '0'})`}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                    {dse.productCategoryScope === 'DAIRY'
                      ? 'Dairy Only'
                      : dse.productCategoryScope === 'BEVERAGES'
                        ? 'Beverages Only'
                        : 'Dairy + Beverages'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">{dse.name}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {dse.phone} • {dse.address || 'Howrah Beat'}
                </p>
              </div>
              <div className="text-right text-xs">
                <div className="text-slate-400">Assigned Route</div>
                <div className="font-bold text-slate-800">
                  {dse.assignedRetailers} Retailers • {dse.assignedCustomers} Customers
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                <div className="text-[10px] font-semibold uppercase text-emerald-700">
                  Cash-in-Hand
                </div>
                <div className="font-mono font-extrabold text-sm text-emerald-700 mt-0.5">
                  {formatInr(dse.todayCashCollected)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100">
                <div className="text-[10px] font-semibold uppercase text-indigo-700">
                  UPI Settled
                </div>
                <div className="font-mono font-extrabold text-sm text-indigo-700 mt-0.5">
                  {formatInr(dse.todayUpiCollected)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Total Billed
                </div>
                <div className="font-mono font-extrabold text-sm text-slate-900 mt-0.5">
                  {formatInr(dse.todayTotalBilled)}
                </div>
              </div>
            </div>

            {/* Quick Profile Actions: Return Stock / Take Money / Full Record */}
            {onOpenProfile && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(dse, 'RETURN')}
                  className="px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold text-center shadow-xs"
                >
                  📦 Return Stock
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProfile(dse, 'MONEY')}
                  className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold text-center shadow-xs"
                >
                  💵 Take Money
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProfile(dse, 'HISTORY')}
                  className="px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold text-center shadow-xs"
                >
                  📋 Full Record
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs gap-2 flex-wrap">
              <span className="text-slate-500">
                Collected Today:{' '}
                <strong className="font-mono text-slate-900">{formatInr(totalCollected)}</strong>
                {' • '}
                Indents: <strong className="text-slate-900">{dse.pendingDeliveries}</strong>
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                {onEditDse && (
                  <button
                    type="button"
                    onClick={() => onEditDse(dse)}
                    className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[11px]"
                  >
                    ✏️ Edit DSE
                  </button>
                )}
                {onToggleStatus && (
                  <button
                    type="button"
                    disabled={isToggling}
                    onClick={() => onToggleStatus(dse)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold text-[11px] disabled:opacity-50 ${
                      isActive
                        ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                        : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {isToggling
                      ? 'Updating...'
                      : isActive
                        ? 'Deactivate DSE'
                        : 'Reactivate DSE'}
                  </button>
                )}
                {onResetPassword && (
                  <button
                    type="button"
                    onClick={() => onResetPassword(dse)}
                    className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px]"
                  >
                    Reset Password
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
