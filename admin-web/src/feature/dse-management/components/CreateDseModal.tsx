"use client";

import React, { useEffect, useState } from "react";
import {
  CreateDsePayload,
  DseConnectionType,
  DseExecutive,
  ProductCategoryScope,
  UpdateDsePayload,
} from "../types/types";

export interface CreateDseModalProps {
  isOpen: boolean;
  editingDse?: DseExecutive | null;
  onClose: () => void;
  onCreate?: (payload: CreateDsePayload) => void | Promise<void>;
  onSubmit?: (payload: CreateDsePayload) => void | Promise<void>;
  onUpdate?: (dseId: string, payload: UpdateDsePayload) => void | Promise<void>;
}

export function CreateDseModal({
  isOpen,
  editingDse,
  onClose,
  onCreate,
  onSubmit,
  onUpdate,
}: CreateDseModalProps) {
  const isEditing = Boolean(editingDse);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("");
  const [dseConnectionType, setDseConnectionType] =
    useState<DseConnectionType>("BOTH");
  const [homeConnectionRate, setHomeConnectionRate] = useState("0");
  const [retailConnectionRate, setRetailConnectionRate] = useState("0");
  const [productCategoryScope, setProductCategoryScope] =
    useState<ProductCategoryScope>("BOTH");
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrMsg(null);
    if (editingDse) {
      setName(editingDse.name || "");
      setPhone(editingDse.phone || "");
      setPassword("");
      setAddress(editingDse.address || "");
      setDseConnectionType(editingDse.dseConnectionType || "BOTH");
      setHomeConnectionRate(String(editingDse.homeConnectionRate || "0"));
      setRetailConnectionRate(String(editingDse.retailConnectionRate || "0"));
      setProductCategoryScope(editingDse.productCategoryScope || "BOTH");
    } else {
      setName("");
      setPhone("");
      setPassword("");
      setAddress("");
      setDseConnectionType("BOTH");
      setHomeConnectionRate("0");
      setRetailConnectionRate("0");
      setProductCategoryScope("BOTH");
    }
  }, [isOpen, editingDse]);

  if (!isOpen) return null;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setSubmitting(true);
    try {
      const homeRateNum =
        dseConnectionType === "RETAIL"
          ? 0
          : Math.max(0, parseFloat(homeConnectionRate || "0") || 0);
      const retailRateNum =
        dseConnectionType === "HOME"
          ? 0
          : Math.max(0, parseFloat(retailConnectionRate || "0") || 0);

      if (isEditing && editingDse && onUpdate) {
        await onUpdate(editingDse.id, {
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim() || "Assigned Beat",
          dseConnectionType,
          homeConnectionRate: homeRateNum,
          retailConnectionRate: retailRateNum,
          productCategoryScope,
        });
        onClose();
      } else {
        const payload: CreateDsePayload = {
          role: "DSE",
          name: name.trim(),
          phone: phone.trim(),
          password,
          address: address.trim() || "Assigned Beat",
          dseConnectionType,
          homeConnectionRate: homeRateNum,
          retailConnectionRate: retailRateNum,
          productCategoryScope,
        };
        const handler = onCreate || onSubmit;
        if (handler) {
          await handler(payload);
        }
      }
    } catch (err: unknown) {
      setErrMsg(
        err instanceof Error ? err.message : "Failed to save DSE details.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              {isEditing ? "Edit DSE Details & Permissions" : "Field Executive Onboarding"}
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEditing ? `Edit DSE — ${editingDse?.name}` : "+ Create DSE Account"}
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

        {errMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {errMsg}
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Amitava Roy DSE"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                10-Digit Mobile Number
              </label>
              <input
                type="text"
                required
                maxLength={10}
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                placeholder="9830011223"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
              />
            </div>
          </div>

          {!isEditing && (
            <div>
              <label className="block font-semibold mb-1">Initial Password</label>
              <input
                type="text"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
              />
            </div>
          )}

          <div>
            <label className="block font-semibold mb-1">
              Assigned Beat / Route Area
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Bally & Uttarpara Beat"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>

          {/* Connection Type (Home / Retail / Both) with Rates */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div>
              <label className="block font-bold text-slate-800 mb-1">
                DSE Connection Type
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: "HOME", label: "Home Connection" },
                    { val: "RETAIL", label: "Retail Connection" },
                    { val: "BOTH", label: "Both (Home + Retail)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setDseConnectionType(opt.val)}
                    className={`px-2 py-2 rounded-lg text-[11px] font-bold border transition-colors ${
                      dseConnectionType === opt.val
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(dseConnectionType === "HOME" ||
                dseConnectionType === "BOTH") && (
                <div>
                  <label className="block font-semibold mb-1 text-slate-700">
                    Home Connection Rate (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={homeConnectionRate}
                    onChange={(e) => setHomeConnectionRate(e.target.value)}
                    placeholder="e.g. 5.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
                  />
                </div>
              )}

              {(dseConnectionType === "RETAIL" ||
                dseConnectionType === "BOTH") && (
                <div>
                  <label className="block font-semibold mb-1 text-slate-700">
                    Retail Connection Rate (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={retailConnectionRate}
                    onChange={(e) => setRetailConnectionRate(e.target.value)}
                    placeholder="e.g. 10.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Product Category Permission (Dairy / Beverages / Both) */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
            <label className="block font-bold text-amber-950">
              Product Category Permission
            </label>
            <p className="text-[11px] text-amber-900">
              Controls which products this DSE can see, receive in vehicle stock, and bill.
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { val: "DAIRY", label: "🥛 Dairy Only" },
                  { val: "BEVERAGES", label: "🥤 Beverages Only" },
                  { val: "BOTH", label: "✅ Both (All)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setProductCategoryScope(opt.val)}
                  className={`px-2 py-2 rounded-lg text-[11px] font-bold border transition-colors ${
                    productCategoryScope === opt.val
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-white text-slate-700 border-amber-300 hover:bg-amber-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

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
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : isEditing
                  ? "Save DSE Changes"
                  : "Create DSE Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
