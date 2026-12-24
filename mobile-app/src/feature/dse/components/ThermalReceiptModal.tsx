import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { RetailerOrder } from "../types/dse.types";
import {
  printViaBluetoothEscPos,
  printThermalReceipt,
  shareThermalReceiptPdf,
  shareThermalReceiptText,
  ThermalPaperWidth,
} from "../../../lib/thermal-print";

interface ThermalReceiptModalProps {
  order: RetailerOrder | null;
  isDark: boolean;
  onClose: () => void;
  onEditInvoice?: (order: RetailerOrder) => void;
}

export function ThermalReceiptModal({
  order,
  isDark,
  onClose,
  onEditInvoice,
}: ThermalReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(58);
  const [busyAction, setBusyAction] = useState<
    null | "BT" | "TEXT" | "PDF" | "SYS"
  >(null);

  if (!order) return null;

  const activeItems = (order.items || []).filter(
    (item) => (item.deliveredQty || item.indentedQty) > 0,
  );
  const totalGst = Number(order.gstAmount || 0);
  const cgst = totalGst / 2;
  const sgst = totalGst - cgst;
  const totalPaid = Number(order.paidUpi || 0) + Number(order.paidCash || 0);

  const handleBluetoothPrint = async () => {
    setBusyAction("BT");
    try {
      await printViaBluetoothEscPos(order, paperWidth);
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareText = async () => {
    setBusyAction("TEXT");
    try {
      await shareThermalReceiptText(order, paperWidth);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePdf = async () => {
    setBusyAction("PDF");
    try {
      await shareThermalReceiptPdf(order, paperWidth);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSystemPrint = async () => {
    setBusyAction("SYS");
    try {
      await printThermalReceipt(order, paperWidth);
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;

  return (
    <Modal
      visible={Boolean(order)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? "#1E293B" : "#FFFFFF",
              borderColor: isDark ? "#334155" : "#E2E8F0",
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.badgeText}>
                INVOICE READY • MT580P THERMAL BILL
              </Text>
              <Text
                style={[
                  styles.title,
                  { color: isDark ? "#F8FAFC" : "#0F172A" },
                ]}
              >
                {order.invoiceNumber}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Paper Width Toggle (58mm MT580P / 80mm) */}
          <View style={styles.widthToggleRow}>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: isDark ? "#CBD5E1" : "#334155",
              }}
            >
              Roll Size:
            </Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {([58, 80] as const).map((w) => {
                const active = paperWidth === w;
                return (
                  <TouchableOpacity
                    key={w}
                    onPress={() => setPaperWidth(w)}
                    style={[
                      styles.widthPill,
                      active
                        ? { backgroundColor: "#4F46E5", borderColor: "#4F46E5" }
                        : {
                            backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                            borderColor: isDark ? "#334155" : "#CBD5E1",
                          },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "800",
                        color: active
                          ? "#FFFFFF"
                          : isDark
                            ? "#CBD5E1"
                            : "#475569",
                      }}
                    >
                      {w === 58 ? "58mm (MT580P)" : "80mm"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Thermal Paper Preview */}
          <ScrollView
            style={styles.receiptPaper}
            contentContainerStyle={{ padding: 14 }}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.monoCenterBold}>AMUL PARTY DISTRIBUTION</Text>
            <Text style={styles.monoCenter}>
              {order.isGstBill
                ? "TAX INVOICE (GST INCL.)"
                : "BILL OF SUPPLY (NON-GST)"}
            </Text>
            <Text style={styles.monoCenter}>Inv #: {order.invoiceNumber}</Text>
            <Text style={styles.monoDivider}>
              --------------------------------
            </Text>

            <View style={styles.monoRow}>
              <Text style={styles.mono}>Shop:</Text>
              <Text style={styles.monoBold}>{order.retailerShopName}</Text>
            </View>
            {order.retailerPhone ? (
              <View style={styles.monoRow}>
                <Text style={styles.mono}>Phone:</Text>
                <Text style={styles.mono}>{order.retailerPhone}</Text>
              </View>
            ) : null}
            <View style={styles.monoRow}>
              <Text style={styles.mono}>Date:</Text>
              <Text style={styles.mono}>{order.deliveryDate}</Text>
            </View>

            <Text style={styles.monoDivider}>
              ================================
            </Text>

            {activeItems.map((item) => {
              const qty =
                item.deliveredQty > 0 ? item.deliveredQty : item.indentedQty;
              return (
                <View key={item.productId} style={{ marginBottom: 6 }}>
                  <Text style={styles.monoBold}>{item.productName}</Text>
                  <View style={styles.monoRow}>
                    <Text style={styles.mono}>
                      {qty} x Rs.{item.unitPrice.toFixed(2)}
                    </Text>
                    <Text style={styles.monoBold}>
                      Rs.{item.lineTotal.toFixed(2)}
                    </Text>
                  </View>
                </View>
              );
            })}

            <Text style={styles.monoDivider}>
              --------------------------------
            </Text>

            {order.isGstBill ? (
              <>
                <View style={styles.monoRow}>
                  <Text style={styles.mono}>Taxable Base:</Text>
                  <Text style={styles.mono}>
                    Rs.{Number(order.taxableSubtotal || 0).toFixed(2)}
                  </Text>
                </View>
                <View style={styles.monoRow}>
                  <Text style={styles.mono}>CGST / SGST:</Text>
                  <Text style={styles.mono}>
                    Rs.{cgst.toFixed(2)} + Rs.{sgst.toFixed(2)}
                  </Text>
                </View>
              </>
            ) : null}

            <View style={styles.monoRow}>
              <Text style={styles.monoBold}>Current Bill:</Text>
              <Text style={styles.monoBold}>Rs.{order.subtotal.toFixed(2)}</Text>
            </View>
            <View style={styles.monoRow}>
              <Text style={styles.mono}>Previous Due:</Text>
              <Text style={styles.mono}>
                Rs.{order.previousDueSnapshot.toFixed(2)}
              </Text>
            </View>
            <View style={styles.monoRow}>
              <Text style={styles.monoBold}>Total Payable:</Text>
              <Text style={styles.monoBold}>
                Rs.{order.totalPayable.toFixed(2)}
              </Text>
            </View>

            <Text style={styles.monoDivider}>
              --------------------------------
            </Text>

            <View style={styles.monoRow}>
              <Text style={styles.mono}>Paid UPI:</Text>
              <Text style={styles.mono}>Rs.{order.paidUpi.toFixed(2)}</Text>
            </View>
            <View style={styles.monoRow}>
              <Text style={styles.mono}>Paid Cash:</Text>
              <Text style={styles.mono}>Rs.{order.paidCash.toFixed(2)}</Text>
            </View>
            <View style={styles.monoRow}>
              <Text style={styles.monoBold}>Total Paid:</Text>
              <Text style={styles.monoBold}>Rs.{totalPaid.toFixed(2)}</Text>
            </View>

            <Text style={styles.monoDivider}>
              ================================
            </Text>

            <View style={styles.monoRow}>
              <Text style={styles.monoTotal}>CLOSING DUE:</Text>
              <Text style={styles.monoTotal}>
                Rs.{order.closingDue.toFixed(2)}
              </Text>
            </View>
          </ScrollView>

          {/* Primary Action: 1-Tap Direct Bluetooth ESC/POS Print for Mentation MT580P */}
          <TouchableOpacity
            onPress={handleBluetoothPrint}
            disabled={isBusy}
            style={[styles.printBtn, isBusy && { opacity: 0.7 }]}
          >
            {busyAction === "BT" ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.printBtnText}>
                🖨️ Print Bluetooth (MT580P {paperWidth}mm)
              </Text>
            )}
          </TouchableOpacity>

          <View style={styles.secondaryRow}>
            <TouchableOpacity
              onPress={handleShareText}
              disabled={isBusy}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: isDark ? "#0F172A" : "#EEF2FF",
                  borderColor: isDark ? "#334155" : "#C7D2FE",
                },
              ]}
            >
              {busyAction === "TEXT" ? (
                <ActivityIndicator size="small" color="#4F46E5" />
              ) : (
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: isDark ? "#C7D2FE" : "#3730A3" },
                  ]}
                >
                  📤 Share Text
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSharePdf}
              disabled={isBusy}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: isDark ? "#0F172A" : "#F1F5F9",
                  borderColor: isDark ? "#334155" : "#CBD5E1",
                },
              ]}
            >
              {busyAction === "PDF" ? (
                <ActivityIndicator size="small" color="#334155" />
              ) : (
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: isDark ? "#F8FAFC" : "#0F172A" },
                  ]}
                >
                  📄 PDF
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSystemPrint}
              disabled={isBusy}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: isDark ? "#0F172A" : "#F1F5F9",
                  borderColor: isDark ? "#334155" : "#CBD5E1",
                },
              ]}
            >
              {busyAction === "SYS" ? (
                <ActivityIndicator size="small" color="#334155" />
              ) : (
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: isDark ? "#F8FAFC" : "#0F172A" },
                  ]}
                >
                  🖨️ System
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={[styles.secondaryRow, { marginTop: 8 }]}>
            {onEditInvoice ? (
              <TouchableOpacity
                onPress={() => {
                  const target = order;
                  onClose();
                  onEditInvoice(target);
                }}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: "#FEF3C7",
                    borderColor: "#FCD34D",
                  },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: "#92400E" }]}>
                  ✏️ Edit Invoice
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                  borderColor: isDark ? "#334155" : "#CBD5E1",
                },
              ]}
            >
              <Text
                style={[
                  styles.secondaryBtnText,
                  { color: isDark ? "#CBD5E1" : "#475569" },
                ]}
              >
                Done
              </Text>
            </TouchableOpacity>
          </View>

          <Text
            style={{
              fontSize: 10.5,
              color: isDark ? "#94A3B8" : "#64748B",
              textAlign: "center",
              marginTop: 8,
            }}
          >
            MT580P Setup: Pair via Bluetooth (PIN 0000/1234) and select MT580P in RawBT app for 1-tap printing.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    borderTopWidth: 1,
    maxHeight: "90%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#059669",
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  closeBtnText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#94A3B8",
  },
  widthToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  widthPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  receiptPaper: {
    backgroundColor: "#FFFDF7",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 14,
    maxHeight: 280,
    marginBottom: 12,
  },
  monoCenterBold: {
    fontFamily: "monospace",
    fontSize: 13,
    fontWeight: "900",
    color: "#0F172A",
    textAlign: "center",
  },
  monoCenter: {
    fontFamily: "monospace",
    fontSize: 11,
    color: "#334155",
    textAlign: "center",
    marginTop: 2,
  },
  monoDivider: {
    fontFamily: "monospace",
    fontSize: 11,
    color: "#64748B",
    textAlign: "center",
    marginVertical: 4,
  },
  monoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 1.5,
  },
  mono: {
    fontFamily: "monospace",
    fontSize: 11.5,
    color: "#1E293B",
  },
  monoBold: {
    fontFamily: "monospace",
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0F172A",
  },
  monoTotal: {
    fontFamily: "monospace",
    fontSize: 13.5,
    fontWeight: "900",
    color: "#0F172A",
  },
  printBtn: {
    backgroundColor: "#059669",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  printBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
  },
});
