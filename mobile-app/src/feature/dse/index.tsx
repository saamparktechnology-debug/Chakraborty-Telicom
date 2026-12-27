import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Keyboard,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { AppHeader } from "../../components/AppHeader";
import { useAuthStore } from "../../store/useAuthStore";
import { useDseWorkspace } from "./hooks/useDseWorkspace";
import { DseActiveTab, RetailerOrder } from "./types/dse.types";
import { ThermalReceiptModal } from "./components/ThermalReceiptModal";
import { ProductImageZoomModal } from "../../components/ProductImageZoomModal";

type BillMode = "SPOT_BILL" | "SETTLE_INDENT" | "COLLECT_DUE" | "INVOICES";

function getTomorrowIso(): string {
  const d = new Date(Date.now() + 86400000);
  return d.toISOString().slice(0, 10);
}

export default function DseFeatureScreen() {
  const theme = useAuthStore((s) => s.theme);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const user = useAuthStore((s) => s.user);
  const isDark = theme === "dark";
  const [zoomImage, setZoomImage] = useState<{ uri: string; title: string } | null>(null);

  const backendOrigin = apiBaseUrl.replace(/\/api\/?$/, "");
  const resolveImageUrl = (relPath?: string | null) => {
    if (!relPath) return null;
    if (relPath.startsWith("http://") || relPath.startsWith("https://")) return relPath;
    return `${backendOrigin}${relPath.startsWith("/") ? "" : "/"}${relPath}`;
  };

  const {
    activeTab,
    setActiveTab,
    products,
    vehicleStockMap,
    retailers,
    customers,
    orders,
    oneTimeOrders,
    eodCash,
    loading,
    submitting,
    error,
    feedback,
    setError,
    setFeedback,
    refresh,
    submitIndent,
    submitInstantBill,
    submitSpotBill,
    submitUpdateInvoice,
    submitCollectDue,
    submitCustomerDrop,
    submitDeliverOneTimeOrder,
    submitOnboardParty,
  } = useDseWorkspace();

  // Sub-mode inside BILLING tab
  const [billMode, setBillMode] = useState<BillMode>("SPOT_BILL");
  const [isGstBill, setIsGstBill] = useState<boolean>(true);
  const [customerDropGst, setCustomerDropGst] = useState<boolean>(false);

  // Selected Retailer / Order / Edit Invoice state
  const [selectedRetailerId, setSelectedRetailerId] = useState<string>("");
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [cratesMap, setCratesMap] = useState<Record<string, string>>({});
  const [looseMap, setLooseMap] = useState<Record<string, string>>({});
  const [paidUpi, setPaidUpi] = useState<string>("");
  const [paidCash, setPaidCash] = useState<string>("");
  const [billNotes, setBillNotes] = useState<string>("");

  // Thermal Receipt Modal & Last Billed Order
  const [receiptOrder, setReceiptOrder] = useState<RetailerOrder | null>(null);
  const [lastBilledOrder, setLastBilledOrder] = useState<RetailerOrder | null>(
    null,
  );

  // Next-day Indent Date
  const [indentDate, setIndentDate] = useState<string>(getTomorrowIso);

  // Onboarding state
  const dseConnectionType = user?.dseConnectionType || "BOTH";
  const dseCategoryScope = user?.productCategoryScope || "BOTH";
  const [onboardRole, setOnboardRole] = useState<"RETAILER" | "CUSTOMER">(
    dseConnectionType === "HOME" ? "CUSTOMER" : "RETAILER",
  );
  const [partyName, setPartyName] = useState("");
  const [partyShop, setPartyShop] = useState("");
  const [partyPhone, setPartyPhone] = useState("");
  const [partyAddress, setPartyAddress] = useState("");
  const [partyPassword, setPartyPassword] = useState("");
  const [showPartyPassword, setShowPartyPassword] = useState(false);
  const [onboardError, setOnboardError] = useState<string | null>(null);
  const [subProductId, setSubProductId] = useState("");
  const [subDailyQty, setSubDailyQty] = useState("2");

  const activeRetailer = useMemo(() => {
    return (
      retailers.find((r) => r.id === selectedRetailerId) || retailers[0] || null
    );
  }, [retailers, selectedRetailerId]);

  const pendingIndents = useMemo(
    () => orders.filter((o) => o.status === "INDENTED"),
    [orders],
  );

  const deliveredInvoices = useMemo(
    () => orders.filter((o) => o.status === "DELIVERED"),
    [orders],
  );

  const activeIndentOrder = useMemo(() => {
    return (
      pendingIndents.find((o) => o.id === selectedOrderId) ||
      pendingIndents[0] ||
      null
    );
  }, [pendingIndents, selectedOrderId]);

  const editingOrder = useMemo(() => {
    if (!editingOrderId) return null;
    return deliveredInvoices.find((o) => o.id === editingOrderId) || null;
  }, [deliveredInvoices, editingOrderId]);

  const getAvailableVehicleUnits = (productId: string): number => {
    return vehicleStockMap[productId]?.liveQty ?? 0;
  };

  const formatStockBadge = (qty: number, unitsPerCrate: number) => {
    const upc = Math.max(1, unitsPerCrate);
    const c = Math.floor(qty / upc);
    const l = qty % upc;
    return `${qty} units (${c}C + ${l}L)`;
  };

  // Map of productId -> previously billed deliveredQty when editing an invoice
  const editingOldQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    if (!editingOrder) return map;
    for (const item of editingOrder.items) {
      map[item.productId] = item.deliveredQty;
    }
    return map;
  }, [editingOrder]);

  // Spot Bill / Edit Invoice Live Calculation
  const spotCalculation = useMemo(() => {
    let enteredTotal = 0;
    let taxableTotal = 0;
    let gstTotal = 0;

    for (const p of products) {
      const c = parseInt(cratesMap[p.id] || "0", 10) || 0;
      const l = parseInt(looseMap[p.id] || "0", 10) || 0;
      const units = c * p.unitsPerCrate + l;
      if (units <= 0) continue;

      const lineAmt = units * p.retailerPrice;
      enteredTotal += lineAmt;

      if (isGstBill && p.gstPercentage > 0) {
        const lineTaxable = (lineAmt * 100) / (100 + p.gstPercentage);
        const lineGst = lineAmt - lineTaxable;
        taxableTotal += lineTaxable;
        gstTotal += lineGst;
      } else {
        taxableTotal += lineAmt;
      }
    }

    const prevDue = editingOrder
      ? editingOrder.previousDueSnapshot
      : activeRetailer?.currentRunningDue || 0;
    const upi = parseFloat(paidUpi || "0") || 0;
    const cash = parseFloat(paidCash || "0") || 0;
    const closingDue = prevDue + enteredTotal - (upi + cash);

    return {
      prevDue,
      enteredTotal,
      taxableTotal,
      gstTotal,
      closingDue,
    };
  }, [
    products,
    cratesMap,
    looseMap,
    isGstBill,
    activeRetailer,
    editingOrder,
    paidUpi,
    paidCash,
  ]);

  const resetBillingInputs = () => {
    setCratesMap({});
    setLooseMap({});
    setPaidUpi("");
    setPaidCash("");
    setBillNotes("");
    setSelectedOrderId("");
    setEditingOrderId(null);
  };

  const resetOnboardInputs = () => {
    setPartyName("");
    setPartyShop("");
    setPartyPhone("");
    setPartyAddress("");
    setPartyPassword("");
    setShowPartyPassword(false);
    setSubProductId("");
    setSubDailyQty("2");
    setOnboardError(null);
  };

  const handleTabChange = (nextTab: DseActiveTab) => {
    resetBillingInputs();
    resetOnboardInputs();
    setIndentDate(getTomorrowIso());
    setError(null);
    setFeedback(null);
    setActiveTab(nextTab);
  };

  const handleBillModeChange = (nextMode: BillMode) => {
    resetBillingInputs();
    setError(null);
    setBillMode(nextMode);
  };

  const handleOnboardRoleChange = (nextRole: "RETAILER" | "CUSTOMER") => {
    resetOnboardInputs();
    setError(null);
    if (dseConnectionType === "HOME" && nextRole === "RETAILER") return;
    if (dseConnectionType === "RETAIL" && nextRole === "CUSTOMER") return;
    setOnboardRole(nextRole);
  };

  const startEditingInvoice = (ord: RetailerOrder) => {
    setReceiptOrder(null);
    setError(null);
    setFeedback(null);

    const nextCrates: Record<string, string> = {};
    const nextLoose: Record<string, string> = {};

    for (const item of ord.items) {
      if (item.deliveredQty <= 0) continue;
      const prod = products.find((p) => p.id === item.productId);
      const upc = Math.max(1, prod?.unitsPerCrate || 24);
      const crates = Math.floor(item.deliveredQty / upc);
      const loose = item.deliveredQty % upc;
      if (crates > 0) nextCrates[item.productId] = String(crates);
      if (loose > 0) nextLoose[item.productId] = String(loose);
    }

    setActiveTab("BILLING");
    setBillMode("INVOICES");
    setEditingOrderId(ord.id);
    setIsGstBill(Boolean(ord.isGstBill));
    setCratesMap(nextCrates);
    setLooseMap(nextLoose);
    setPaidUpi(ord.paidUpi > 0 ? String(ord.paidUpi) : "");
    setPaidCash(ord.paidCash > 0 ? String(ord.paidCash) : "");
    setBillNotes("");
  };

  const handleSpotBillSubmit = async () => {
    if (!activeRetailer) return;
    Keyboard.dismiss();
    const deliveredItems = products.map((p) => ({
      productId: p.id,
      cratesQty: parseInt(cratesMap[p.id] || "0", 10) || 0,
      looseUnitsQty: parseInt(looseMap[p.id] || "0", 10) || 0,
      unitsPerCrate: p.unitsPerCrate,
    }));
    const createdOrder = await submitSpotBill({
      retailerId: activeRetailer.id,
      isGstBill,
      deliveredItems,
      paidUpi: parseFloat(paidUpi || "0") || 0,
      paidCash: parseFloat(paidCash || "0") || 0,
      notes: billNotes.trim() || undefined,
    });
    if (createdOrder) {
      resetBillingInputs();
      setLastBilledOrder(createdOrder);
      setReceiptOrder(createdOrder);
    }
  };

  const handleSettleIndentSubmit = async () => {
    if (!activeIndentOrder) return;
    Keyboard.dismiss();
    const deliveredItems = activeIndentOrder.items.map((item) => {
      const prod = products.find((p) => p.id === item.productId);
      const upc = prod?.unitsPerCrate || 24;
      const hasCustom =
        cratesMap[item.productId] !== undefined ||
        looseMap[item.productId] !== undefined;
      const totalUnits = hasCustom
        ? (parseInt(cratesMap[item.productId] || "0", 10) || 0) * upc +
          (parseInt(looseMap[item.productId] || "0", 10) || 0)
        : item.indentedQty;
      return {
        productId: item.productId,
        cratesQty: 0,
        looseUnitsQty: totalUnits,
        totalUnits,
      };
    });

    const settledOrder = await submitInstantBill({
      orderId: activeIndentOrder.id,
      isGstBill,
      deliveredItems,
      paidUpi: parseFloat(paidUpi || "0") || 0,
      paidCash: parseFloat(paidCash || "0") || 0,
      notes: billNotes.trim() || undefined,
    });
    if (settledOrder) {
      resetBillingInputs();
      setLastBilledOrder(settledOrder);
      setReceiptOrder(settledOrder);
    }
  };

  const handleUpdateInvoiceSubmit = async () => {
    if (!editingOrder) return;
    Keyboard.dismiss();
    const deliveredItems = products.map((p) => ({
      productId: p.id,
      cratesQty: parseInt(cratesMap[p.id] || "0", 10) || 0,
      looseUnitsQty: parseInt(looseMap[p.id] || "0", 10) || 0,
      unitsPerCrate: p.unitsPerCrate,
    }));

    const updatedOrder = await submitUpdateInvoice({
      orderId: editingOrder.id,
      isGstBill,
      deliveredItems,
      paidUpi: parseFloat(paidUpi || "0") || 0,
      paidCash: parseFloat(paidCash || "0") || 0,
      notes: billNotes.trim() || undefined,
    });
    if (updatedOrder) {
      resetBillingInputs();
      setLastBilledOrder(updatedOrder);
      setReceiptOrder(updatedOrder);
    }
  };

  const handleCollectDueSubmit = async () => {
    if (!activeRetailer) return;
    Keyboard.dismiss();
    const ok = await submitCollectDue({
      retailerId: activeRetailer.id,
      paidUpi: parseFloat(paidUpi || "0") || 0,
      paidCash: parseFloat(paidCash || "0") || 0,
      notes: billNotes.trim() || undefined,
    });
    if (ok) {
      resetBillingInputs();
    }
  };

  const handleCreateIndentSubmit = async () => {
    if (!activeRetailer) return;
    Keyboard.dismiss();
    const items = products.map((p) => ({
      productId: p.id,
      cratesQty: parseInt(cratesMap[p.id] || "0", 10) || 0,
      looseUnitsQty: parseInt(looseMap[p.id] || "0", 10) || 0,
      unitsPerCrate: p.unitsPerCrate,
    }));
    const ok = await submitIndent({
      retailerId: activeRetailer.id,
      deliveryDate: indentDate,
      items,
    });
    if (ok) {
      resetBillingInputs();
      setIndentDate(getTomorrowIso());
    }
  };

  const cardBg = isDark ? "#1E293B" : "#FFFFFF";
  const textPrimary = isDark ? "#F8FAFC" : "#0F172A";
  const textSecondary = isDark ? "#94A3B8" : "#64748B";
  const borderCol = isDark ? "#334155" : "#E2E8F0";
  const inputBg = isDark ? "#0F172A" : "#F8FAFC";

  const renderProductThumb = (imgPath: string | null | undefined, name: string, category: string) => {
    const uri = resolveImageUrl(imgPath);
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        disabled={!uri}
        onPress={() => uri && setZoomImage({ uri, title: name })}
        style={[
          styles.dseProdImgBox,
          {
            backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
            borderColor: borderCol,
          },
        ]}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.dseProdImg}
            resizeMode="contain"
          />
        ) : (
          <Text style={{ fontSize: 10, fontWeight: "900", color: "#4F46E5" }}>
            {category.slice(0, 4).toUpperCase()}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  const ALL_TABS: Array<{ key: DseActiveTab; label: string }> = [
    { key: "BILLING", label: "⚡ Instant Bill & Due" },
    {
      key: "DROPS",
      label:
        oneTimeOrders.length > 0
          ? `🥛 B2C Drops (${oneTimeOrders.length} Extra)`
          : "🥛 B2C Milk Drop",
    },
    { key: "INDENT", label: "📦 Next-Day Indent" },
    { key: "BEAT", label: "🚚 My Vehicle Stock" },
    { key: "ONBOARD", label: "＋ Onboard Party" },
  ];

  const TABS = ALL_TABS.filter((t) => {
    if (dseConnectionType === "HOME") {
      return t.key !== "BILLING" && t.key !== "INDENT";
    }
    if (dseConnectionType === "RETAIL") {
      return t.key !== "DROPS";
    }
    return true;
  });

  const connectionLabel =
    dseConnectionType === "HOME"
      ? "Home Beat"
      : dseConnectionType === "RETAIL"
        ? "Retail Beat"
        : "Home & Retail";
  const scopeLabel =
    dseCategoryScope === "DAIRY"
      ? "Dairy Only"
      : dseCategoryScope === "BEVERAGES"
        ? "Beverages Only"
        : "Dairy & Beverages";

  const BILL_MODES: ReadonlyArray<readonly [BillMode, string]> = [
    ["SPOT_BILL", "Spot Bill"],
    ["SETTLE_INDENT", "Settle Indent"],
    ["INVOICES", `Invoices (${deliveredInvoices.length})`],
    ["COLLECT_DUE", "Collect Due"],
  ];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: isDark ? "#0F172A" : "#F8FAFC" }]}
      edges={["top", "left", "right"]}
    >
      <AppHeader
        roleBadge="DSE PORTAL"
        subtitle={`${connectionLabel} • ${scopeLabel}`}
      />

      {/* Horizontal Top Pill Tabs */}
      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScroll}
        >
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => handleTabChange(t.key)}
                style={[
                  styles.tabPill,
                  active
                    ? styles.tabPillActive
                    : {
                        backgroundColor: cardBg,
                        borderColor: borderCol,
                        borderWidth: 1,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    { color: active ? "#FFFFFF" : textPrimary },
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <KeyboardAwareScrollView
        style={styles.keyboardScroll}
        contentContainerStyle={styles.scrollBody}
        enableOnAndroid={true}
        enableAutomaticScroll={true}
        extraHeight={180}
        extraScrollHeight={120}
        keyboardOpeningTime={250}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={refresh} />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {feedback ? (
          <View style={styles.feedbackBanner}>
            <Text style={[styles.feedbackText, { flex: 1 }]}>{feedback}</Text>
            {lastBilledOrder && activeTab === "BILLING" ? (
              <TouchableOpacity
                onPress={() => setReceiptOrder(lastBilledOrder)}
                style={styles.quickPrintPill}
              >
                <Text style={styles.quickPrintPillText}>🖨️ Print Bill</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* TAB 1: INSTANT BILLING, SPOT BILL, INVOICES & DUE COLLECTION */}
        {activeTab === "BILLING" && (
          <View
            style={[
              styles.card,
              { backgroundColor: cardBg, borderColor: borderCol },
            ]}
          >
            {/* Sub-mode switcher */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.subModeScroll}
              style={{ marginBottom: 14 }}
            >
              {BILL_MODES.map(([key, label]) => {
                const active = billMode === key;
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => handleBillModeChange(key)}
                    style={[
                      styles.subModeChip,
                      active
                        ? { backgroundColor: "#E11D48" }
                        : {
                            backgroundColor: inputBg,
                            borderColor: borderCol,
                            borderWidth: 1,
                          },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: active ? "#FFFFFF" : textSecondary,
                      }}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* GST vs Non-GST Billing Mode Toggle */}
            {(billMode === "SPOT_BILL" ||
              billMode === "SETTLE_INDENT" ||
              (billMode === "INVOICES" && editingOrder)) && (
              <View
                style={[
                  styles.gstToggleBox,
                  { backgroundColor: inputBg, borderColor: borderCol },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "800",
                    color: textPrimary,
                  }}
                >
                  Billing Mode:
                </Text>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => setIsGstBill(true)}
                    style={[
                      styles.gstPill,
                      isGstBill && { backgroundColor: "#4F46E5" },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: isGstBill ? "#FFFFFF" : textSecondary,
                      }}
                    >
                      GST Bill (Incl.)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setIsGstBill(false)}
                    style={[
                      styles.gstPill,
                      !isGstBill && { backgroundColor: "#059669" },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: !isGstBill ? "#FFFFFF" : textSecondary,
                      }}
                    >
                      Non-GST Bill
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Retailer Selector */}
            {(billMode === "SPOT_BILL" || billMode === "COLLECT_DUE") && (
              <>
                <Text style={[styles.sectionLabel, { color: textPrimary }]}>
                  Select Retailer Shop
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 14 }}
                >
                  {retailers.map((r) => {
                    const selected = activeRetailer?.id === r.id;
                    return (
                      <TouchableOpacity
                        key={r.id}
                        onPress={() => setSelectedRetailerId(r.id)}
                        style={[
                          styles.shopChip,
                          selected
                            ? {
                                backgroundColor: "#E11D48",
                                borderColor: "#E11D48",
                              }
                            : {
                                backgroundColor: inputBg,
                                borderColor: borderCol,
                              },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: "800",
                            color: selected ? "#FFFFFF" : textPrimary,
                          }}
                        >
                          {r.shopName} (Due: ₹{r.currentRunningDue.toFixed(0)})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* MODE A: SPOT DELIVERY BILL */}
            {billMode === "SPOT_BILL" && (
              <>
                {products.map((p) => {
                  const availUnits = getAvailableVehicleUnits(p.id);
                  const enteredCrates =
                    parseInt(cratesMap[p.id] || "0", 10) || 0;
                  const enteredLoose = parseInt(looseMap[p.id] || "0", 10) || 0;
                  const requestedUnits =
                    enteredCrates * p.unitsPerCrate + enteredLoose;
                  const exceedsStock = requestedUnits > availUnits;

                  return (
                    <View
                      key={p.id}
                      style={[
                        styles.productRow,
                        { borderBottomColor: borderCol },
                      ]}
                    >
                      {renderProductThumb(p.imageFrontUrl || p.imageUrl, p.name, p.category)}
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[styles.prodName, { color: textPrimary }]}>
                          {p.name}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11.5,
                            color: textSecondary,
                            marginTop: 2,
                          }}
                        >
                          ₹{p.retailerPrice.toFixed(2)}/{p.unitType} |{" "}
                          {p.unitsPerCrate}/crate
                          {isGstBill && p.gstPercentage > 0
                            ? ` • GST ${p.gstPercentage}%`
                            : ""}
                        </Text>

                        <View
                          style={[
                            styles.stockBadge,
                            availUnits > 0 && !exceedsStock
                              ? styles.stockBadgeOk
                              : styles.stockBadgeLow,
                          ]}
                        >
                          <Text
                            style={[
                              styles.stockBadgeText,
                              availUnits > 0 && !exceedsStock
                                ? { color: "#047857" }
                                : { color: "#B91C1C" },
                            ]}
                          >
                            🚚 Vehicle Stock:{" "}
                            {formatStockBadge(availUnits, p.unitsPerCrate)}
                            {requestedUnits > 0
                              ? ` • Billing: ${requestedUnits}`
                              : ""}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.qtyInputsBox}>
                        <TextInput
                          value={cratesMap[p.id] || ""}
                          onChangeText={(v) =>
                            setCratesMap((prev) => ({
                              ...prev,
                              [p.id]: v.replace(/[^0-9]/g, ""),
                            }))
                          }
                          keyboardType="number-pad"
                          placeholder="Crates"
                          placeholderTextColor="#94A3B8"
                          style={[
                            styles.qtyInput,
                            {
                              backgroundColor: inputBg,
                              color: textPrimary,
                              borderColor: exceedsStock ? "#EF4444" : borderCol,
                            },
                          ]}
                        />
                        <TextInput
                          value={looseMap[p.id] || ""}
                          onChangeText={(v) =>
                            setLooseMap((prev) => ({
                              ...prev,
                              [p.id]: v.replace(/[^0-9]/g, ""),
                            }))
                          }
                          keyboardType="number-pad"
                          placeholder="Loose"
                          placeholderTextColor="#94A3B8"
                          style={[
                            styles.qtyInput,
                            {
                              backgroundColor: inputBg,
                              color: textPrimary,
                              borderColor: exceedsStock ? "#EF4444" : borderCol,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}

                {/* Summary Card */}
                <View
                  style={[
                    styles.summaryBox,
                    { backgroundColor: inputBg, borderColor: borderCol },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, color: textSecondary }}>
                    Previous Running Due: ₹{spotCalculation.prevDue.toFixed(2)}
                  </Text>
                  {isGstBill ? (
                    <>
                      <Text
                        style={{
                          fontSize: 12,
                          color: textSecondary,
                          marginTop: 2,
                        }}
                      >
                        Taxable Base: ₹{spotCalculation.taxableTotal.toFixed(2)}{" "}
                        + Single GST: ₹{spotCalculation.gstTotal.toFixed(2)}
                      </Text>
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "700",
                          color: textPrimary,
                          marginTop: 2,
                        }}
                      >
                        Spot GST Bill Amount (Base + GST): ₹
                        {spotCalculation.enteredTotal.toFixed(2)}
                      </Text>
                    </>
                  ) : (
                    <Text
                      style={{
                        fontSize: 12.5,
                        color: textSecondary,
                        marginTop: 2,
                      }}
                    >
                      Spot Non-GST Bill Amount: ₹
                      {spotCalculation.enteredTotal.toFixed(2)}
                    </Text>
                  )}
                  <Text style={styles.closingDueHighlight}>
                    Projected Closing Due: ₹
                    {spotCalculation.closingDue.toFixed(2)}
                  </Text>
                </View>

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Paid via UPI (₹)
                </Text>
                <TextInput
                  value={paidUpi}
                  onChangeText={setPaidUpi}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Paid via Cash (₹)
                </Text>
                <TextInput
                  value={paidCash}
                  onChangeText={setPaidCash}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Notes (Optional)
                </Text>
                <TextInput
                  value={billNotes}
                  onChangeText={setBillNotes}
                  placeholder="Optional remark or payment reference"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <TouchableOpacity
                  onPress={handleSpotBillSubmit}
                  disabled={submitting}
                  style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      Post Atomic {isGstBill ? "GST" : "Non-GST"} Spot Bill &amp;
                      Print Receipt
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* MODE B: SETTLE INDENT */}
            {billMode === "SETTLE_INDENT" && (
              <>
                {pendingIndents.length === 0 ? (
                  <Text
                    style={{
                      fontSize: 13,
                      color: textSecondary,
                      paddingVertical: 16,
                    }}
                  >
                    No pending INDENTED orders found. Use Spot Bill to bill
                    directly.
                  </Text>
                ) : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ marginBottom: 12 }}
                    >
                      {pendingIndents.map((ord) => {
                        const selected = activeIndentOrder?.id === ord.id;
                        return (
                          <TouchableOpacity
                            key={ord.id}
                            onPress={() => {
                              setSelectedOrderId(ord.id);
                              setCratesMap({});
                              setLooseMap({});
                              setPaidUpi("");
                              setPaidCash("");
                              setBillNotes("");
                            }}
                            style={[
                              styles.shopChip,
                              selected
                                ? {
                                    backgroundColor: "#E11D48",
                                    borderColor: "#E11D48",
                                  }
                                : {
                                    backgroundColor: inputBg,
                                    borderColor: borderCol,
                                  },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: "800",
                                color: selected ? "#FFFFFF" : textPrimary,
                              }}
                            >
                              {ord.retailerShopName} ({ord.invoiceNumber})
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>

                    {activeIndentOrder?.items.map((item) => {
                      const prod = products.find(
                        (p) => p.id === item.productId,
                      );
                      const upc = prod?.unitsPerCrate || 24;
                      const availUnits = getAvailableVehicleUnits(
                        item.productId,
                      );
                      return (
                        <View
                          key={item.productId}
                          style={[
                            styles.productRow,
                            { borderBottomColor: borderCol },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[styles.prodName, { color: textPrimary }]}
                            >
                              {item.productName}
                            </Text>
                            <Text
                              style={{ fontSize: 11.5, color: textSecondary }}
                            >
                              Indented: {item.indentedQty} units • Rate: ₹
                              {item.unitPrice.toFixed(2)}
                            </Text>
                            <View
                              style={[
                                styles.stockBadge,
                                availUnits >= item.indentedQty
                                  ? styles.stockBadgeOk
                                  : styles.stockBadgeLow,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.stockBadgeText,
                                  availUnits >= item.indentedQty
                                    ? { color: "#047857" }
                                    : { color: "#B91C1C" },
                                ]}
                              >
                                🚚 Vehicle Stock:{" "}
                                {formatStockBadge(availUnits, upc)}
                              </Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Paid via UPI (₹)
                    </Text>
                    <TextInput
                      value={paidUpi}
                      onChangeText={setPaidUpi}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Paid via Cash (₹)
                    </Text>
                    <TextInput
                      value={paidCash}
                      onChangeText={setPaidCash}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Notes (Optional)
                    </Text>
                    <TextInput
                      value={billNotes}
                      onChangeText={setBillNotes}
                      placeholder="Optional remark"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <TouchableOpacity
                      onPress={handleSettleIndentSubmit}
                      disabled={submitting}
                      style={[
                        styles.primaryBtn,
                        submitting && { opacity: 0.7 },
                      ]}
                    >
                      {submitting ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          Convert Indent to {isGstBill ? "GST" : "Non-GST"} Bill
                          &amp; Print Receipt
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}

            {/* MODE C: RECENT INVOICES — EDIT INVOICE & THERMAL PRINT */}
            {billMode === "INVOICES" && (
              <>
                {editingOrder ? (
                  <>
                    <View
                      style={[
                        styles.editBanner,
                        {
                          backgroundColor: isDark ? "#312E81" : "#EEF2FF",
                          borderColor: isDark ? "#4F46E5" : "#C7D2FE",
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "800",
                            color: isDark ? "#C7D2FE" : "#4338CA",
                            textTransform: "uppercase",
                          }}
                        >
                          Editing Invoice
                        </Text>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "900",
                            color: isDark ? "#FFFFFF" : "#1E1B4B",
                            marginTop: 2,
                          }}
                        >
                          {editingOrder.invoiceNumber} •{" "}
                          {editingOrder.retailerShopName}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={resetBillingInputs}
                        style={styles.cancelEditBtn}
                      >
                        <Text
                          style={{
                            color: "#FFFFFF",
                            fontSize: 11.5,
                            fontWeight: "800",
                          }}
                        >
                          Cancel
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {products.map((p) => {
                      const prevQtyOnBill = editingOldQtyMap[p.id] || 0;
                      const maxAvailUnits =
                        getAvailableVehicleUnits(p.id) + prevQtyOnBill;
                      const enteredCrates =
                        parseInt(cratesMap[p.id] || "0", 10) || 0;
                      const enteredLoose =
                        parseInt(looseMap[p.id] || "0", 10) || 0;
                      const requestedUnits =
                        enteredCrates * p.unitsPerCrate + enteredLoose;
                      const exceedsStock = requestedUnits > maxAvailUnits;

                      return (
                        <View
                          key={p.id}
                          style={[
                            styles.productRow,
                            { borderBottomColor: borderCol },
                          ]}
                        >
                          {renderProductThumb(p.imageFrontUrl || p.imageUrl, p.name, p.category)}
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text
                              style={[styles.prodName, { color: textPrimary }]}
                            >
                              {p.name}
                            </Text>
                            <Text
                              style={{
                                fontSize: 11.5,
                                color: textSecondary,
                                marginTop: 2,
                              }}
                            >
                              ₹{p.retailerPrice.toFixed(2)}/{p.unitType} |{" "}
                              {p.unitsPerCrate}/crate
                              {prevQtyOnBill > 0
                                ? ` • Was: ${prevQtyOnBill}`
                                : ""}
                            </Text>

                            <View
                              style={[
                                styles.stockBadge,
                                !exceedsStock
                                  ? styles.stockBadgeOk
                                  : styles.stockBadgeLow,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.stockBadgeText,
                                  !exceedsStock
                                    ? { color: "#047857" }
                                    : { color: "#B91C1C" },
                                ]}
                              >
                                Max Billable:{" "}
                                {formatStockBadge(
                                  maxAvailUnits,
                                  p.unitsPerCrate,
                                )}
                                {requestedUnits > 0
                                  ? ` • New: ${requestedUnits}`
                                  : ""}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.qtyInputsBox}>
                            <TextInput
                              value={cratesMap[p.id] || ""}
                              onChangeText={(v) =>
                                setCratesMap((prev) => ({
                                  ...prev,
                                  [p.id]: v.replace(/[^0-9]/g, ""),
                                }))
                              }
                              keyboardType="number-pad"
                              placeholder="Crates"
                              placeholderTextColor="#94A3B8"
                              style={[
                                styles.qtyInput,
                                {
                                  backgroundColor: inputBg,
                                  color: textPrimary,
                                  borderColor: exceedsStock
                                    ? "#EF4444"
                                    : borderCol,
                                },
                              ]}
                            />
                            <TextInput
                              value={looseMap[p.id] || ""}
                              onChangeText={(v) =>
                                setLooseMap((prev) => ({
                                  ...prev,
                                  [p.id]: v.replace(/[^0-9]/g, ""),
                                }))
                              }
                              keyboardType="number-pad"
                              placeholder="Loose"
                              placeholderTextColor="#94A3B8"
                              style={[
                                styles.qtyInput,
                                {
                                  backgroundColor: inputBg,
                                  color: textPrimary,
                                  borderColor: exceedsStock
                                    ? "#EF4444"
                                    : borderCol,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}

                    <View
                      style={[
                        styles.summaryBox,
                        { backgroundColor: inputBg, borderColor: borderCol },
                      ]}
                    >
                      <Text style={{ fontSize: 12.5, color: textSecondary }}>
                        Previous Due Snapshot: ₹
                        {spotCalculation.prevDue.toFixed(2)}
                      </Text>
                      {isGstBill ? (
                        <Text
                          style={{
                            fontSize: 12,
                            color: textSecondary,
                            marginTop: 2,
                          }}
                        >
                          Taxable: ₹{spotCalculation.taxableTotal.toFixed(2)} +
                          GST: ₹{spotCalculation.gstTotal.toFixed(2)}
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "700",
                          color: textPrimary,
                          marginTop: 2,
                        }}
                      >
                        Updated Bill Total: ₹
                        {spotCalculation.enteredTotal.toFixed(2)}
                      </Text>
                      <Text style={styles.closingDueHighlight}>
                        Updated Closing Due: ₹
                        {spotCalculation.closingDue.toFixed(2)}
                      </Text>
                    </View>

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Paid via UPI (₹)
                    </Text>
                    <TextInput
                      value={paidUpi}
                      onChangeText={setPaidUpi}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Paid via Cash (₹)
                    </Text>
                    <TextInput
                      value={paidCash}
                      onChangeText={setPaidCash}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                      Edit Reason / Notes (Optional)
                    </Text>
                    <TextInput
                      value={billNotes}
                      onChangeText={setBillNotes}
                      placeholder="e.g. Corrected quantity or payment split"
                      placeholderTextColor="#94A3B8"
                      style={[
                        styles.fullInput,
                        {
                          backgroundColor: inputBg,
                          color: textPrimary,
                          borderColor: borderCol,
                        },
                      ]}
                    />

                    <TouchableOpacity
                      onPress={handleUpdateInvoiceSubmit}
                      disabled={submitting}
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: "#4F46E5" },
                        submitting && { opacity: 0.7 },
                      ]}
                    >
                      {submitting ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          Save Updated Invoice &amp; Reprint Thermal Bill
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text style={[styles.sectionLabel, { color: textPrimary }]}>
                      Delivered Invoices — Edit or Thermal Print
                    </Text>
                    {deliveredInvoices.length === 0 ? (
                      <Text
                        style={{
                          fontSize: 13,
                          color: textSecondary,
                          paddingVertical: 16,
                        }}
                      >
                        No delivered invoices yet. Post a Spot Bill or settle an
                        indent to see invoices here.
                      </Text>
                    ) : (
                      deliveredInvoices.map((ord) => {
                        const paidTotal = ord.paidUpi + ord.paidCash;
                        const activeItemCount = ord.items.filter(
                          (i) => i.deliveredQty > 0,
                        ).length;

                        return (
                          <View
                            key={ord.id}
                            style={[
                              styles.invoiceCard,
                              {
                                backgroundColor: inputBg,
                                borderColor: borderCol,
                              },
                            ]}
                          >
                            <View style={styles.invoiceHeaderRow}>
                              <View style={{ flex: 1 }}>
                                <Text
                                  style={{
                                    fontSize: 13.5,
                                    fontWeight: "900",
                                    color: textPrimary,
                                  }}
                                >
                                  {ord.retailerShopName}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: "700",
                                    color: textSecondary,
                                    marginTop: 2,
                                  }}
                                >
                                  {ord.invoiceNumber} • {ord.deliveryDate} •{" "}
                                  {activeItemCount} item
                                  {activeItemCount === 1 ? "" : "s"}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.typeTag,
                                  {
                                    backgroundColor: ord.isGstBill
                                      ? "#EEF2FF"
                                      : "#ECFDF5",
                                  },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 10,
                                    fontWeight: "800",
                                    color: ord.isGstBill
                                      ? "#4338CA"
                                      : "#047857",
                                  }}
                                >
                                  {ord.isGstBill ? "GST" : "NON-GST"}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.invoiceMetricsRow}>
                              <Text
                                style={{
                                  fontSize: 12,
                                  color: textSecondary,
                                  fontWeight: "700",
                                }}
                              >
                                Bill: ₹{ord.subtotal.toFixed(2)}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 12,
                                  color: "#059669",
                                  fontWeight: "700",
                                }}
                              >
                                Paid: ₹{paidTotal.toFixed(2)}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 12,
                                  color: "#E11D48",
                                  fontWeight: "800",
                                }}
                              >
                                Due: ₹{ord.closingDue.toFixed(2)}
                              </Text>
                            </View>

                            <View style={styles.invoiceActionsRow}>
                              <TouchableOpacity
                                onPress={() => startEditingInvoice(ord)}
                                style={[
                                  styles.invoiceActionBtn,
                                  {
                                    backgroundColor: cardBg,
                                    borderColor: borderCol,
                                    borderWidth: 1,
                                  },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 12,
                                    fontWeight: "800",
                                    color: textPrimary,
                                  }}
                                >
                                  ✏️ Edit Invoice
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => setReceiptOrder(ord)}
                                style={[
                                  styles.invoiceActionBtn,
                                  { backgroundColor: "#E11D48" },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 12,
                                    fontWeight: "800",
                                    color: "#FFFFFF",
                                  }}
                                >
                                  🖨️ Thermal Print
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </>
                )}
              </>
            )}

            {/* MODE D: STANDALONE KHATA DUE COLLECTION */}
            {billMode === "COLLECT_DUE" && (
              <>
                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Paid via UPI (₹)
                </Text>
                <TextInput
                  value={paidUpi}
                  onChangeText={setPaidUpi}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Paid via Cash (₹)
                </Text>
                <TextInput
                  value={paidCash}
                  onChangeText={setPaidCash}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Notes (Optional)
                </Text>
                <TextInput
                  value={billNotes}
                  onChangeText={setBillNotes}
                  placeholder="Optional payment reference"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />

                <TouchableOpacity
                  onPress={handleCollectDueSubmit}
                  disabled={submitting}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: "#059669" },
                    submitting && { opacity: 0.7 },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      Record Khata Due Collection
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {/* TAB 2: B2C HOUSEHOLD MILK DROPS & 1-DAY EXTRA ORDERS */}
        {activeTab === "DROPS" && (
          <>
            {oneTimeOrders.length > 0 && (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: cardBg,
                    borderColor: "#F59E0B",
                    borderWidth: 1.5,
                    marginBottom: 14,
                  },
                ]}
              >
                <Text style={[styles.sectionLabel, { color: "#B45309" }]}>
                  📦 Pending 1-Day Extra Household Orders ({oneTimeOrders.length})
                </Text>
                <Text
                  style={{ fontSize: 11.5, color: textSecondary, marginBottom: 10 }}
                >
                  Households requested these one-time extra items (e.g., Curd,
                  Paneer). Tap Deliver to deduct customer wallet &amp; your vehicle
                  stock atomically.
                </Text>
                {oneTimeOrders.map((ord) => {
                  const avail = getAvailableVehicleUnits(ord.productId);
                  return (
                    <View
                      key={ord.id}
                      style={[
                        styles.customerDropCard,
                        { backgroundColor: inputBg, borderColor: borderCol },
                      ]}
                    >
                      {renderProductThumb(
                        ord.productImageUrl,
                        ord.productName,
                        ord.productType,
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.prodName, { color: textPrimary }]}>
                          {ord.customerName}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "800",
                            color: "#4F46E5",
                            marginTop: 2,
                          }}
                        >
                          {ord.productName} × {ord.quantity} (₹
                          {ord.totalAmount.toFixed(2)})
                        </Text>
                        <Text
                          style={{
                            fontSize: 11,
                            color: textSecondary,
                            marginTop: 2,
                          }}
                        >
                          Date: {ord.deliveryDate} • Vehicle Stock: {avail} units
                        </Text>
                        {ord.notes ? (
                          <Text
                            style={{
                              fontSize: 10.5,
                              color: textSecondary,
                              marginTop: 2,
                            }}
                          >
                            Note: {ord.notes}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        disabled={submitting}
                        onPress={() =>
                          submitDeliverOneTimeOrder(ord.id, customerDropGst)
                        }
                        style={[
                          styles.dropConfirmBtn,
                          { backgroundColor: "#D97706" },
                          submitting && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={styles.dropConfirmBtnText}>
                          ✓ Deliver
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
          <View
            style={[
              styles.card,
              { backgroundColor: cardBg, borderColor: borderCol },
            ]}
          >
            <View
              style={[
                styles.gstToggleBox,
                { backgroundColor: inputBg, borderColor: borderCol },
              ]}
            >
              <Text
                style={{ fontSize: 12, fontWeight: "800", color: textPrimary }}
              >
                Customer Drop Billing Mode:
              </Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity
                  onPress={() => setCustomerDropGst(true)}
                  style={[
                    styles.gstPill,
                    customerDropGst && { backgroundColor: "#4F46E5" },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "800",
                      color: customerDropGst ? "#FFFFFF" : textSecondary,
                    }}
                  >
                    GST Drop
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setCustomerDropGst(false)}
                  style={[
                    styles.gstPill,
                    !customerDropGst && { backgroundColor: "#059669" },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "800",
                      color: !customerDropGst ? "#FFFFFF" : textSecondary,
                    }}
                  >
                    Non-GST Drop
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {customers.map((c) => {
              const prodId = c.subscribedProductId || "";
              const prod = products.find((p) => p.id === prodId);
              const upc = prod?.unitsPerCrate || 24;
              const availUnits = prodId ? getAvailableVehicleUnits(prodId) : 0;
              const todayStr = new Date().toISOString().slice(0, 10);
              const isSkippedToday = c.skippedDates.includes(todayStr);

              return (
                <View
                  key={c.id}
                  style={[
                    styles.customerDropCard,
                    { backgroundColor: inputBg, borderColor: borderCol },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.prodName, { color: textPrimary }]}>
                      {c.name}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11.5,
                        color: textSecondary,
                        marginTop: 2,
                      }}
                    >
                      {c.subscribedProductName} × {c.dailySubscriptionQty}{" "}
                      pouches/day
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: "#059669",
                        marginTop: 3,
                      }}
                    >
                      Prepaid Wallet: ₹{c.walletBalance.toFixed(2)}
                    </Text>

                    {prodId ? (
                      <View
                        style={[
                          styles.stockBadge,
                          availUnits >= c.dailySubscriptionQty
                            ? styles.stockBadgeOk
                            : styles.stockBadgeLow,
                        ]}
                      >
                        <Text
                          style={[
                            styles.stockBadgeText,
                            availUnits >= c.dailySubscriptionQty
                              ? { color: "#047857" }
                              : { color: "#B91C1C" },
                          ]}
                        >
                          🚚 Your Vehicle Stock:{" "}
                          {formatStockBadge(availUnits, upc)}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <TouchableOpacity
                    disabled={submitting || isSkippedToday}
                    onPress={() =>
                      submitCustomerDrop({
                        customerId: c.id,
                        deliveredQty: c.dailySubscriptionQty,
                        isGstBill: customerDropGst,
                      })
                    }
                    style={[
                      styles.confirmDropBtn,
                      isSkippedToday && { backgroundColor: "#94A3B8" },
                    ]}
                  >
                    <Text
                      style={{
                        color: "#FFFFFF",
                        fontSize: 12,
                        fontWeight: "800",
                      }}
                    >
                      {isSkippedToday ? "Skipped Today" : "Confirm Drop"}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
          </>
        )}

        {/* TAB 3: NEXT-DAY INDENT */}
        {activeTab === "INDENT" && (
          <View
            style={[
              styles.card,
              { backgroundColor: cardBg, borderColor: borderCol },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: textPrimary }]}>
              Punch Next-Day Retailer Indent ({indentDate})
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 12 }}
            >
              {retailers.map((r) => {
                const selected = activeRetailer?.id === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => setSelectedRetailerId(r.id)}
                    style={[
                      styles.shopChip,
                      selected
                        ? { backgroundColor: "#4F46E5", borderColor: "#4F46E5" }
                        : { backgroundColor: inputBg, borderColor: borderCol },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: selected ? "#FFFFFF" : textPrimary,
                      }}
                    >
                      {r.shopName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {products.map((p) => (
              <View
                key={p.id}
                style={[styles.productRow, { borderBottomColor: borderCol }]}
              >
                {renderProductThumb(p.imageFrontUrl || p.imageUrl, p.name, p.category)}
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.prodName, { color: textPrimary }]}>
                    {p.name}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: textSecondary }}>
                    ₹{p.retailerPrice.toFixed(2)}/{p.unitType} •{" "}
                    {p.unitsPerCrate}/crate
                  </Text>
                </View>
                <View style={styles.qtyInputsBox}>
                  <TextInput
                    value={cratesMap[p.id] || ""}
                    onChangeText={(v) =>
                      setCratesMap((prev) => ({
                        ...prev,
                        [p.id]: v.replace(/[^0-9]/g, ""),
                      }))
                    }
                    keyboardType="number-pad"
                    placeholder="Crates"
                    placeholderTextColor="#94A3B8"
                    style={[
                      styles.qtyInput,
                      {
                        backgroundColor: inputBg,
                        color: textPrimary,
                        borderColor: borderCol,
                      },
                    ]}
                  />
                  <TextInput
                    value={looseMap[p.id] || ""}
                    onChangeText={(v) =>
                      setLooseMap((prev) => ({
                        ...prev,
                        [p.id]: v.replace(/[^0-9]/g, ""),
                      }))
                    }
                    keyboardType="number-pad"
                    placeholder="Loose"
                    placeholderTextColor="#94A3B8"
                    style={[
                      styles.qtyInput,
                      {
                        backgroundColor: inputBg,
                        color: textPrimary,
                        borderColor: borderCol,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}

            <TouchableOpacity
              onPress={handleCreateIndentSubmit}
              disabled={submitting}
              style={[
                styles.primaryBtn,
                { backgroundColor: "#4F46E5", marginTop: 14 },
                submitting && { opacity: 0.7 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Save Next-Day Indent</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* TAB 4: LIVE DSE VEHICLE STOCK & EOD MONEY HANDOVER SUMMARY */}
        {activeTab === "BEAT" && (
          <>
          {eodCash && (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: cardBg,
                  borderColor: borderCol,
                  marginBottom: 14,
                },
              ]}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <Text style={[styles.sectionLabel, { color: textPrimary, marginBottom: 0 }]}>
                  💵 Today&apos;s EOD Money Handover ({eodCash.date})
                </Text>
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 8,
                    backgroundColor:
                      eodCash.status === "SETTLED"
                        ? "#ECFDF5"
                        : eodCash.status === "PENDING" || eodCash.status === "PARTIAL"
                          ? "#FEF2F2"
                          : "#F1F5F9",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "900",
                      color:
                        eodCash.status === "SETTLED"
                          ? "#047857"
                          : eodCash.status === "PENDING" || eodCash.status === "PARTIAL"
                            ? "#B91C1C"
                            : "#475569",
                    }}
                  >
                    {eodCash.status}
                  </Text>
                </View>
              </View>
              <View style={styles.eodCashGrid}>
                <View style={[styles.eodCashBox, { backgroundColor: inputBg, borderColor: borderCol }]}>
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: textSecondary }}>Collected Today</Text>
                  <Text style={{ fontSize: 15, fontWeight: "900", color: textPrimary, marginTop: 2 }}>
                    ₹{eodCash.collectedTotal.toFixed(2)}
                  </Text>
                  <Text style={{ fontSize: 10, color: textSecondary, marginTop: 2 }}>
                    Cash ₹{eodCash.collectedCash.toFixed(0)} • UPI ₹{eodCash.collectedUpi.toFixed(0)}
                  </Text>
                </View>
                <View style={[styles.eodCashBox, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#047857" }}>Given to Admin</Text>
                  <Text style={{ fontSize: 15, fontWeight: "900", color: "#047857", marginTop: 2 }}>
                    ₹{eodCash.handedOverTotal.toFixed(2)}
                  </Text>
                  <Text style={{ fontSize: 10, color: "#047857", marginTop: 2 }}>
                    Cash ₹{eodCash.handedOverCash.toFixed(0)} • UPI ₹{eodCash.handedOverUpi.toFixed(0)}
                  </Text>
                </View>
              </View>
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "900",
                  color: eodCash.pendingTotal > 0 ? "#E11D48" : "#059669",
                  marginTop: 8,
                }}
              >
                Pending to Hand Over: ₹{eodCash.pendingTotal.toFixed(2)} (Cash ₹{eodCash.pendingCash.toFixed(2)} | UPI ₹{eodCash.pendingUpi.toFixed(2)})
              </Text>
            </View>
          )}
          <View
            style={[
              styles.card,
              { backgroundColor: cardBg, borderColor: borderCol },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: textPrimary }]}>
              🚚 My Allocated Live Vehicle Stock
            </Text>
            <Text
              style={{ fontSize: 12, color: textSecondary, marginBottom: 12 }}
            >
              Allocated by Admin from Main Amul Godown. Automatically deducts as
              you bill retailers or confirm customer milk drops.
            </Text>

            {products.map((p) => {
              const avail = getAvailableVehicleUnits(p.id);
              return (
                <View
                  key={p.id}
                  style={[styles.productRow, { borderBottomColor: borderCol }]}
                >
                  {renderProductThumb(p.imageFrontUrl || p.imageUrl, p.name, p.category)}
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.prodName, { color: textPrimary }]}>
                      {p.name}
                    </Text>
                    <Text style={{ fontSize: 11, color: textSecondary }}>
                      {p.skuCode} • {p.unitsPerCrate} {p.unitType}/crate
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.stockBadge,
                      avail > 0 ? styles.stockBadgeOk : styles.stockBadgeLow,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stockBadgeText,
                        avail > 0 ? { color: "#047857" } : { color: "#B91C1C" },
                      ]}
                    >
                      {formatStockBadge(avail, p.unitsPerCrate)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
          </>
        )}

        {/* TAB 5: ONBOARD RETAILER OR CUSTOMER */}
        {activeTab === "ONBOARD" && (
          <View
            style={[
              styles.card,
              { backgroundColor: cardBg, borderColor: borderCol },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: textPrimary }]}>
              Onboard New Field Party
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              {(["RETAILER", "CUSTOMER"] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => handleOnboardRoleChange(r)}
                  style={[
                    styles.subModeBtn,
                    onboardRole === r
                      ? { backgroundColor: "#E11D48" }
                      : { backgroundColor: inputBg },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: onboardRole === r ? "#FFFFFF" : textSecondary,
                    }}
                  >
                    {r}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: textPrimary }]}>
              Full Name
            </Text>
            <TextInput
              value={partyName}
              onChangeText={(v) => {
                setOnboardError(null);
                setPartyName(v);
              }}
              placeholder="Owner or Customer Name"
              placeholderTextColor="#94A3B8"
              style={[
                styles.fullInput,
                {
                  backgroundColor: inputBg,
                  color: textPrimary,
                  borderColor: borderCol,
                },
              ]}
            />

            {onboardRole === "RETAILER" && (
              <>
                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Shop Name
                </Text>
                <TextInput
                  value={partyShop}
                  onChangeText={(v) => {
                    setOnboardError(null);
                    setPartyShop(v);
                  }}
                  placeholder="Retailer Shop Name"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />
              </>
            )}

            <Text style={[styles.fieldLabel, { color: textPrimary }]}>
              10-Digit Mobile Number
            </Text>
            <TextInput
              value={partyPhone}
              onChangeText={(v) => {
                setOnboardError(null);
                setPartyPhone(v.replace(/[^0-9]/g, "").slice(0, 10));
              }}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="9830011223"
              placeholderTextColor="#94A3B8"
              style={[
                styles.fullInput,
                {
                  backgroundColor: inputBg,
                  color: textPrimary,
                  borderColor: borderCol,
                },
              ]}
            />

            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 10,
                marginBottom: 6,
              }}
            >
              <Text
                style={{ fontSize: 12.5, fontWeight: "800", color: textPrimary }}
              >
                Account Password (min 6 chars)
              </Text>
              <TouchableOpacity
                onPress={() => setShowPartyPassword((v) => !v)}
              >
                <Text
                  style={{ fontSize: 12, fontWeight: "800", color: "#E11D48" }}
                >
                  {showPartyPassword ? "Hide" : "Show"}
                </Text>
              </TouchableOpacity>
            </View>
            <TextInput
              value={partyPassword}
              onChangeText={(v) => {
                setOnboardError(null);
                setPartyPassword(v);
              }}
              secureTextEntry={!showPartyPassword}
              placeholder="Set login password"
              placeholderTextColor="#94A3B8"
              style={[
                styles.fullInput,
                {
                  backgroundColor: inputBg,
                  color: textPrimary,
                  borderColor: borderCol,
                },
              ]}
            />

            <Text style={[styles.fieldLabel, { color: textPrimary }]}>
              Address / Beat
            </Text>
            <TextInput
              value={partyAddress}
              onChangeText={setPartyAddress}
              placeholder="Howrah Beat Address"
              placeholderTextColor="#94A3B8"
              style={[
                styles.fullInput,
                {
                  backgroundColor: inputBg,
                  color: textPrimary,
                  borderColor: borderCol,
                },
              ]}
            />

            {onboardRole === "CUSTOMER" && products.length > 0 && (
              <>
                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Initial Daily Subscription Product
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 8 }}
                >
                  {products.map((p) => {
                    const selected = (subProductId || products[0]?.id) === p.id;
                    return (
                      <TouchableOpacity
                        key={p.id}
                        onPress={() => setSubProductId(p.id)}
                        style={[
                          styles.shopChip,
                          selected
                            ? {
                                backgroundColor: "#E11D48",
                                borderColor: "#E11D48",
                              }
                            : {
                                backgroundColor: inputBg,
                                borderColor: borderCol,
                              },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "800",
                            color: selected ? "#FFFFFF" : textPrimary,
                          }}
                        >
                          {p.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.fieldLabel, { color: textPrimary }]}>
                  Daily Quantity (Units/Day)
                </Text>
                <TextInput
                  value={subDailyQty}
                  onChangeText={(v) =>
                    setSubDailyQty(v.replace(/[^0-9]/g, ""))
                  }
                  keyboardType="number-pad"
                  placeholder="2"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fullInput,
                    {
                      backgroundColor: inputBg,
                      color: textPrimary,
                      borderColor: borderCol,
                    },
                  ]}
                />
              </>
            )}

            {onboardError ? (
              <View style={[styles.errorBanner, { marginTop: 12 }]}>
                <Text style={styles.errorText}>{onboardError}</Text>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={async () => {
                setOnboardError(null);
                if (partyName.trim().length < 2) {
                  setOnboardError("Full name must be at least 2 characters.");
                  return;
                }
                if (onboardRole === "RETAILER" && !partyShop.trim()) {
                  setOnboardError("Shop name is required for retailers.");
                  return;
                }
                if (partyPhone.replace(/[^0-9]/g, "").length !== 10) {
                  setOnboardError(
                    "Please enter a valid 10-digit mobile number.",
                  );
                  return;
                }
                if (!partyPassword || partyPassword.length < 6) {
                  setOnboardError("Password must be at least 6 characters.");
                  return;
                }
                Keyboard.dismiss();
                const ok = await submitOnboardParty({
                  role: onboardRole,
                  name: partyName.trim(),
                  shopName: partyShop.trim(),
                  phone: partyPhone.replace(/[^0-9]/g, "").slice(0, 10),
                  password: partyPassword,
                  address: partyAddress.trim(),
                  subscribedProductId: subProductId || products[0]?.id,
                  dailySubscriptionQty: Math.max(
                    1,
                    parseInt(subDailyQty || "1", 10) || 1,
                  ),
                });
                if (ok) {
                  resetOnboardInputs();
                }
              }}
              disabled={submitting}
              style={[
                styles.primaryBtn,
                { marginTop: 14 },
                submitting && { opacity: 0.7 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  Create {onboardRole} Account
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}
        {/* Extra buffer so user can scroll far above the keyboard */}
        <View style={styles.bottomSpacer} />
      </KeyboardAwareScrollView>

      {/* Post-Invoice & On-Demand Thermal Billing Print Modal */}
      <ProductImageZoomModal
        visible={Boolean(zoomImage)}
        imageUri={zoomImage?.uri || null}
        title={zoomImage?.title}
        onClose={() => setZoomImage(null)}
      />

      <ThermalReceiptModal
        order={receiptOrder}
        isDark={isDark}
        onClose={() => setReceiptOrder(null)}
        onEditInvoice={startEditingInvoice}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  keyboardScroll: {
    flex: 1,
  },
  tabsWrapper: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  tabsScroll: {
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  tabPillActive: {
    backgroundColor: "#E11D48",
  },
  tabPillText: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  scrollBody: {
    padding: 14,
    paddingBottom: 20,
  },
  bottomSpacer: {
    height: Platform.OS === "ios" ? 340 : 260,
  },
  card: {
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
  },
  subModeScroll: {
    gap: 6,
  },
  subModeChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  subModeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  gstToggleBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  gstPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 10,
  },
  shopChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 8,
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  dseProdImgBox: {
    width: 84,
    height: 84,
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  dseProdImg: {
    width: "100%",
    height: "100%",
  },
  eodCashGrid: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  eodCashBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  prodName: {
    fontSize: 14,
    fontWeight: "800",
  },
  stockBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
    borderWidth: 1,
  },
  stockBadgeOk: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
  },
  stockBadgeLow: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  stockBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
  },
  qtyInputsBox: {
    flexDirection: "row",
    gap: 6,
  },
  qtyInput: {
    width: 68,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
  summaryBox: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 14,
    marginBottom: 10,
  },
  closingDueHighlight: {
    fontSize: 14,
    fontWeight: "900",
    color: "#E11D48",
    marginTop: 6,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: "800",
    marginTop: 10,
    marginBottom: 6,
  },
  fullInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: "700",
  },
  primaryBtn: {
    backgroundColor: "#E11D48",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 16,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "800",
  },
  editBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
    gap: 10,
  },
  cancelEditBtn: {
    backgroundColor: "#64748B",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  invoiceCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  invoiceHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  typeTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  invoiceMetricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(148, 163, 184, 0.25)",
  },
  invoiceActionsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  invoiceActionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  customerDropCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  confirmDropBtn: {
    backgroundColor: "#059669",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "700",
  },
  feedbackBanner: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  feedbackText: {
    color: "#047857",
    fontSize: 12,
    fontWeight: "800",
  },
  quickPrintPill: {
    backgroundColor: "#047857",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  quickPrintPillText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
  },
  dropConfirmBtn: {
    backgroundColor: "#059669",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  dropConfirmBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900",
  },
});
