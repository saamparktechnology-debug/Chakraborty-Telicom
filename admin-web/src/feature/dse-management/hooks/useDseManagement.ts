'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { DseExecutive, CreateDsePayload, UpdateDsePayload } from '../types/types';
import { dseManagementService } from '../services/dse-management.service';

export function useDseManagement() {
  const [dses, setDses] = useState<DseExecutive[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [togglingDseId, setTogglingDseId] = useState<string | null>(null);

  const loadDses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await dseManagementService.getDseList();
      setDses(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load DSEs from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDses();
  }, [loadDses]);

  const filteredDses = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return dses.filter((d) => {
      if (statusFilter === 'ACTIVE' && d.isActive === false) return false;
      if (statusFilter === 'INACTIVE' && d.isActive !== false) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.phone.includes(q) ||
        (d.address || '').toLowerCase().includes(q)
      );
    });
  }, [dses, searchQuery, statusFilter]);

  const handleCreateDse = async (payload: CreateDsePayload) => {
    await dseManagementService.createDse(payload);
    setIsModalOpen(false);
    setFeedback(`DSE account "${payload.name}" (${payload.phone}) created in MySQL.`);
    await loadDses();
  };

  const handleUpdateDse = async (dseId: string, payload: UpdateDsePayload) => {
    await dseManagementService.updateDse(dseId, payload);
    setFeedback(`Updated DSE "${payload.name}" (${payload.phone}) successfully.`);
    await loadDses();
  };

  const handleToggleDseStatus = async (dse: DseExecutive) => {
    const nextActive = dse.isActive === false;
    const actionLabel = nextActive ? 'reactivate' : 'deactivate';
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        nextActive
          ? `Reactivate DSE "${dse.name}" (${dse.phone}) so they can log in again?`
          : `Deactivate DSE "${dse.name}" (${dse.phone})? They will be signed out immediately and blocked from logging in.`,
      )
    ) {
      return;
    }

    setTogglingDseId(dse.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await dseManagementService.updateDseStatus(dse.id, nextActive);
      setFeedback(res.message || `Successfully ${actionLabel}d ${dse.name}.`);
      await loadDses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed to ${actionLabel} DSE.`);
    } finally {
      setTogglingDseId(null);
    }
  };

  return {
    dses: filteredDses,
    allDses: dses,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    loading,
    error,
    isModalOpen,
    setIsModalOpen,
    feedback,
    setFeedback,
    togglingDseId,
    handleCreateDse,
    handleUpdateDse,
    handleToggleDseStatus,
    refresh: loadDses,
  };
}
