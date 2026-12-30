'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '@/lib/api';
import { formatInr } from '@/lib/export-utils';

interface ChannelBucket {
  count: number;
  units: number;
  revenue: string;
  cost: string;
  profit: string;
  cashCollected: string;
  upiCollected: string;
  walletDeducted: string;
  creditDue: string;
  registeredRevenue: string;
  unregisteredRevenue: string;
}

interface DseChannelRow {
  dseId: string;
  dseName: string;
  dsePhone: string;
  dseConnectionType: string;
  retailer: ChannelBucket;
  customer: ChannelBucket;
  roadside: ChannelBucket;
  teaShop: ChannelBucket;
  totalOrders: number;
  totalUnits: number;
  totalRevenue: string;
  totalProfit: string;
  totalCash: string;
  totalUpi: string;
  totalWallet: string;
  totalDue: string;
}

interface ChannelSales360Response {
  filters: { from: string | null; to: string | null };
  summary: {
    retailer: ChannelBucket;
    customer: ChannelBucket;
    roadside: ChannelBucket;
    teaShop: ChannelBucket;
    grandTotal: ChannelBucket;
  };
  byDse: DseChannelRow[];
}

type QuickPreset = 'TODAY' | '7D' | '30D' | 'ALL';

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function ChannelSales360Card() {
  const [preset, setPreset] = useState<QuickPreset>('TODAY');
  const [from, setFrom] = useState<string>(() => isoDaysAgo(0));
  const [to, setTo] = useState<string>(() => isoDaysAgo(0));
  const [data, setData] = useState<ChannelSales360Response | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async (fromVal: string, toVal: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (fromVal) params.set('from', fromVal);
      if (toVal) params.set('to', toVal);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest<ChannelSales360Response>(
        `/analytics/channel-sales${qs}`,
      );
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to load 360° channel sales.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport(from, to);
  }, [fetchReport, from, to]);

  const applyPreset = (next: QuickPreset) => {
    setPreset(next);
    const today = isoDaysAgo(0);
    if (next === 'TODAY') {
      setFrom(today);
      setTo(today);
    } else if (next === '7D') {
      setFrom(isoDaysAgo(6));
      setTo(today);
    } else if (next === '30D') {
      setFrom(isoDaysAgo(29));
      setTo(today);
    } else {
      setFrom('');
      setTo('');
    }
  };

  const sum = data?.summary;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
            360° 4-Channel Sales Tracker (Per DSE &amp; Channel)
          </span>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Retailer • Customer • Roadside • Tea Shop Breakdown
          </h2>
          <p className="text-xs text-slate-500">
            See exactly how much each DSE sold across all 4 channels, unit volume, revenue, and Cash/UPI/Wallet mix
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          {(
            [
              ['TODAY', 'Today'],
              ['7D', '7 Days'],
              ['30D', '30 Days'],
              ['ALL', 'All Time'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`px-3 py-1.5 rounded-xl font-bold border transition-colors ${
                preset === key
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPreset('ALL');
              setFrom(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPreset('ALL');
              setTo(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="py-6 text-center text-xs text-slate-500 font-medium">
          Loading 360° 4-channel sales analytics...
        </div>
      ) : sum ? (
        <>
          {/* 4 Channel Summary Cards + Grand Total */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/50 dark:bg-indigo-950/30">
              <div className="text-[11px] font-bold uppercase text-indigo-700">
                1. 🏪 Retailer (B2B)
              </div>
              <div className="text-xl font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                {formatInr(sum.retailer.revenue)}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                {sum.retailer.count} bills • {sum.retailer.units} units
              </div>
              <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                Profit: {formatInr(sum.retailer.profit)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-sky-200 bg-sky-50/50 dark:bg-sky-950/30">
              <div className="text-[11px] font-bold uppercase text-sky-700">
                2. 🥛 Customer (Home)
              </div>
              <div className="text-xl font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                {formatInr(sum.customer.revenue)}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                {sum.customer.count} drops • {sum.customer.units} units
              </div>
              <div className="text-[10px] font-semibold text-sky-700 mt-0.5">
                Wallet: {formatInr(sum.customer.walletDeducted)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/30">
              <div className="text-[11px] font-bold uppercase text-emerald-700">
                3. 🚶 Roadside (Walk-In)
              </div>
              <div className="text-xl font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                {formatInr(sum.roadside.revenue)}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                {sum.roadside.count} bills • {sum.roadside.units} units
              </div>
              <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                Cash {formatInr(sum.roadside.cashCollected)} • UPI{' '}
                {formatInr(sum.roadside.upiCollected)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/50 dark:bg-purple-950/30">
              <div className="text-[11px] font-bold uppercase text-purple-700">
                4. ☕ Tea Shop (All)
              </div>
              <div className="text-xl font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                {formatInr(sum.teaShop.revenue)}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                {sum.teaShop.count} bills • {sum.teaShop.units} units
              </div>
              <div className="text-[10px] font-semibold text-purple-700 mt-0.5">
                Reg {formatInr(sum.teaShop.registeredRevenue)} • Unreg{' '}
                {formatInr(sum.teaShop.unregisteredRevenue)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-300 bg-slate-900 text-white">
              <div className="text-[11px] font-bold uppercase text-amber-300">
                Grand Total (All 4)
              </div>
              <div className="text-xl font-mono font-extrabold mt-1">
                {formatInr(sum.grandTotal.revenue)}
              </div>
              <div className="text-[11px] text-slate-300 mt-1">
                {sum.grandTotal.count} sales • {sum.grandTotal.units} units
              </div>
              <div className="text-[10px] font-semibold text-emerald-300 mt-0.5">
                Est. Profit: {formatInr(sum.grandTotal.profit)}
              </div>
            </div>
          </div>

          {/* Per-DSE 360° Sales Matrix */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                  <th className="py-2.5 px-3">DSE / Seller</th>
                  <th className="py-2.5 px-3 text-right">1. Retailer</th>
                  <th className="py-2.5 px-3 text-right">2. Customer</th>
                  <th className="py-2.5 px-3 text-right">3. Roadside</th>
                  <th className="py-2.5 px-3 text-right">4. Tea Shop</th>
                  <th className="py-2.5 px-3 text-right">Cash / UPI / Wallet</th>
                  <th className="py-2.5 px-3 text-right">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byDse.map((d) => (
                  <tr key={d.dseId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {d.dseName}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {d.dsePhone} • {d.dseConnectionType}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="font-bold text-indigo-700">
                        {formatInr(d.retailer.revenue)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {d.retailer.count}b • {d.retailer.units}u
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="font-bold text-sky-700">
                        {formatInr(d.customer.revenue)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {d.customer.count}d • {d.customer.units}u
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="font-bold text-emerald-700">
                        {formatInr(d.roadside.revenue)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {d.roadside.count}b • {d.roadside.units}u
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="font-bold text-purple-700">
                        {formatInr(d.teaShop.revenue)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {d.teaShop.count}b • {d.teaShop.units}u
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                      <div className="text-emerald-700">
                        C: {formatInr(d.totalCash)} | U: {formatInr(d.totalUpi)}
                      </div>
                      <div className="text-slate-500 text-[10px]">
                        W: {formatInr(d.totalWallet)} | Due: {formatInr(d.totalDue)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                        {formatInr(d.totalRevenue)}
                      </div>
                      <div className="text-[10px] text-emerald-700 font-semibold">
                        {d.totalUnits} units
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
