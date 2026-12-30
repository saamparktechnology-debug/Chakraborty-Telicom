"use client";

import React, { useState, useEffect } from "react";
import {
  RetailerShop,
  DseOption,
  OnboardRetailerPayload,
  UpdateRetailerPayload,
  ProductCategoryScope,
  CollectDuePayload,
  LedgerPassbookEntry,
} from "../types/types";
import { formatInr, downloadTablePdf } from "@/lib/export-utils";

export function OnboardRetailerModal({
  isOpen,
  editingRetailer = null,
  onClose,
  onSave,
  onUpdate,
  dseOptions = [],
  currentUserRole = "ADMIN",
}: {
  isOpen: boolean;
  editingRetailer?: RetailerShop | null;
  onClose: () => void;
  onSave: (payload: OnboardRetailerPayload) => Promise<void> | void;
  onUpdate?: (retailerId: string, payload: UpdateRetailerPayload) => Promise<void> | void;
  dseOptions?: DseOption[];
  currentUserRole?: string;
}) {
  const isEditing = Boolean(editingRetailer);
  const [shopName, setShopName] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [address, setAddress] = useState("");
  const [assignedDseId, setAssignedDseId] = useState<string>("");
  const [productCategoryScope, setProductCategoryScope] = useState<ProductCategoryScope>("BOTH");
  const [isTeaShop, setIsTeaShop] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingRetailer) {
        setShopName(editingRetailer.shopName || "");
        setName(editingRetailer.name || "");
        setPhone(editingRetailer.phone || "");
        setPassword("");
        setAddress(editingRetailer.address || "");
        setAssignedDseId(editingRetailer.assignedDseId || "");
        setProductCategoryScope(editingRetailer.productCategoryScope || "BOTH");
        setIsTeaShop(Boolean(editingRetailer.isTeaShop));
      } else {
        setShopName("");
        setName("");
        setPhone("");
        setPassword("");
        setAddress("");
        setAssignedDseId("");
        setProductCategoryScope("BOTH");
        setIsTeaShop(false);
      }
      setShowPassword(false);
      setFormError(null);
    }
  }, [isOpen, editingRetailer]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    if (!shopName.trim()) {
      setFormError("Shop name is required.");
      return;
    }
    if (name.trim().length < 2) {
      setFormError("Proprietor name must be at least 2 characters.");
      return;
    }
    if (cleanPhone.length !== 10) {
      setFormError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!isEditing && (!password || password.length < 6)) {
      setFormError("Password must be at least 6 characters.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (isEditing && editingRetailer && onUpdate) {
        await onUpdate(editingRetailer.id, {
          shopName: shopName.trim(),
          name: name.trim(),
          phone: cleanPhone,
          address: address.trim(),
          assignedDseId: currentUserRole === "ADMIN" ? assignedDseId || null : editingRetailer.assignedDseId,
          productCategoryScope,
          isTeaShop,
        });
        onClose();
      } else {
        await onSave({
          shopName: shopName.trim(),
          name: name.trim(),
          phone: cleanPhone,
          password,
          address: address.trim(),
          assignedDseId: currentUserRole === "ADMIN" ? assignedDseId || null : null,
          productCategoryScope,
          isTeaShop,
        });
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Failed to onboard retailer.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              B2B Retailer Onboarding
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEditing ? `Edit Retailer — ${editingRetailer?.shopName || editingRetailer?.name}` : "+ Onboard B2B Retailer"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 font-bold"
          >
            ✕
          </button>
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Shop Type &amp; Pricing Tier</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsTeaShop(false)}
                className={`py-2 px-2.5 rounded-xl border text-left font-semibold transition-colors ${
                  !isTeaShop
                    ? "bg-indigo-50 border-indigo-500 text-indigo-800"
                    : "border-slate-300 text-slate-600"
                }`}
              >
                🏪 B2B Retailer
                <div className="text-[10px] font-normal opacity-80">Uses Retailer Price</div>
              </button>
              <button
                type="button"
                onClick={() => setIsTeaShop(true)}
                className={`py-2 px-2.5 rounded-xl border text-left font-semibold transition-colors ${
                  isTeaShop
                    ? "bg-purple-50 border-purple-500 text-purple-800"
                    : "border-slate-300 text-slate-600"
                }`}
              >
                ☕ Registered Tea Shop
                <div className="text-[10px] font-normal opacity-80">Uses Tea Shop Price</div>
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Shop Name</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Maa Tara Sweet & Dairy"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Proprietor Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Debashis Das"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">
              10-Digit Phone Number
            </label>
            <input
              type="text"
              required
              maxLength={10}
              pattern="\d{10}"
              value={phone}
              onChange={(e) =>
                setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
              }
              placeholder="e.g. 9831122334"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
            />
          </div>
{!isEditing && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-semibold">
                Account Password (min 6 chars)
              </label>
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Set login password for retailer"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
            />
          </div>
          )}

          <div>
            <label className="block font-semibold mb-1">
              Shop Address / Beat Area
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. GT Road, Howrah"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>

          {currentUserRole === "ADMIN" ? (
            <div>
              <label className="block font-semibold mb-1">
                Assigned DSE (or Direct Admin)
              </label>
              <select
                value={assignedDseId}
                onChange={(e) => setAssignedDseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="">
                  None — Direct Retailer (Handled by Admin)
                </option>
                {dseOptions.map((dse) => (
                  <option key={dse.id} value={dse.id}>
                    {dse.name} ({dse.phone})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold">
              This retailer will be automatically assigned to your DSE beat.
            </div>
          )}

          {currentUserRole === "ADMIN" && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
              <label className="block font-bold text-amber-950">
                Product Category Permission
              </label>
              <select
                value={productCategoryScope}
                onChange={(e) => setProductCategoryScope(e.target.value as ProductCategoryScope)}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-semibold"
              >
                <option value="BOTH">Both (Dairy + Beverages — All Products)</option>
                <option value="DAIRY">Dairy Only (Milk, Curd, Paneer, Butter, Ghee)</option>
                <option value="BEVERAGES">Beverages Only (Amul Kool, Lassi, Shakes)</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold"
            >
              {saving ? "Onboarding..." : "Onboard Retailer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CollectDueModal({
  retailer,
  onClose,
  onSubmit,
}: {
  retailer: RetailerShop | null;
  onClose: () => void;
  onSubmit: (payload: CollectDuePayload) => void;
}) {
  const [paidUpi, setPaidUpi] = useState("0");
  const [paidCash, setPaidCash] = useState("0");
  const [notes, setNotes] = useState("Standalone Khata settlement");

  useEffect(() => {
    if (retailer) {
      setPaidUpi("0");
      setPaidCash("0");
      setNotes("Standalone Khata settlement");
    }
  }, [retailer]);

  if (!retailer) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            Collect Due — {retailer.shopName || retailer.name}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 font-bold"
          >
            ✕
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-600">
            Current Outstanding Due:
          </span>
          <span className="font-mono font-extrabold text-base text-rose-600">
            {formatInr(retailer.currentDue)}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit({ retailerId: retailer.id, paidUpi, paidCash, notes });
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">
                UPI Received (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={paidUpi}
                onChange={(e) => setPaidUpi(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Cash Received (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={paidCash}
                onChange={(e) => setPaidCash(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Reference Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold"
            >
              Record Payment &amp; Update Khata
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function KhataPassbookModal({
  retailer,
  entries,
  onClose,
}: {
  retailer: RetailerShop | null;
  entries: LedgerPassbookEntry[];
  onClose: () => void;
}) {
  if (!retailer) return null;

  const handleDownloadPdf = () => {
    downloadTablePdf({
      filename: `Khata_Passbook_${retailer.phone}.pdf`,
      title: `AMUL PARTY KHATA PASSBOOK — ${retailer.shopName || retailer.name}`,
      subtitle: `Phone: ${retailer.phone} | Current Net Due: INR ${retailer.currentDue}`,
      headers: [
        "Entry Type",
        "Reference",
        "Notes",
        "Timestamp",
        "Amount (INR)",
      ],
      rows: entries.map((e) => [
        e.entryType,
        e.referenceId || "—",
        e.notes || "",
        e.createdAt,
        e.amount,
      ]),
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-indigo-600">
              Chronological Ledger Passbook
            </span>
            <h3 className="text-lg font-bold text-slate-900">
              {retailer.shopName || retailer.name} ({retailer.phone})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 font-bold"
          >
            ✕
          </button>
        </div>

        <div className="p-4 rounded-xl bg-indigo-950 text-white flex items-center justify-between">
          <div>
            <div className="text-xs text-indigo-200">
              Net Current Due (Khata)
            </div>
            <div className="text-xl font-mono font-extrabold text-amber-300">
              {formatInr(retailer.currentDue)}
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold"
          >
            Download Passbook PDF
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 px-3">Entry Type</th>
                <th className="py-2 px-3">Notes / Reference</th>
                <th className="py-2 px-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) => {
                const isDebit = e.entryType === "INVOICE_DEBIT";
                return (
                  <tr key={e.id}>
                    <td
                      className={`py-2 px-3 font-mono font-bold ${
                        isDebit ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {e.entryType}
                    </td>
                    <td className="py-2 px-3">{e.notes || e.referenceId}</td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold ${
                        isDebit ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {isDebit ? "+" : "−"}
                      {formatInr(e.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
