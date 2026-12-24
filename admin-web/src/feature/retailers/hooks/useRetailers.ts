"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  RetailerShop,
  DseOption,
  OnboardRetailerPayload,
  UpdateRetailerPayload,
  CollectDuePayload,
  LedgerPassbookEntry,
} from "../types/types";
import { retailersService } from "../services/retailers.service";

export function useRetailers() {
  const [retailers, setRetailers] = useState<RetailerShop[]>([]);
  const [dseOptions, setDseOptions] = useState<DseOption[]>([]);
  const [currentUserRole, setCurrentUserRole] = useState<string>("ADMIN");
  const [activeTab, setActiveTab] = useState<"ALL" | "DIRECT">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [collectDueTarget, setCollectDueTarget] = useState<RetailerShop | null>(
    null,
  );
  const [passbookTarget, setPassbookTarget] = useState<RetailerShop | null>(
    null,
  );
  const [passbookEntries, setPassbookEntries] = useState<LedgerPassbookEntry[]>(
    [],
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("amul_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.role) setCurrentUserRole(String(parsed.role));
      }
    } catch {
      // ignore parse errors
    }
  }, []);

  const loadRetailers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await retailersService.listRetailers(activeTab === "DIRECT");
      setRetailers(list);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load retailers from backend.",
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadRetailers();
  }, [loadRetailers]);

  useEffect(() => {
    if (currentUserRole !== "ADMIN") return;
    retailersService
      .listDses()
      .then((list) => setDseOptions(list))
      .catch(() => setDseOptions([]));
  }, [currentUserRole]);

  const handleOnboardRetailer = async (payload: OnboardRetailerPayload) => {
    await retailersService.onboardRetailer(payload);
    setIsOnboardOpen(false);
    setFeedback(
      `Retailer "${payload.shopName}" onboarded successfully with ₹0.00 Khata due.`,
    );
    await loadRetailers();
  };

  const handleUpdateRetailer = async (retailerId: string, payload: UpdateRetailerPayload) => {
    await retailersService.updateRetailer(retailerId, payload);
    setFeedback(`Updated retailer "${payload.shopName || payload.name}" (${payload.phone}).`);
    await loadRetailers();
  };

  const handleCollectDue = async (payload: CollectDuePayload) => {
    const res = await retailersService.collectStandaloneDue(payload);
    setCollectDueTarget(null);
    setFeedback(
      `Khata payment recorded successfully. Updated balance: ₹${res.currentDue}`,
    );
    await loadRetailers();
  };

  const openPassbook = async (retailer: RetailerShop) => {
    setPassbookTarget(retailer);
    setPassbookEntries([]);
    const res = await retailersService.getPassbook(retailer.id);
    setPassbookEntries(res.ledger || []);
  };

  const filteredRetailers = useMemo(() => {
    return retailers.filter((r) => {
      if (activeTab === "DIRECT" && r.assignedDseId !== null) return false;
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        (r.shopName || "").toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.phone.includes(q)
      );
    });
  }, [retailers, activeTab, searchQuery]);

  return {
    retailers: filteredRetailers,
    dseOptions,
    currentUserRole,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    loading,
    error,
    isOnboardOpen,
    setIsOnboardOpen,
    collectDueTarget,
    setCollectDueTarget,
    passbookTarget,
    setPassbookTarget,
    passbookEntries,
    feedback,
    setFeedback,
    openPassbook,
    handleOpenPassbook: openPassbook,
    handleOnboardRetailer,
    handleUpdateRetailer,
    handleCollectDue,
  };
}
