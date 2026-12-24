"use client";

import React, { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { CustomerRecord } from "../types/types";

interface DseOpt {
  id: string;
  name: string;
  phone: string;
  isActive?: boolean;
  dseConnectionType?: string;
}

export function EditCustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [assignedDseId, setAssignedDseId] = useState("");
  const [dses, setDses] = useState<DseOpt[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    setName(customer.name || "");
    setPhone(customer.phone || "");
    setAddress(customer.address || "");
    setAssignedDseId(customer.assignedDseId || "");
    setError(null);

    apiRequest<{ dses: DseOpt[] }>("/users/dse")
      .then((res) =>
        setDses(
          (res.dses || []).filter(
            (d) => d.isActive !== false && d.dseConnectionType !== "RETAIL",
          ),
        ),
      )
      .catch(() => {});
  }, [customer]);

  if (!customer) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    if (name.trim().length < 2) {
      setError("Customer name must be at least 2 characters.");
      return;
    }
    if (cleanPhone.length !== 10) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/users/${customer.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: name.trim(),
          phone: cleanPhone,
          address: address.trim(),
          assignedDseId: assignedDseId || null,
        }),
      });
      onSaved(`Updated customer "${name.trim()}" (${cleanPhone}) successfully.`);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update customer.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Edit Household Customer
            </span>
            <h3 className="text-lg font-bold text-slate-900">
              Edit {customer.name}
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

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Customer Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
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
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">
              House / Flat Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House no, Street, Locality"
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">
              Assigned Home Delivery DSE
            </label>
            <select
              value={assignedDseId}
              onChange={(e) => setAssignedDseId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            >
              <option value="">Unassigned (Direct Admin)</option>
              {dses.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.phone})
                </option>
              ))}
            </select>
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
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
