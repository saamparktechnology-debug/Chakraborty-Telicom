'use client';

import React, { useState } from 'react';
import { useCustomers } from './hooks/useCustomers';
import { CustomersTable } from './components/CustomersTable';
import { WalletTopupModal } from './components/WalletTopupModal';
import { EditCustomerModal } from './components/EditCustomerModal';
import { OneTimeOrdersPanel } from './components/OneTimeOrdersPanel';
import { CustomerRecord } from './types/types';
import {
  ResetPasswordModal,
  ResetPasswordTarget,
} from '@/components/ResetPasswordModal';

export default function CustomersFeature() {
  const {
    customers,
    topupTarget,
    setTopupTarget,
    handleTopUpWallet,
    handleConfirmDailyDrop,
    handleSendPeriodicBill,
    feedback,
    setFeedback,
    refresh,
  } = useCustomers();

  const [resetTarget, setResetTarget] = useState<ResetPasswordTarget | null>(
    null
  );
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<CustomerRecord | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <span className="text-xs font-mono text-indigo-600 font-semibold">/customers</span>
          <h1 className="text-2xl font-bold text-slate-900">
            Customer Prepaid Wallet, 1-Day Extra Orders &amp; Billing Console
          </h1>
          <p className="text-xs text-slate-500">
            Edit customer details, top up B2C household wallets, fulfill 1-day extra item orders (like Curd), confirm daily drops, and dispatch PDF bills
          </p>
        </div>
      </div>

      {(feedback || resetMessage) && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{resetMessage || feedback}</span>
          <button
            type="button"
            onClick={() => {
              setResetMessage(null);
              setFeedback(null);
            }}
            className="text-emerald-700 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1-Day Extra Household Orders Panel */}
      <OneTimeOrdersPanel
        customers={customers}
        onOrderUpdated={(msg) => {
          setFeedback(msg);
          refresh();
        }}
      />

      <CustomersTable
        customers={customers}
        onTopUp={(c) => setTopupTarget(c)}
        onConfirmDrop={handleConfirmDailyDrop}
        onSendBill={handleSendPeriodicBill}
        onEditCustomer={(c) => setEditTarget(c)}
        onResetPassword={(c) =>
          setResetTarget({
            id: c.id,
            name: c.name,
            phone: c.phone,
            role: 'CUSTOMER',
          })
        }
      />

      <WalletTopupModal
        customer={topupTarget}
        onClose={() => setTopupTarget(null)}
        onConfirm={handleTopUpWallet}
      />

      <EditCustomerModal
        customer={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={(msg) => {
          setFeedback(msg);
          refresh();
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
