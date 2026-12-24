"use client";

import React, { useState, useEffect } from "react";
import { apiRequest } from "@/lib/api";

export interface ResetPasswordTarget {
  id: string;
  name: string;
  phone: string;
  role: "ADMIN" | "DSE" | "RETAILER" | "CUSTOMER";
}

interface ResetPasswordModalProps {
  target: ResetPasswordTarget | null;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export function ResetPasswordModal({
  target,
  onClose,
  onSuccess,
}: ResetPasswordModalProps) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setNewPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setError(null);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/users/${target.id}/reset-password`,
        {
          method: "POST",
          body: JSON.stringify({ newPassword }),
        },
      );
      if (onSuccess) {
        onSuccess(
          res.message ||
            `Password reset successfully for ${target.name} (${target.phone}).`,
        );
      }
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to reset password.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto dark:border-slate-800 max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
              Account Access Recovery • {target.role}
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Reset Password
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              {target.name} ({target.phone})
            </p>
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
            <div className="flex items-center justify-between mb-1">
              <label className="block font-semibold">
                New Password (min 6 chars)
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
              value={newPassword}
              onChange={(e) => {
                setError(null);
                setNewPassword(e.target.value);
              }}
              placeholder="Enter new password"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">
              Confirm New Password
            </label>
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => {
                setError(null);
                setConfirmPassword(e.target.value);
              }}
              placeholder="Re-enter new password"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono"
            />
          </div>

          <p className="text-[11px] text-slate-500">
            This will immediately update the password, unlock the account if
            locked, and sign out any active sessions for this user.
          </p>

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
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold"
            >
              {saving ? "Resetting..." : "Reset Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
