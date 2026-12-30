"use client";

import React, { useState, useEffect } from "react";
import {
  ProductItem,
  ProductType,
  ProductUnitType,
  SaveProductPayload,
} from "../types/types";

interface Props {
  isOpen: boolean;
  editingProduct: ProductItem | null;
  onClose: () => void;
  onSave: (payload: SaveProductPayload) => void;
}

const GST_SLABS = [0, 5, 12, 18, 28];

export function ProductFormModal({
  isOpen,
  editingProduct,
  onClose,
  onSave,
}: Props) {
  const [skuCode, setSkuCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Milk");
  const [productType, setProductType] = useState<ProductType>("DAIRY");
  const [unitType, setUnitType] = useState<ProductUnitType>("Pouch");
  const [unitsPerCrate, setUnitsPerCrate] = useState(24);
  const [purchasePrice, setPurchasePrice] = useState("29.00");
  const [retailerPrice, setRetailerPrice] = useState("31.50");
  const [customerPrice, setCustomerPrice] = useState("33.00");
  const [unregisteredPrice, setUnregisteredPrice] = useState("33.00");
  const [gstPercentage, setGstPercentage] = useState<number>(0);
  const [godownStockQty, setGodownStockQty] = useState<number>(240);
  const [isAvailable, setIsAvailable] = useState(true);

  const [frontImageFile, setFrontImageFile] = useState<File | null>(null);
  const [backImageFile, setBackImageFile] = useState<File | null>(null);
  const [leftImageFile, setLeftImageFile] = useState<File | null>(null);
  const [rightImageFile, setRightImageFile] = useState<File | null>(null);

  useEffect(() => {
    if (editingProduct) {
      setSkuCode(editingProduct.skuCode);
      setName(editingProduct.name);
      setCategory(editingProduct.category);
      setProductType(editingProduct.productType || "DAIRY");
      setUnitType(editingProduct.unitType);
      setUnitsPerCrate(editingProduct.unitsPerCrate);
      setPurchasePrice(editingProduct.purchasePrice ?? "0.00");
      setRetailerPrice(editingProduct.retailerPrice);
      setCustomerPrice(editingProduct.customerPrice);
      setUnregisteredPrice(editingProduct.teaShopPrice && Number(editingProduct.teaShopPrice) > 0 ? editingProduct.teaShopPrice : editingProduct.unregisteredPrice ?? "0.00");
      setGstPercentage(Number(editingProduct.gstPercentage ?? 0));
      setGodownStockQty(Number(editingProduct.godownStockQty ?? 0));
      setIsAvailable(editingProduct.isAvailable);
    } else {
      setSkuCode("");
      setName("");
      setCategory("Milk");
      setProductType("DAIRY");
      setUnitType("Pouch");
      setUnitsPerCrate(24);
      setPurchasePrice("");
      setRetailerPrice("");
      setCustomerPrice("");
      setUnregisteredPrice("");
      setGstPercentage(0);
      setGodownStockQty(0);
      setIsAvailable(true);
    }
    setFrontImageFile(null);
    setBackImageFile(null);
    setLeftImageFile(null);
    setRightImageFile(null);
  }, [editingProduct, isOpen]);

  if (!isOpen) return null;

  const purchaseNum = parseFloat(purchasePrice || "0") || 0;
  const enteredRetNum = parseFloat(retailerPrice || "0") || 0;
  const enteredCustNum = parseFloat(customerPrice || "0") || 0;
  const enteredUnrRaw = parseFloat(unregisteredPrice || "0") || 0;
  const effectiveUnrNum = enteredUnrRaw > 0 ? enteredUnrRaw : enteredCustNum;

  const b2bMargin = enteredRetNum - purchaseNum;
  const b2bMarginPct =
    enteredRetNum > 0 ? (b2bMargin / enteredRetNum) * 100 : 0;
  const b2cMargin = enteredCustNum - purchaseNum;
  const b2cMarginPct =
    enteredCustNum > 0 ? (b2cMargin / enteredCustNum) * 100 : 0;
  const unrMargin = effectiveUnrNum - purchaseNum;
  const unrMarginPct =
    effectiveUnrNum > 0 ? (unrMargin / effectiveUnrNum) * 100 : 0;

  const taxableRetPreview =
    gstPercentage > 0
      ? (enteredRetNum * 100) / (100 + gstPercentage)
      : enteredRetNum;
  const gstRetPreview = enteredRetNum - taxableRetPreview;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Product Palette, Purchase Cost &amp; Inclusive GST
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {editingProduct
                ? `Edit ${editingProduct.name}`
                : "+ Add Amul Product to Palette"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold"
          >
            ✕
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              skuCode,
              name,
              category,
              productType,
              unitType,
              unitsPerCrate,
              purchasePrice: purchasePrice || "0.00",
              retailerPrice,
              customerPrice,
              unregisteredPrice: unregisteredPrice || "0.00",
              teaShopPrice: unregisteredPrice || "0.00",
              gstPercentage,
              godownStockQty,
              isAvailable,
              frontImageFile,
              backImageFile,
              leftImageFile,
              rightImageFile,
            });
          }}
          className="flex flex-col flex-1 min-h-0 text-xs"
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">SKU Code</label>
              <input
                type="text"
                required
                placeholder="e.g. AMUL-GOLD-500"
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold mb-1">Product Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Amul Gold Milk 500ml"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Product Type (Access Permission)</label>
              <select
                value={productType}
                onChange={(e) => setProductType(e.target.value as ProductType)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="DAIRY">Dairy</option>
                <option value="BEVERAGES">Beverages</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                {["Milk", "Butter", "Curd", "Paneer", "Beverage"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Unit Type</label>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as ProductUnitType)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                {["Pouch", "Crate", "Box", "Kg"].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Units Per Crate
              </label>
              <input
                type="number"
                min={1}
                required
                value={unitsPerCrate}
                onChange={(e) => setUnitsPerCrate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1 text-amber-700 dark:text-amber-400">
                Purchase Price / Cost (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 font-mono font-bold bg-amber-50/40"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                B2B Retailer Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={retailerPrice}
                onChange={(e) => setRetailerPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                B2C Customer MRP (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={customerPrice}
                onChange={(e) => setCustomerPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1 text-purple-700 dark:text-purple-400">
                ☕ Tea Shop Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0 = B2C MRP (Roadside=MRP)"
                value={unregisteredPrice}
                onChange={(e) => setUnregisteredPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-purple-300 font-mono font-bold bg-purple-50/40"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                GST Percentage (%)
              </label>
              <select
                value={gstPercentage}
                onChange={(e) => setGstPercentage(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-indigo-700"
              >
                {GST_SLABS.map((slab) => (
                  <option key={slab} value={slab}>
                    {slab}% GST
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Profit / Loss Margin Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <div
              className={`p-3 rounded-xl border ${
                b2bMargin < 0
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              <div className="font-bold uppercase text-[10px]">
                B2B Retailer Unit {b2bMargin < 0 ? "Loss" : "Profit"}
              </div>
              <div className="font-mono font-extrabold text-sm mt-0.5">
                {b2bMargin >= 0 ? "+" : ""}₹{b2bMargin.toFixed(2)} / {unitType}{" "}
                <span className="text-[11px] font-bold">
                  ({b2bMarginPct.toFixed(1)}%)
                </span>
              </div>
            </div>
            <div
              className={`p-3 rounded-xl border ${
                b2cMargin < 0
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              <div className="font-bold uppercase text-[10px]">
                B2C Customer Unit {b2cMargin < 0 ? "Loss" : "Profit"}
              </div>
              <div className="font-mono font-extrabold text-sm mt-0.5">
                {b2cMargin >= 0 ? "+" : ""}₹{b2cMargin.toFixed(2)} / {unitType}{" "}
                <span className="text-[11px] font-bold">
                  ({b2cMarginPct.toFixed(1)}%)
                </span>
              </div>
            </div>
            <div
              className={`p-3 rounded-xl border ${
                unrMargin < 0
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-purple-50 border-purple-200 text-purple-800"
              }`}
            >
              <div className="font-bold uppercase text-[10px]">
                ☕ Tea Shop Unit {unrMargin < 0 ? "Loss" : "Profit"}
              </div>
              <div className="font-mono font-extrabold text-sm mt-0.5">
                {unrMargin >= 0 ? "+" : ""}₹{unrMargin.toFixed(2)} / {unitType}{" "}
                <span className="text-[11px] font-bold">
                  ({unrMarginPct.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>

          {/* Option B Inclusive GST Preview Banner */}
          <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div>
              <span className="font-bold text-indigo-900 dark:text-indigo-200">
                Option B Inclusive GST Rule ({gstPercentage}%):
              </span>{" "}
              <span className="text-indigo-700 dark:text-indigo-300">
                Base ₹{taxableRetPreview.toFixed(2)} + GST ₹
                {gstRetPreview.toFixed(2)} ={" "}
                <strong>₹{enteredRetNum.toFixed(2)}</strong> (If Non-GST
                selected at billing: ₹{enteredRetNum.toFixed(2)} with ₹0.00 GST)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">
                Main Amul Godown Stock (Units)
              </label>
              <input
                type="number"
                min={0}
                value={godownStockQty}
                onChange={(e) => setGodownStockQty(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <span className="text-[10px] text-slate-500">
                = {Math.floor(godownStockQty / Math.max(1, unitsPerCrate))}{" "}
                Crates + {godownStockQty % Math.max(1, unitsPerCrate)} Loose{" "}
                {unitType}s
              </span>
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Product is Available for Indents &amp; Billing</span>
              </label>
            </div>
          </div>

          {/* 4-Side Multi-Angle Product Pictures Upload (/uploads/products via Multer) */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              📷 Upload Product Pictures from All 4 Sides (Stored in{" "}
              <code className="font-mono text-indigo-600">
                /uploads/products
              </code>
              )
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  1. Front Side Image
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) =>
                    setFrontImageFile(e.target.files?.[0] || null)
                  }
                  className="w-full text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  2. Back Side Image
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) =>
                    setBackImageFile(e.target.files?.[0] || null)
                  }
                  className="w-full text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  3. Left Side Image
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) =>
                    setLeftImageFile(e.target.files?.[0] || null)
                  }
                  className="w-full text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  4. Right / Nutrition Side Image
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) =>
                    setRightImageFile(e.target.files?.[0] || null)
                  }
                  className="w-full text-[11px]"
                />
              </div>
            </div>
          </div>

          </div>
          <div className="shrink-0 flex justify-end gap-2 px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              Save Product &amp; Upload Pictures
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
