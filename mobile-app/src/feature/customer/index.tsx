import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../../components/AppHeader";
import { ProductImageZoomModal } from "../../components/ProductImageZoomModal";
import { useAuthStore } from "../../store/useAuthStore";
import { useCustomerSubscription } from "./hooks/useCustomerSubscription";
import { exportAndShareHtmlPdf } from "../../lib/pdf-export";
import { CustomerMonthlyBillItem } from "./types/customer.types";

export default function CustomerFeatureScreen() {
  const theme = useAuthStore((s) => s.theme);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const isDark = theme === "dark";
  const [zoomImage, setZoomImage] = useState<{ uri: string; title: string } | null>(null);

  const backendOrigin = apiBaseUrl.replace(/\/api\/?$/, "");
  const resolveImageUrl = (relPath?: string | null) => {
    if (!relPath) return null;
    if (relPath.startsWith("http://") || relPath.startsWith("https://")) return relPath;
    return `${backendOrigin}${relPath.startsWith("/") ? "" : "/"}${relPath}`;
  };

  const {
    user,
    activeTab,
    setActiveTab,
    walletBalance,
    subscriptions,
    skippedDates,
    deliveries,
    bills,
    ledger,
    upcomingDates,
    loading,
    togglingDate,
    error,
    feedback,
    oneTimeOrders,
    catalogProducts,
    submittingExtra,
    cancellingOrderId,
    refresh,
    handleToggleSkipDate,
    handleCreateOneTimeOrder,
    handleCancelOneTimeOrder,
  } = useCustomerSubscription();

  const activeSub = subscriptions[0] || null;

  const getOffsetIso = (days: number) =>
    new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const [extraProductId, setExtraProductId] = useState<string>("");
  const [extraDate, setExtraDate] = useState<string>(() => getOffsetIso(1));
  const [extraQty, setExtraQty] = useState<number>(1);
  const [extraNotes, setExtraNotes] = useState<string>("");
  const [productSearch, setProductSearch] = useState<string>("");
  const [productTypeFilter, setProductTypeFilter] = useState<
    "ALL" | "DAIRY" | "BEVERAGES"
  >("ALL");

  const filteredCatalogProducts = catalogProducts.filter((p) => {
    if (productTypeFilter !== "ALL" && p.productType !== productTypeFilter) {
      return false;
    }
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.skuCode.toLowerCase().includes(q)
    );
  });

  const selectedExtraProduct =
    catalogProducts.find((c) => c.id === extraProductId) ||
    catalogProducts[0] ||
    null;

  const pendingExtraCount = oneTimeOrders.filter(
    (o) => o.status === "PENDING",
  ).length;

  const onSubmitExtraOrder = async () => {
    if (!selectedExtraProduct) return;
    const ok = await handleCreateOneTimeOrder({
      productId: selectedExtraProduct.id,
      deliveryDate: extraDate.trim() || getOffsetIso(1),
      quantity: Math.max(1, extraQty),
      notes: extraNotes,
    });
    if (ok) {
      setExtraQty(1);
      setExtraNotes("");
    }
  };

  const handleDownloadBillPdf = async (bill: CustomerMonthlyBillItem) => {
    const html = `
      <html>
        <body style="font-family: sans-serif; padding: 24px;">
          <h2>AMUL PARTY — HOUSEHOLD MILK SUBSCRIPTION STATEMENT</h2>
          <p><strong>Statement #:</strong> ${bill.billNumber} (${bill.isGstBill ? "GST Inclusive" : "Non-GST"})</p>
          <p><strong>Customer:</strong> ${user?.name || ""} (${user?.phone || ""})</p>
          <p><strong>Period:</strong> ${bill.periodStart} to ${bill.periodEnd}</p>
          <hr/>
          ${
            bill.isGstBill
              ? `<p>Taxable Base Amount: ₹${bill.taxableAmount.toFixed(2)} + Single GST: ₹${bill.gstAmount.toFixed(2)}</p>`
              : ""
          }
          <p>Total Milk Deliveries Deducted: <strong>₹${bill.deliveriesAmount.toFixed(2)}</strong></p>
          <p>Total Prepaid Wallet Top-Ups: <strong>₹${bill.topupsAmount.toFixed(2)}</strong></p>
          <p style="font-size:15px;color:#059669;"><strong>Closing Prepaid Wallet Balance: ₹${bill.closingBalance.toFixed(2)}</strong></p>
        </body>
      </html>
    `;
    await exportAndShareHtmlPdf(html, `${bill.billNumber}.pdf`);
  };

  const cardBg = isDark ? "#1E293B" : "#FFFFFF";
  const textPrimary = isDark ? "#F8FAFC" : "#0F172A";
  const textSecondary = isDark ? "#94A3B8" : "#64748B";
  const borderCol = isDark ? "#334155" : "#E2E8F0";

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: isDark ? "#0F172A" : "#F8FAFC" }]}
      edges={["top", "left", "right"]}
    >
      <AppHeader
        roleBadge="CUSTOMER PORTAL"
        subtitle={`${user?.name || "Customer"} • Prepaid Milk Wallet & Skip Calendar`}
      />

      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.scrollBody}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={true}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={refresh} />
          }
        >
          {/* Prepaid Wallet Hero Card */}
          <View style={styles.walletCard}>
            <View style={styles.walletHeaderRow}>
              <Text style={styles.walletLabel}>
                PREPAID MILK WALLET BALANCE
              </Text>
              <View style={styles.activeBadge}>
                <Text style={styles.activeBadgeText}>
                  {activeSub ? "ACTIVE DAILY DROP" : "NO ACTIVE PLAN"}
                </Text>
              </View>
            </View>
            <Text style={styles.walletAmount}>₹{walletBalance.toFixed(2)}</Text>
            {activeSub ? (
              <View style={styles.heroPlanRow}>
                {resolveImageUrl(activeSub.productImageUrl) ? (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => {
                      const uri = resolveImageUrl(activeSub.productImageUrl);
                      if (uri) setZoomImage({ uri, title: activeSub.productName });
                    }}
                    style={styles.heroProdImgBox}
                  >
                    <Image
                      source={{ uri: resolveImageUrl(activeSub.productImageUrl)! }}
                      style={styles.prodImgFull}
                      resizeMode="contain"
                    />
                  </TouchableOpacity>
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.walletSubText}>
                    Daily Plan: {activeSub.productName} × {activeSub.dailyQty}{" "}
                    pouches/day (₹
                    {(activeSub.customerPrice * activeSub.dailyQty).toFixed(2)}/day)
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.walletSubText}>
                Contact Amul Admin or your DSE to activate a daily milk pouch
                subscription.
              </Text>
            )}
          </View>

          {/* 5 Navigation Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabRow}
          >
            {(
              [
                ["CALENDAR", "Skip Calendar"],
                ["PRODUCTS", `🛒 Products (${catalogProducts.length})`],
                [
                  "EXTRA",
                  pendingExtraCount > 0
                    ? `＋ Extra 1-Day (${pendingExtraCount})`
                    : "＋ Extra 1-Day",
                ],
                ["DELIVERIES", `Drops (${deliveries.length})`],
                ["BILLS", `Bills (${bills.length})`],
                ["PASSBOOK", "Wallet Log"],
              ] as const
            ).map(([key, label]) => {
              const active = activeTab === key;
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => setActiveTab(key)}
                  style={[
                    styles.tabBtn,
                    active
                      ? styles.tabBtnActive
                      : {
                          backgroundColor: cardBg,
                          borderColor: borderCol,
                          borderWidth: 1,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBtnText,
                      { color: active ? "#FFFFFF" : textPrimary },
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {feedback ? (
            <View style={styles.feedbackBanner}>
              <Text style={styles.feedbackText}>{feedback}</Text>
            </View>
          ) : null}

          {loading ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: cardBg,
                  borderColor: borderCol,
                  alignItems: "center",
                  paddingVertical: 28,
                },
              ]}
            >
              <ActivityIndicator color="#4F46E5" />
              <Text
                style={{ color: textSecondary, fontSize: 12, marginTop: 8 }}
              >
                Loading prepaid wallet & subscription schedule...
              </Text>
            </View>
          ) : null}

          {/* TAB 1: 14-DAY "SKIP — NOT NEEDED" CALENDAR */}
          {!loading && activeTab === "CALENDAR" && (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: borderCol },
              ]}
            >
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                14-Day &ldquo;Skip — Not Needed&rdquo; Calendar
              </Text>
              <Text
                style={{ fontSize: 12, color: textSecondary, marginBottom: 12 }}
              >
                Tap any upcoming date below to mark &ldquo;Not Needed&rdquo;.
                Skipped dates are automatically excluded from the morning
                loading sheet and your wallet is not charged.
              </Text>

              <View style={styles.calendarGrid}>
                {upcomingDates.map((dateStr) => {
                  const isSkipped = skippedDates.includes(dateStr);
                  const busy = togglingDate === dateStr;
                  return (
                    <TouchableOpacity
                      key={dateStr}
                      disabled={busy}
                      onPress={() => handleToggleSkipDate(dateStr)}
                      style={[
                        styles.dateCell,
                        isSkipped
                          ? styles.dateCellSkipped
                          : {
                              backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                              borderColor: borderCol,
                            },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: isSkipped ? "#B91C1C" : textPrimary,
                        }}
                      >
                        {dateStr.slice(5)}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: "700",
                          marginTop: 3,
                          color: isSkipped ? "#DC2626" : "#059669",
                        }}
                      >
                        {busy ? "..." : isSkipped ? "SKIPPED" : "Scheduled"}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* TAB 2: DAILY MILK DELIVERIES */}
          {/* TAB 1A: ALL COMPANY PRODUCTS CATALOG FOR HOUSEHOLDS */}
          {!loading && activeTab === "PRODUCTS" && (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: borderCol },
              ]}
            >
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                🛒 All Amul Products ({filteredCatalogProducts.length})
              </Text>
              <Text
                style={{ fontSize: 12, color: textSecondary, marginBottom: 10 }}
              >
                Browse all products available from the company. Tap any image to
                zoom, or tap &ldquo;Order 1-Day&rdquo; to add it to a single
                day&apos;s delivery.
              </Text>

              <TextInput
                value={productSearch}
                onChangeText={setProductSearch}
                placeholder="Search milk, curd, paneer, butter, lassi..."
                placeholderTextColor={textSecondary}
                style={[
                  styles.textInput,
                  {
                    color: textPrimary,
                    borderColor: borderCol,
                    backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                    marginBottom: 10,
                  },
                ]}
              />

              <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
                {(
                  [
                    ["ALL", "All"],
                    ["DAIRY", "Dairy"],
                    ["BEVERAGES", "Beverages"],
                  ] as const
                ).map(([key, label]) => {
                  const sel = productTypeFilter === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => setProductTypeFilter(key)}
                      style={[
                        styles.quickDateBtn,
                        sel
                          ? { backgroundColor: "#4F46E5", borderColor: "#4F46E5" }
                          : { borderColor: borderCol },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: "800",
                          color: sel ? "#FFFFFF" : textPrimary,
                        }}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {filteredCatalogProducts.length === 0 ? (
                <Text style={{ fontSize: 12, color: textSecondary }}>
                  No matching products found.
                </Text>
              ) : (
                <View style={{ gap: 10 }}>
                  {filteredCatalogProducts.map((prod) => {
                    const thumbUri = resolveImageUrl(prod.imageUrl);
                    const hasMrp =
                      typeof prod.mrp === "number" &&
                      prod.mrp > prod.customerPrice;
                    return (
                      <View
                        key={prod.id}
                        style={[
                          styles.extraProdRow,
                          {
                            borderColor: borderCol,
                            backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                          },
                        ]}
                      >
                        <TouchableOpacity
                          activeOpacity={0.85}
                          disabled={!thumbUri}
                          onPress={() =>
                            thumbUri &&
                            setZoomImage({ uri: thumbUri, title: prod.name })
                          }
                          style={[
                            styles.catalogProdImgBox,
                            { borderColor: borderCol },
                          ]}
                        >
                          {thumbUri ? (
                            <Image
                              source={{ uri: thumbUri }}
                              style={styles.prodImgFull}
                              resizeMode="contain"
                            />
                          ) : (
                            <Text
                              style={{
                                fontSize: 10,
                                fontWeight: "900",
                                color: "#4F46E5",
                              }}
                            >
                              {prod.productType === "BEVERAGES"
                                ? "BEV"
                                : "DAIRY"}
                            </Text>
                          )}
                        </TouchableOpacity>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "800",
                              color: textPrimary,
                            }}
                          >
                            {prod.name}
                          </Text>
                          <Text
                            style={{
                              fontSize: 11,
                              color: textSecondary,
                              marginTop: 2,
                            }}
                          >
                            {prod.category} • {prod.productType} •{" "}
                            {prod.unitType}
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 8,
                              marginTop: 4,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: "900",
                                color: "#059669",
                              }}
                            >
                              ₹{prod.customerPrice.toFixed(2)}
                            </Text>
                            {hasMrp ? (
                              <Text
                                style={{
                                  fontSize: 11,
                                  color: textSecondary,
                                  textDecorationLine: "line-through",
                                }}
                              >
                                MRP ₹{(prod.mrp || 0).toFixed(2)}
                              </Text>
                            ) : null}
                          </View>
                          <TouchableOpacity
                            onPress={() => {
                              setExtraProductId(prod.id);
                              setExtraQty(1);
                              setActiveTab("EXTRA");
                            }}
                            style={styles.orderOneDayBtn}
                          >
                            <Text style={styles.orderOneDayBtnText}>
                              ＋ Order for 1 Day
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* TAB 1B: 1-DAY EXTRA ITEM ORDER (e.g., Curd, Paneer, Lassi) */}
          {!loading && activeTab === "EXTRA" && (
            <View style={{ gap: 14 }}>
              <View
                style={[
                  styles.card,
                  { backgroundColor: cardBg, borderColor: borderCol },
                ]}
              >
                <Text style={[styles.cardTitle, { color: textPrimary }]}>
                  ＋ Order Extra Item (1-Day Only)
                </Text>
                <Text
                  style={{ fontSize: 12, color: textSecondary, marginBottom: 12 }}
                >
                  Want Curd, Paneer, Butter, or extra Milk just for one day?
                  Place a 1-day request here — it will not change your regular
                  daily subscription. Your wallet is deducted only when the DSE
                  delivers it.
                </Text>

                {/* Delivery Date Quick Pills */}
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: textPrimary,
                    marginBottom: 6,
                  }}
                >
                  1. Select Delivery Date
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
                  {[
                    { label: "Today", date: getOffsetIso(0) },
                    { label: "Tomorrow", date: getOffsetIso(1) },
                    { label: "Day After", date: getOffsetIso(2) },
                  ].map((opt) => {
                    const sel = extraDate === opt.date;
                    return (
                      <TouchableOpacity
                        key={opt.label}
                        onPress={() => setExtraDate(opt.date)}
                        style={[
                          styles.quickDateBtn,
                          sel
                            ? { backgroundColor: "#4F46E5", borderColor: "#4F46E5" }
                            : { borderColor: borderCol },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "800",
                            color: sel ? "#FFFFFF" : textPrimary,
                          }}
                        >
                          {opt.label}
                        </Text>
                        <Text
                          style={{
                            fontSize: 9.5,
                            color: sel ? "#E0E7FF" : textSecondary,
                          }}
                        >
                          {opt.date.slice(5)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TextInput
                  value={extraDate}
                  onChangeText={setExtraDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={textSecondary}
                  style={[
                    styles.textInput,
                    {
                      color: textPrimary,
                      borderColor: borderCol,
                      backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                      marginBottom: 12,
                    },
                  ]}
                />

                {/* Product Selector */}
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: textPrimary,
                    marginBottom: 6,
                  }}
                >
                  2. Choose Item
                </Text>
                {catalogProducts.length === 0 ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color: textSecondary,
                      marginBottom: 12,
                    }}
                  >
                    No catalog products available right now.
                  </Text>
                ) : (
                  <View style={{ gap: 8, marginBottom: 14 }}>
                    {catalogProducts.map((prod) => {
                      const isSelected = selectedExtraProduct?.id === prod.id;
                      const thumbUri = resolveImageUrl(prod.imageUrl);
                      return (
                        <TouchableOpacity
                          key={prod.id}
                          activeOpacity={0.85}
                          onPress={() => setExtraProductId(prod.id)}
                          style={[
                            styles.extraProdRow,
                            {
                              borderColor: isSelected ? "#4F46E5" : borderCol,
                              backgroundColor: isSelected
                                ? isDark
                                  ? "#1E1B4B"
                                  : "#EEF2FF"
                                : isDark
                                  ? "#0F172A"
                                  : "#F8FAFC",
                            },
                          ]}
                        >
                          <TouchableOpacity
                            activeOpacity={0.85}
                            disabled={!thumbUri}
                            onPress={() =>
                              thumbUri &&
                              setZoomImage({ uri: thumbUri, title: prod.name })
                            }
                            style={[
                              styles.extraProdImgBox,
                              { borderColor: borderCol },
                            ]}
                          >
                            {thumbUri ? (
                              <Image
                                source={{ uri: thumbUri }}
                                style={styles.prodImgFull}
                                resizeMode="contain"
                              />
                            ) : (
                              <Text
                                style={{
                                  fontSize: 10,
                                  fontWeight: "900",
                                  color: "#4F46E5",
                                }}
                              >
                                {prod.productType === "BEVERAGES"
                                  ? "BEV"
                                  : "DAIRY"}
                              </Text>
                            )}
                          </TouchableOpacity>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={{
                                fontSize: 13.5,
                                fontWeight: "800",
                                color: textPrimary,
                              }}
                            >
                              {prod.name}
                            </Text>
                            <Text
                              style={{
                                fontSize: 11,
                                color: textSecondary,
                                marginTop: 2,
                              }}
                            >
                              {prod.productType} • {prod.unitType}
                            </Text>
                            <Text
                              style={{
                                fontSize: 13,
                                fontWeight: "900",
                                color: "#4F46E5",
                                marginTop: 4,
                              }}
                            >
                              ₹{prod.customerPrice.toFixed(2)} / unit
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.radioCircle,
                              {
                                borderColor: isSelected
                                  ? "#4F46E5"
                                  : textSecondary,
                              },
                            ]}
                          >
                            {isSelected ? (
                              <View style={styles.radioDot} />
                            ) : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {/* Quantity & Note */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 12,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: textPrimary,
                    }}
                  >
                    3. Quantity
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <TouchableOpacity
                      onPress={() => setExtraQty((q) => Math.max(1, q - 1))}
                      style={[styles.qtyStepBtn, { borderColor: borderCol }]}
                    >
                      <Text
                        style={{
                          fontSize: 18,
                          fontWeight: "900",
                          color: textPrimary,
                        }}
                      >
                        −
                      </Text>
                    </TouchableOpacity>
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: "900",
                        color: textPrimary,
                        minWidth: 26,
                        textAlign: "center",
                      }}
                    >
                      {extraQty}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setExtraQty((q) => Math.min(50, q + 1))}
                      style={[styles.qtyStepBtn, { borderColor: borderCol }]}
                    >
                      <Text
                        style={{
                          fontSize: 18,
                          fontWeight: "900",
                          color: textPrimary,
                        }}
                      >
                        ＋
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <TextInput
                  value={extraNotes}
                  onChangeText={setExtraNotes}
                  placeholder="Optional note (e.g. Morning drop with milk)"
                  placeholderTextColor={textSecondary}
                  style={[
                    styles.textInput,
                    {
                      color: textPrimary,
                      borderColor: borderCol,
                      backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                      marginBottom: 14,
                    },
                  ]}
                />

                <TouchableOpacity
                  disabled={submittingExtra || !selectedExtraProduct}
                  onPress={onSubmitExtraOrder}
                  style={[
                    styles.primaryBtn,
                    (submittingExtra || !selectedExtraProduct) && {
                      opacity: 0.6,
                    },
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {submittingExtra
                      ? "Placing 1-Day Order..."
                      : `Place 1-Day Order • ₹${((selectedExtraProduct?.customerPrice || 0) * extraQty).toFixed(2)}`}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* My 1-Day Extra Orders List */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: cardBg, borderColor: borderCol },
                ]}
              >
                <Text style={[styles.cardTitle, { color: textPrimary }]}>
                  My 1-Day Extra Orders ({oneTimeOrders.length})
                </Text>
                {oneTimeOrders.length === 0 ? (
                  <Text style={{ fontSize: 12, color: textSecondary }}>
                    No 1-day extra orders placed yet.
                  </Text>
                ) : (
                  oneTimeOrders.map((ord) => {
                    const uri = resolveImageUrl(ord.productImageUrl);
                    const isPending = ord.status === "PENDING";
                    const isDelivered = ord.status === "DELIVERED";
                    return (
                      <View
                        key={ord.id}
                        style={[
                          styles.rowItem,
                          { borderBottomColor: borderCol },
                        ]}
                      >
                        {uri ? (
                          <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() =>
                              setZoomImage({ uri, title: ord.productName })
                            }
                            style={[
                              styles.deliveryProdImgBox,
                              { borderColor: borderCol },
                            ]}
                          >
                            <Image
                              source={{ uri }}
                              style={styles.prodImgFull}
                              resizeMode="contain"
                            />
                          </TouchableOpacity>
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 13.5,
                              fontWeight: "800",
                              color: textPrimary,
                            }}
                          >
                            {ord.productName} × {ord.quantity}
                          </Text>
                          <Text
                            style={{
                              fontSize: 11.5,
                              color: textSecondary,
                              marginTop: 2,
                            }}
                          >
                            Date: {ord.deliveryDate} • ₹
                            {ord.totalAmount.toFixed(2)}
                          </Text>
                          {ord.notes ? (
                            <Text
                              style={{
                                fontSize: 11,
                                color: textSecondary,
                                marginTop: 2,
                              }}
                            >
                              {ord.notes}
                            </Text>
                          ) : null}
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 8,
                              marginTop: 6,
                            }}
                          >
                            <View
                              style={[
                                styles.statusPill,
                                {
                                  backgroundColor: isDelivered
                                    ? "#D1FAE5"
                                    : isPending
                                      ? "#FEF3C7"
                                      : "#FEE2E2",
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 10,
                                  fontWeight: "800",
                                  color: isDelivered
                                    ? "#065F46"
                                    : isPending
                                      ? "#92400E"
                                      : "#991B1B",
                                }}
                              >
                                {ord.status}
                              </Text>
                            </View>
                            {isPending ? (
                              <TouchableOpacity
                                disabled={cancellingOrderId === ord.id}
                                onPress={() => handleCancelOneTimeOrder(ord.id)}
                                style={styles.cancelSmallBtn}
                              >
                                <Text
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: "800",
                                    color: "#B91C1C",
                                  }}
                                >
                                  {cancellingOrderId === ord.id
                                    ? "Cancelling..."
                                    : "Cancel"}
                                </Text>
                              </TouchableOpacity>
                            ) : null}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {!loading && activeTab === "DELIVERIES" && (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: borderCol },
              ]}
            >
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                Confirmed Daily Milk Drops
              </Text>
              {deliveries.length === 0 ? (
                <Text
                  style={{
                    color: textSecondary,
                    fontSize: 13,
                    paddingVertical: 12,
                  }}
                >
                  No daily milk deliveries recorded yet.
                </Text>
              ) : (
                deliveries.map((d) => {
                  const delImgUri = resolveImageUrl(d.productImageUrl);
                  return (
                  <View
                    key={d.id}
                    style={[styles.rowItem, { borderBottomColor: borderCol }]}
                  >
                    {delImgUri ? (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() =>
                          setZoomImage({ uri: delImgUri, title: d.productName })
                        }
                        style={[
                          styles.deliveryProdImgBox,
                          { borderColor: borderCol },
                        ]}
                      >
                        <Image
                          source={{ uri: delImgUri }}
                          style={styles.prodImgFull}
                          resizeMode="contain"
                        />
                      </TouchableOpacity>
                    ) : null}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "800",
                          color: textPrimary,
                        }}
                      >
                        {d.productName} × {d.deliveredQty} pouches
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          color: textSecondary,
                          marginTop: 2,
                        }}
                      >
                        {d.deliveryDate} •{" "}
                        {d.isGstBill
                          ? `GST ${d.gstPercentage}% (Incl.)`
                          : "Non-GST"}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: "900",
                          color: "#E11D48",
                        }}
                      >
                        −₹{d.deductedAmount.toFixed(2)}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10.5,
                          color: textSecondary,
                          marginTop: 2,
                        }}
                      >
                        Bal: ₹{d.walletBalanceAfter.toFixed(2)}
                      </Text>
                    </View>
                  </View>
                  );
                })
              )}
            </View>
          )}

          {/* TAB 3: MONTHLY / PERIODIC STATEMENTS SENT BY ADMIN */}
          {!loading && activeTab === "BILLS" && (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: borderCol },
              ]}
            >
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                Periodic Statements Sent by Admin
              </Text>
              {bills.length === 0 ? (
                <Text
                  style={{
                    color: textSecondary,
                    fontSize: 13,
                    paddingVertical: 12,
                  }}
                >
                  No periodic statements generated yet.
                </Text>
              ) : (
                bills.map((b) => (
                  <View
                    key={b.id}
                    style={[styles.rowItem, { borderBottomColor: borderCol }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "900",
                          color: "#4F46E5",
                        }}
                      >
                        {b.billNumber}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          color: textSecondary,
                          marginTop: 2,
                        }}
                      >
                        {b.periodStart} to {b.periodEnd}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11.5,
                          color: textPrimary,
                          marginTop: 2,
                        }}
                      >
                        Deliveries: ₹{b.deliveriesAmount.toFixed(2)} | Top-Ups:
                        ₹{b.topupsAmount.toFixed(2)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleDownloadBillPdf(b)}
                      style={styles.pdfBtn}
                    >
                      <Text
                        style={{
                          color: "#FFFFFF",
                          fontSize: 11,
                          fontWeight: "800",
                        }}
                      >
                        📄 PDF
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}

          {/* TAB 4: WALLET PASSBOOK LOG */}
          {!loading && activeTab === "PASSBOOK" && (
            <View
              style={[
                styles.card,
                { backgroundColor: cardBg, borderColor: borderCol },
              ]}
            >
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                Prepaid Wallet Passbook
              </Text>
              {ledger.length === 0 ? (
                <Text
                  style={{
                    color: textSecondary,
                    fontSize: 13,
                    paddingVertical: 12,
                  }}
                >
                  No wallet transactions recorded yet.
                </Text>
              ) : (
                ledger.map((l) => {
                  const isCredit = l.entryType === "WALLET_TOPUP_CREDIT";
                  return (
                    <View
                      key={l.id}
                      style={[styles.rowItem, { borderBottomColor: borderCol }]}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "800",
                            color: isCredit ? "#059669" : "#E11D48",
                          }}
                        >
                          {l.entryType}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: "700",
                            color: textPrimary,
                            marginTop: 2,
                          }}
                        >
                          {l.notes || "Wallet transaction"}
                        </Text>
                        <Text
                          style={{
                            fontSize: 10.5,
                            color: textSecondary,
                            marginTop: 2,
                          }}
                        >
                          {l.createdAt.slice(0, 10)}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "900",
                          color: isCredit ? "#059669" : "#E11D48",
                        }}
                      >
                        {isCredit ? "+" : "−"}₹{l.amount.toFixed(2)}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ProductImageZoomModal
        visible={Boolean(zoomImage)}
        imageUri={zoomImage?.uri || null}
        title={zoomImage?.title}
        onClose={() => setZoomImage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  keyboardAvoid: {
    flex: 1,
  },
  scrollBody: {
    padding: 14,
    paddingBottom: Platform.OS === "ios" ? 120 : 80,
  },
  walletCard: {
    backgroundColor: "#312E81",
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  walletHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  walletLabel: {
    color: "#C7D2FE",
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  activeBadge: {
    backgroundColor: "rgba(16, 185, 129, 0.25)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  activeBadgeText: {
    color: "#6EE7B7",
    fontSize: 9.5,
    fontWeight: "800",
  },
  walletAmount: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "900",
    marginTop: 6,
  },
  heroPlanRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
  },
  heroProdImgBox: {
    width: 108,
    height: 108,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    padding: 6,
    overflow: "hidden",
  },
  deliveryProdImgBox: {
    width: 88,
    height: 88,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    padding: 4,
    marginRight: 12,
    overflow: "hidden",
  },
  prodImgFull: {
    width: "100%",
    height: "100%",
  },
  walletSubText: {
    color: "#E0E7FF",
    fontSize: 12,
    marginTop: 8,
  },
  tabRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 14,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#4F46E5",
  },
  tabBtnText: {
    fontSize: 11,
    fontWeight: "800",
  },
  card: {
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "800",
    marginBottom: 8,
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  dateCell: {
    width: "31%",
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  dateCellSkipped: {
    backgroundColor: "#FEF2F2",
    borderColor: "#EF4444",
  },
  rowItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  pdfBtn: {
    backgroundColor: "#4F46E5",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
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
  },
  feedbackText: {
    color: "#047857",
    fontSize: 12,
    fontWeight: "800",
  },
  quickDateBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: "600",
  },
  extraProdRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 10,
  },
  extraProdImgBox: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#4F46E5",
  },
  qtyStepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtn: {
    backgroundColor: "#4F46E5",
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "900",
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  cancelSmallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  catalogProdImgBox: {
    width: 96,
    height: 96,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    padding: 5,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  orderOneDayBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "#4F46E5",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
  },
  orderOneDayBtnText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
  },
});
