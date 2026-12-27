import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { RetailerOrder } from "../types/dse.types";
import {
  buildEscPosReceiptBase64,
  printViaBluetoothEscPos,
  printThermalReceipt,
  shareThermalReceiptPdf,
  shareThermalReceiptText,
  ThermalPaperWidth,
} from "../../../lib/thermal-print";
import {
  BluetoothPrinterDevice,
  discoverNearbyBluetoothPrinters,
  getSavedBluetoothPrinter,
  isNativeBluetoothAvailable,
  listPairedBluetoothPrinters,
  printEscPosOverBluetooth,
  saveBluetoothPrinter,
} from "../../../lib/bluetooth-printer";

interface ThermalReceiptModalProps {
  order: RetailerOrder | null;
  isDark: boolean;
  onClose: () => void;
  onEditInvoice?: (order: RetailerOrder) => void;
}

type PrinterConnectionMode = "BLUETOOTH" | "WIFI";

export function ThermalReceiptModal({
  order,
  isDark,
  onClose,
  onEditInvoice,
}: ThermalReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(58);
  const [connectionMode, setConnectionMode] =
    useState<PrinterConnectionMode>("BLUETOOTH");
  const [busyAction, setBusyAction] = useState<
    null | "BT_DIRECT" | "RAWBT" | "TEXT" | "PDF" | "WIFI"
  >(null);

  const [savedPrinter, setSavedPrinter] =
    useState<BluetoothPrinterDevice | null>(null);
  const [showBtPicker, setShowBtPicker] = useState(false);
  const [btDevices, setBtDevices] = useState<BluetoothPrinterDevice[]>([]);
  const [btLoading, setBtLoading] = useState(false);
  const [btScanning, setBtScanning] = useState(false);
  const [btMessage, setBtMessage] = useState<string | null>(null);
  const [btError, setBtError] = useState<string | null>(null);

  const nativeBtSupported = isNativeBluetoothAvailable();

  useEffect(() => {
    if (!order) return;
    setBtError(null);
    setBtMessage(null);
    getSavedBluetoothPrinter().then((dev) => {
      if (dev) setSavedPrinter(dev);
    });
  }, [order]);

  if (!order) return null;

  const activeItems = (order.items || []).filter(
    (item) => (item.deliveredQty || item.indentedQty) > 0,
  );
  const totalGst = Number(order.gstAmount || 0);
  const cgst = totalGst / 2;
  const sgst = totalGst - cgst;
  const totalPaid = Number(order.paidUpi || 0) + Number(order.paidCash || 0);

  const loadPairedPrinters = async () => {
    setBtLoading(true);
    setBtError(null);
    setBtMessage(null);
    try {
      const list = await listPairedBluetoothPrinters();
      setBtDevices(list);
      if (list.length === 0) {
        setBtMessage(
          "No paired Bluetooth printers found. Pair your printer in Android Bluetooth settings or tap Scan Nearby.",
        );
      }
    } catch (err: unknown) {
      setBtError(
        err instanceof Error
          ? err.message
          : "Could not load paired Bluetooth devices.",
      );
    } finally {
      setBtLoading(false);
    }
  };

  const handleOpenBtPicker = async () => {
    setShowBtPicker(true);
    if (nativeBtSupported) {
      await loadPairedPrinters();
    }
  };

  const handleScanNearby = async () => {
    setBtScanning(true);
    setBtError(null);
    setBtMessage("Scanning nearby Bluetooth printers...");
    try {
      const list = await discoverNearbyBluetoothPrinters();
      setBtDevices(list);
      setBtMessage(
        list.length > 0
          ? `Found ${list.length} Bluetooth device(s). Tap your thermal printer to select.`
          : "No nearby Bluetooth devices found. Ensure printer is powered ON.",
      );
    } catch (err: unknown) {
      setBtError(
        err instanceof Error ? err.message : "Bluetooth scan failed.",
      );
      setBtMessage(null);
    } finally {
      setBtScanning(false);
    }
  };

  const handleSelectBtDevice = async (device: BluetoothPrinterDevice) => {
    await saveBluetoothPrinter(device);
    setSavedPrinter(device);
    setShowBtPicker(false);
    setBtError(null);
    setBtMessage(`Selected Bluetooth printer: ${device.name}`);
  };

  const handleDirectBluetoothPrint = async () => {
    setBtError(null);
    setBtMessage(null);

    if (!nativeBtSupported) {
      // Running in Expo Go or Web where native Bluetooth Classic isn't compiled in:
      // fall back cleanly to RawBT / Share Text so DSE can still print
      setBusyAction("RAWBT");
      try {
        await printViaBluetoothEscPos(order, paperWidth);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (!savedPrinter) {
      await handleOpenBtPicker();
      return;
    }

    setBusyAction("BT_DIRECT");
    try {
      const base64EscPos = buildEscPosReceiptBase64(order, paperWidth);
      await printEscPosOverBluetooth(savedPrinter.address, base64EscPos);
      setBtMessage(
        `Sent ${order.invoiceNumber} to ${savedPrinter.name} (${paperWidth}mm)!`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not print to Bluetooth printer.";
      setBtError(msg);
      Alert.alert("Bluetooth Print Failed", msg, [
        {
          text: "Choose Printer",
          onPress: () => {
            handleOpenBtPicker();
          },
        },
        {
          text: "Try RawBT",
          onPress: () => {
            printViaBluetoothEscPos(order, paperWidth);
          },
        },
        { text: "Close", style: "cancel" },
      ]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRawBtPrint = async () => {
    setBusyAction("RAWBT");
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

  const handleWifiSystemPrint = async () => {
    setBusyAction("WIFI");
    try {
      await printThermalReceipt(order, paperWidth);
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;
  const textPrimary = isDark ? "#F8FAFC" : "#0F172A";
  const textSecondary = isDark ? "#94A3B8" : "#64748B";
  const borderCol = isDark ? "#334155" : "#E2E8F0";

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
              borderColor: borderCol,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.badgeText}>
                INVOICE READY • BLUETOOTH &amp; WI-FI THERMAL BILL
              </Text>
              <Text style={[styles.title, { color: textPrimary }]}>
                {order.invoiceNumber}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Connection Type Toggle: Bluetooth vs Wi-Fi / System */}
            <View
              style={[
                styles.modeSwitchRow,
                {
                  backgroundColor: isDark ? "#0F172A" : "#F1F5F9",
                  borderColor: borderCol,
                },
              ]}
            >
              {(
                [
                  ["BLUETOOTH", "🔵 Bluetooth Printer"],
                  ["WIFI", "📶 Wi-Fi / System Print"],
                ] as const
              ).map(([mode, label]) => {
                const active = connectionMode === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => setConnectionMode(mode)}
                    style={[
                      styles.modeSwitchBtn,
                      active && { backgroundColor: "#4F46E5" },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: active ? "#FFFFFF" : textPrimary,
                      }}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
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
                              borderColor: borderCol,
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

            {/* Bluetooth Printer Selection & Status Box */}
            {connectionMode === "BLUETOOTH" && (
              <View
                style={[
                  styles.btCard,
                  {
                    backgroundColor: isDark ? "#0F172A" : "#F8FAFC",
                    borderColor: borderCol,
                  },
                ]}
              >
                <View style={styles.btHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: "800",
                        color: "#4F46E5",
                      }}
                    >
                      SELECTED BLUETOOTH PRINTER
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "800",
                        color: textPrimary,
                        marginTop: 2,
                      }}
                    >
                      {savedPrinter
                        ? `${savedPrinter.name} (${savedPrinter.address})`
                        : nativeBtSupported
                          ? "No Bluetooth printer selected yet"
                          : "Direct Bluetooth requires installed APK"}
                    </Text>
                  </View>
                  {nativeBtSupported ? (
                    <TouchableOpacity
                      onPress={() =>
                        showBtPicker
                          ? setShowBtPicker(false)
                          : handleOpenBtPicker()
                      }
                      style={styles.btSelectBtn}
                    >
                      <Text style={styles.btSelectBtnText}>
                        {showBtPicker
                          ? "Hide"
                          : savedPrinter
                            ? "Change"
                            : "Select"}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {!nativeBtSupported && (
                  <Text
                    style={{
                      fontSize: 11,
                      color: textSecondary,
                      marginTop: 6,
                    }}
                  >
                    You are running in Expo Go / Web. Install the Android APK
                    for direct Bluetooth pairing, or tap Print below to use
                    RawBT / Share Text right now.
                  </Text>
                )}

                {btError ? (
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: "#DC2626",
                      marginTop: 6,
                    }}
                  >
                    {btError}
                  </Text>
                ) : null}

                {btMessage ? (
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: "#059669",
                      marginTop: 6,
                    }}
                  >
                    {btMessage}
                  </Text>
                ) : null}

                {showBtPicker && nativeBtSupported && (
                  <View style={{ marginTop: 10, gap: 6 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "800",
                          color: textSecondary,
                        }}
                      >
                        PAIRED &amp; NEARBY BLUETOOTH DEVICES
                      </Text>
                      <TouchableOpacity
                        disabled={btScanning || btLoading}
                        onPress={handleScanNearby}
                        style={styles.scanBtn}
                      >
                        <Text style={styles.scanBtnText}>
                          {btScanning ? "Scanning..." : "🔍 Scan Nearby"}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {btLoading || btScanning ? (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          paddingVertical: 8,
                        }}
                      >
                        <ActivityIndicator size="small" color="#4F46E5" />
                        <Text style={{ fontSize: 11.5, color: textSecondary }}>
                          {btScanning
                            ? "Searching for nearby Bluetooth printers..."
                            : "Loading paired Bluetooth devices..."}
                        </Text>
                      </View>
                    ) : null}

                    {btDevices.map((dev) => {
                      const isSel = savedPrinter?.address === dev.address;
                      return (
                        <TouchableOpacity
                          key={dev.address}
                          onPress={() => handleSelectBtDevice(dev)}
                          style={[
                            styles.btDeviceRow,
                            {
                              borderColor: isSel ? "#059669" : borderCol,
                              backgroundColor: isSel
                                ? isDark
                                  ? "#064E3B"
                                  : "#ECFDF5"
                                : isDark
                                  ? "#1E293B"
                                  : "#FFFFFF",
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text
                              style={{
                                fontSize: 12.5,
                                fontWeight: "800",
                                color: textPrimary,
                              }}
                            >
                              {dev.name}
                            </Text>
                            <Text
                              style={{
                                fontSize: 10.5,
                                color: textSecondary,
                              }}
                            >
                              {dev.address} •{" "}
                              {dev.bonded ? "Paired" : "Nearby"}
                            </Text>
                          </View>
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: "800",
                              color: isSel ? "#059669" : "#4F46E5",
                            }}
                          >
                            {isSel ? "✓ Selected" : "Connect"}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* Thermal Paper Preview */}
            <View style={styles.receiptPaper}>
              <View style={{ padding: 12 }}>
                <Text style={styles.monoCenterBold}>
                  AMUL PARTY DISTRIBUTION
                </Text>
                <Text style={styles.monoCenter}>
                  {order.isGstBill
                    ? "TAX INVOICE (GST INCL.)"
                    : "BILL OF SUPPLY (NON-GST)"}
                </Text>
                <Text style={styles.monoCenter}>
                  Inv #: {order.invoiceNumber}
                </Text>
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
                    item.deliveredQty > 0
                      ? item.deliveredQty
                      : item.indentedQty;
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
                  <Text style={styles.monoBold}>
                    Rs.{order.subtotal.toFixed(2)}
                  </Text>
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
                  <Text style={styles.mono}>
                    Rs.{order.paidCash.toFixed(2)}
                  </Text>
                </View>
                <View style={styles.monoRow}>
                  <Text style={styles.monoBold}>Total Paid:</Text>
                  <Text style={styles.monoBold}>
                    Rs.{totalPaid.toFixed(2)}
                  </Text>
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
              </View>
            </View>
          </ScrollView>

          {/* Primary Print CTA based on Connection Mode */}
          {connectionMode === "BLUETOOTH" ? (
            <TouchableOpacity
              onPress={handleDirectBluetoothPrint}
              disabled={isBusy}
              style={[styles.printBtn, isBusy && { opacity: 0.7 }]}
            >
              {busyAction === "BT_DIRECT" || busyAction === "RAWBT" ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.printBtnText}>
                  {savedPrinter && nativeBtSupported
                    ? `🖨️ Print Bluetooth (${savedPrinter.name} • ${paperWidth}mm)`
                    : nativeBtSupported
                      ? "🔵 Select Bluetooth Printer & Print"
                      : `🖨️ Print Bluetooth via RawBT (${paperWidth}mm)`}
                </Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleWifiSystemPrint}
              disabled={isBusy}
              style={[
                styles.printBtn,
                { backgroundColor: "#4F46E5" },
                isBusy && { opacity: 0.7 },
              ]}
            >
              {busyAction === "WIFI" ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.printBtnText}>
                  📶 Print via Wi-Fi / System Printer ({paperWidth}mm)
                </Text>
              )}
            </TouchableOpacity>
          )}

          {/* Secondary Utility Actions */}
          <View style={styles.secondaryRow}>
            <TouchableOpacity
              onPress={handleRawBtPrint}
              disabled={isBusy}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: isDark ? "#0F172A" : "#ECFDF5",
                  borderColor: isDark ? "#334155" : "#A7F3D0",
                },
              ]}
            >
              {busyAction === "RAWBT" ? (
                <ActivityIndicator size="small" color="#059669" />
              ) : (
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: isDark ? "#6EE7B7" : "#047857" },
                  ]}
                >
                  ⚡ RawBT
                </Text>
              )}
            </TouchableOpacity>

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
                  borderColor: borderCol,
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
    maxHeight: "92%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 10,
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
  modeSwitchRow: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    marginBottom: 10,
  },
  modeSwitchBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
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
  btCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  btHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  btSelectBtn: {
    backgroundColor: "#4F46E5",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
  },
  btSelectBtnText: {
    color: "#FFFFFF",
    fontSize: 11.5,
    fontWeight: "800",
  },
  scanBtn: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  scanBtnText: {
    color: "#3730A3",
    fontSize: 11,
    fontWeight: "800",
  },
  btDeviceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  receiptPaper: {
    backgroundColor: "#FFFDF7",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 14,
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
    marginTop: 6,
    marginBottom: 10,
  },
  printBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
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
