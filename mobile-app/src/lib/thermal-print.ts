import { Alert, Linking, Platform, Share } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { RetailerOrder } from "../feature/dse/types/dse.types";

export type ThermalPaperWidth = 58 | 80;

const RAWBT_PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter";

function esc(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtMoney(n: number | undefined | null): string {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

function sanitizeAscii(value: string | number | null | undefined): string {
  // Mentation MT580P uses CP437/PC850 by default — replace ₹ and non-ASCII to avoid garbled output
  return String(value ?? "")
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function padRow(left: string, right: string, cols: number): string {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  const minSpace = 1;
  const maxLeft = Math.max(4, cols - r.length - minSpace);
  const trimmedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
  const spaces = Math.max(1, cols - trimmedLeft.length - r.length);
  return `${trimmedLeft}${" ".repeat(spaces)}${r}`;
}

function centerText(text: string, cols: number): string {
  const clean = sanitizeAscii(text);
  if (clean.length >= cols) return clean.slice(0, cols);
  const leftPad = Math.floor((cols - clean.length) / 2);
  return `${" ".repeat(leftPad)}${clean}`;
}

function bytesToBase64(bytes: number[]): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i] & 0xff;
    const hasB2 = i + 1 < bytes.length;
    const hasB3 = i + 2 < bytes.length;
    const b2 = hasB2 ? bytes[i + 1] & 0xff : 0;
    const b3 = hasB3 ? bytes[i + 2] & 0xff : 0;

    const triplet = (b1 << 16) | (b2 << 8) | b3;
    out += chars[(triplet >> 18) & 0x3f];
    out += chars[(triplet >> 12) & 0x3f];
    out += hasB2 ? chars[(triplet >> 6) & 0x3f] : "=";
    out += hasB3 ? chars[triplet & 0x3f] : "=";
  }
  return out;
}

function pushAscii(buf: number[], text: string) {
  const clean = sanitizeAscii(text);
  for (let i = 0; i < clean.length; i++) {
    buf.push(clean.charCodeAt(i) & 0x7f);
  }
}

function pushLine(buf: number[], text: string) {
  pushAscii(buf, text);
  buf.push(0x0a); // LF
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Builds 32-column (58mm MT580P) or 48-column (80mm) plain-text thermal receipt.
 */
export function buildThermalPlainText(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): string {
  const cols = widthMm === 58 ? 32 : 48;
  const dash = "-".repeat(cols);
  const dbl = "=".repeat(cols);

  const billedDate = order.billedAt
    ? new Date(order.billedAt).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : order.deliveryDate;

  const activeItems = (order.items || []).filter(
    (item) => (item.deliveredQty || item.indentedQty) > 0,
  );
  const totalGst = Number(order.gstAmount || 0);
  const cgst = totalGst / 2;
  const sgst = totalGst - cgst;
  const totalPaid = Number(order.paidUpi || 0) + Number(order.paidCash || 0);

  const lines: string[] = [
    centerText("AMUL PARTY DISTRIBUTION", cols),
    centerText(
      order.isGstBill ? "TAX INVOICE (GST INCL.)" : "BILL OF SUPPLY",
      cols,
    ),
    centerText(`INV: ${order.invoiceNumber}`, cols),
    dash,
    padRow("Date:", billedDate, cols),
    padRow("Shop:", order.retailerShopName, cols),
  ];

  if (order.retailerPhone) {
    lines.push(padRow("Phone:", order.retailerPhone, cols));
  }
  if (order.dseName) {
    lines.push(padRow("DSE:", order.dseName, cols));
  }

  lines.push(dbl);
  lines.push(padRow("ITEM / QTY x RATE", "AMT(Rs)", cols));
  lines.push(dash);

  for (const item of activeItems) {
    const qty = item.deliveredQty > 0 ? item.deliveredQty : item.indentedQty;
    const gstTag =
      order.isGstBill && (item.gstPercentage || 0) > 0
        ? ` (${item.gstPercentage}%)`
        : "";
    lines.push(sanitizeAscii(`${item.productName}${gstTag}`).slice(0, cols));
    lines.push(
      padRow(
        `  ${qty} x ${fmtMoney(item.unitPrice)}`,
        fmtMoney(item.lineTotal),
        cols,
      ),
    );
  }

  lines.push(dbl);

  if (order.isGstBill) {
    lines.push(
      padRow("Taxable Value:", `Rs.${fmtMoney(order.taxableSubtotal)}`, cols),
    );
    lines.push(padRow("CGST:", `Rs.${fmtMoney(cgst)}`, cols));
    lines.push(padRow("SGST:", `Rs.${fmtMoney(sgst)}`, cols));
    lines.push(padRow("Total GST:", `Rs.${fmtMoney(totalGst)}`, cols));
    lines.push(dash);
  }

  lines.push(padRow("Current Bill:", `Rs.${fmtMoney(order.subtotal)}`, cols));
  lines.push(
    padRow("Previous Due:", `Rs.${fmtMoney(order.previousDueSnapshot)}`, cols),
  );
  lines.push(
    padRow("Total Payable:", `Rs.${fmtMoney(order.totalPayable)}`, cols),
  );
  lines.push(dash);
  lines.push(padRow("Paid UPI:", `Rs.${fmtMoney(order.paidUpi)}`, cols));
  lines.push(padRow("Paid Cash:", `Rs.${fmtMoney(order.paidCash)}`, cols));
  lines.push(padRow("Total Paid:", `Rs.${fmtMoney(totalPaid)}`, cols));
  lines.push(dbl);
  lines.push(padRow("CLOSING DUE:", `Rs.${fmtMoney(order.closingDue)}`, cols));
  lines.push(dash);
  lines.push(centerText("Thank you for your business!", cols));

  return lines.join("\n");
}

/**
 * Builds raw ESC/POS binary bytes (Base64 encoded) tuned for Mentation Technologies MT580P (58mm Bluetooth thermal printer).
 */
export function buildEscPosReceiptBase64(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): string {
  const cols = widthMm === 58 ? 32 : 48;
  const dash = "-".repeat(cols);
  const dbl = "=".repeat(cols);
  const buf: number[] = [];

  // ESC @ - Initialize printer
  buf.push(0x1b, 0x40);
  // ESC a 1 - Center alignment
  buf.push(0x1b, 0x61, 0x01);
  // ESC E 1 - Bold ON
  buf.push(0x1b, 0x45, 0x01);
  // GS ! 0x01 - Double height for store header
  buf.push(0x1d, 0x21, 0x01);
  pushLine(buf, "AMUL PARTY DISTRIBUTION");
  // GS ! 0x00 - Normal size
  buf.push(0x1d, 0x21, 0x00);
  // ESC E 0 - Bold OFF
  buf.push(0x1b, 0x45, 0x00);
  pushLine(
    buf,
    order.isGstBill ? "TAX INVOICE (GST INCL.)" : "BILL OF SUPPLY (NON-GST)",
  );
  // ESC E 1 - Bold ON
  buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, `INV: ${order.invoiceNumber}`);
  buf.push(0x1b, 0x45, 0x00);

  // ESC a 0 - Left alignment
  buf.push(0x1b, 0x61, 0x00);
  pushLine(buf, dash);

  const billedDate = order.billedAt
    ? new Date(order.billedAt).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : order.deliveryDate;

  pushLine(buf, padRow("Date:", billedDate, cols));
  buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, padRow("Shop:", order.retailerShopName, cols));
  buf.push(0x1b, 0x45, 0x00);
  if (order.retailerPhone) {
    pushLine(buf, padRow("Phone:", order.retailerPhone, cols));
  }
  if (order.dseName) {
    pushLine(buf, padRow("DSE:", order.dseName, cols));
  }

  pushLine(buf, dbl);
  buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, padRow("ITEM / QTY x RATE", "AMT(Rs)", cols));
  buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, dash);

  const activeItems = (order.items || []).filter(
    (item) => (item.deliveredQty || item.indentedQty) > 0,
  );
  for (const item of activeItems) {
    const qty = item.deliveredQty > 0 ? item.deliveredQty : item.indentedQty;
    const gstTag =
      order.isGstBill && (item.gstPercentage || 0) > 0
        ? ` (${item.gstPercentage}%)`
        : "";
    buf.push(0x1b, 0x45, 0x01);
    pushLine(buf, sanitizeAscii(`${item.productName}${gstTag}`).slice(0, cols));
    buf.push(0x1b, 0x45, 0x00);
    pushLine(
      buf,
      padRow(
        ` ${qty} x ${fmtMoney(item.unitPrice)}`,
        fmtMoney(item.lineTotal),
        cols,
      ),
    );
  }

  const totalGst = Number(order.gstAmount || 0);
  const cgst = totalGst / 2;
  const sgst = totalGst - cgst;
  const totalPaid = Number(order.paidUpi || 0) + Number(order.paidCash || 0);

  pushLine(buf, dbl);
  if (order.isGstBill) {
    pushLine(
      buf,
      padRow("Taxable Value:", `Rs.${fmtMoney(order.taxableSubtotal)}`, cols),
    );
    pushLine(buf, padRow("CGST:", `Rs.${fmtMoney(cgst)}`, cols));
    pushLine(buf, padRow("SGST:", `Rs.${fmtMoney(sgst)}`, cols));
    pushLine(buf, padRow("Total GST:", `Rs.${fmtMoney(totalGst)}`, cols));
    pushLine(buf, dash);
  }

  buf.push(0x1b, 0x45, 0x01);
  pushLine(
    buf,
    padRow("Current Bill:", `Rs.${fmtMoney(order.subtotal)}`, cols),
  );
  buf.push(0x1b, 0x45, 0x00);
  pushLine(
    buf,
    padRow("Previous Due:", `Rs.${fmtMoney(order.previousDueSnapshot)}`, cols),
  );
  buf.push(0x1b, 0x45, 0x01);
  pushLine(
    buf,
    padRow("Total Payable:", `Rs.${fmtMoney(order.totalPayable)}`, cols),
  );
  buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, dash);
  pushLine(buf, padRow("Paid UPI:", `Rs.${fmtMoney(order.paidUpi)}`, cols));
  pushLine(buf, padRow("Paid Cash:", `Rs.${fmtMoney(order.paidCash)}`, cols));
  buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, padRow("Total Paid:", `Rs.${fmtMoney(totalPaid)}`, cols));
  pushLine(buf, dbl);
  // Double height bold for closing due
  buf.push(0x1d, 0x21, 0x01);
  pushLine(
    buf,
    padRow("CLOSING DUE:", `Rs.${fmtMoney(order.closingDue)}`, cols),
  );
  buf.push(0x1d, 0x21, 0x00);
  buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, dash);

  // Center footer
  buf.push(0x1b, 0x61, 0x01);
  pushLine(buf, "Thank you for your business!");
  pushLine(buf, "Amul Party Distribution");
  // Feed 4 lines for manual tear bar on MT580P
  buf.push(0x1b, 0x64, 0x04);

  return bytesToBase64(buf);
}

/**
 * 1-tap direct ESC/POS print to Mentation Technologies MT580P via RawBT Bluetooth bridge on Android.
 * Never hangs; offers instant fallback to Share Text or Play Store RawBT install if not installed.
 */
export async function printViaBluetoothEscPos(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  if (Platform.OS === "web") {
    await printThermalReceipt(order, widthMm);
    return;
  }

  const base64EscPos = buildEscPosReceiptBase64(order, widthMm);
  const rawbtUrl = `rawbt:base64,${base64EscPos}`;

  try {
    if (Platform.OS === "android") {
      // Directly attempt RawBT intent; on Android 11+ canOpenURL can return false without queries manifest,
      // so calling openURL directly with catch is faster and more reliable.
      await Linking.openURL(rawbtUrl);
      return;
    }
  } catch {
    // RawBT not installed or intent declined — show clear 1-tap options for MT580P
  }

  Alert.alert(
    "Connect Mentation MT580P Printer",
    "RawBT Bluetooth print service was not found on this phone.\n\nFor instant 1-tap printing to Mentation MT580P (58mm):\n1. Pair MT580P in phone Bluetooth (PIN 0000 or 1234)\n2. Install free RawBT app & select MT580P\n\nOr share the formatted 58mm receipt text to your existing Bluetooth printer app right now.",
    [
      {
        text: "Share to Printer App",
        onPress: () => {
          shareThermalReceiptText(order, widthMm);
        },
      },
      {
        text: "Install RawBT",
        onPress: () => {
          Linking.openURL(RAWBT_PLAY_STORE_URL).catch(() => {});
        },
      },
      { text: "Cancel", style: "cancel" },
    ],
  );
}

/**
 * Instant plain-text 58mm/80mm receipt share (works with any Bluetooth Thermal Printer app or WhatsApp).
 */
export async function shareThermalReceiptText(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  try {
    const message = buildThermalPlainText(order, widthMm);
    await Share.share({
      title: `Bill ${order.invoiceNumber}`,
      message,
    });
  } catch {
    Alert.alert("Share Failed", "Unable to open the share sheet.");
  }
}

export function buildThermalReceiptHtml(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): string {
  const is58 = widthMm === 58;
  const fontSize = is58 ? "10px" : "11.5px";
  const titleSize = is58 ? "14px" : "16px";
  const contentWidth = is58 ? "54mm" : "74mm";

  const billedDate = order.billedAt
    ? new Date(order.billedAt).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : order.deliveryDate;

  const activeItems = (order.items || []).filter(
    (item) => (item.deliveredQty || item.indentedQty) > 0,
  );

  const itemsRows = activeItems
    .map((item) => {
      const qty = item.deliveredQty > 0 ? item.deliveredQty : item.indentedQty;
      const gstTag =
        order.isGstBill && (item.gstPercentage || 0) > 0
          ? ` <span style="font-size: 9px;">(${item.gstPercentage}% GST)</span>`
          : "";
      return `
        <tr>
          <td colspan="3" style="padding: 3px 0 1px 0; font-weight: 700;">${esc(item.productName)}${gstTag}</td>
        </tr>
        <tr style="border-bottom: 1px dashed #999;">
          <td style="padding: 0 0 3px 0;">${qty} x ${fmtMoney(item.unitPrice)}</td>
          <td style="padding: 0 0 3px 0; text-align: right;" colspan="2"><strong>${fmtMoney(item.lineTotal)}</strong></td>
        </tr>
      `;
    })
    .join("");

  const totalGst = Number(order.gstAmount || 0);
  const cgst = totalGst / 2;
  const sgst = totalGst - cgst;
  const totalPaid = Number(order.paidUpi || 0) + Number(order.paidCash || 0);

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Thermal Bill ${esc(order.invoiceNumber)}</title>
    <style>
      @page {
        size: ${widthMm}mm auto;
        margin: 2mm;
      }
      * {
        box-sizing: border-box;
        font-family: 'Courier New', Courier, monospace;
      }
      body {
        width: ${contentWidth};
        margin: 0 auto;
        padding: 2mm 0;
        color: #000000;
        background: #ffffff;
        font-size: ${fontSize};
        line-height: 1.3;
      }
      .center { text-align: center; }
      .right { text-align: right; }
      .bold { font-weight: 700; }
      .brand {
        font-size: ${titleSize};
        font-weight: 900;
        letter-spacing: 0.5px;
      }
      .divider {
        border-top: 1px dashed #000;
        margin: 5px 0;
      }
      .solid-divider {
        border-top: 1.5px solid #000;
        margin: 5px 0;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      td {
        vertical-align: top;
      }
      .row-pad td {
        padding: 1.5px 0;
      }
      .total-row td {
        padding: 3px 0;
        font-size: ${is58 ? "11.5px" : "13px"};
        font-weight: 900;
      }
      .badge {
        display: inline-block;
        border: 1px solid #000;
        padding: 1px 6px;
        font-weight: 800;
        margin-top: 3px;
      }
    </style>
  </head>
  <body>
    <div class="center">
      <div class="brand">AMUL PARTY DISTRIBUTION</div>
      <div>${order.isGstBill ? "TAX INVOICE (GST INCL.)" : "BILL OF SUPPLY (NON-GST)"}</div>
      <div class="badge">${esc(order.invoiceNumber)}</div>
    </div>

    <div class="divider"></div>

    <table>
      <tr class="row-pad">
        <td>Date:</td>
        <td class="right">${esc(billedDate)}</td>
      </tr>
      <tr class="row-pad">
        <td>Shop:</td>
        <td class="right bold">${esc(order.retailerShopName)}</td>
      </tr>
      ${
        order.retailerPhone
          ? `<tr class="row-pad"><td>Phone:</td><td class="right">${esc(order.retailerPhone)}</td></tr>`
          : ""
      }
      ${
        order.dseName
          ? `<tr class="row-pad"><td>DSE:</td><td class="right">${esc(order.dseName)}</td></tr>`
          : ""
      }
    </table>

    <div class="solid-divider"></div>

    <table>
      <thead>
        <tr style="border-bottom: 1px solid #000;">
          <th style="text-align: left; padding-bottom: 3px;">ITEM / QTY x RATE</th>
          <th style="text-align: right; padding-bottom: 3px;" colspan="2">AMT (Rs)</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <div class="solid-divider"></div>

    <table>
      ${
        order.isGstBill
          ? `
        <tr class="row-pad">
          <td>Taxable Value:</td>
          <td class="right">Rs ${fmtMoney(order.taxableSubtotal)}</td>
        </tr>
        <tr class="row-pad">
          <td>CGST:</td>
          <td class="right">Rs ${fmtMoney(cgst)}</td>
        </tr>
        <tr class="row-pad">
          <td>SGST:</td>
          <td class="right">Rs ${fmtMoney(sgst)}</td>
        </tr>
        <tr class="row-pad bold">
          <td>Total GST:</td>
          <td class="right">Rs ${fmtMoney(totalGst)}</td>
        </tr>
        <tr><td colspan="2"><div class="divider"></div></td></tr>
      `
          : ""
      }
      <tr class="row-pad bold">
        <td>Current Bill:</td>
        <td class="right">Rs ${fmtMoney(order.subtotal)}</td>
      </tr>
      <tr class="row-pad">
        <td>Previous Due:</td>
        <td class="right">Rs ${fmtMoney(order.previousDueSnapshot)}</td>
      </tr>
      <tr class="row-pad bold">
        <td>Total Payable:</td>
        <td class="right">Rs ${fmtMoney(order.totalPayable)}</td>
      </tr>
      <tr><td colspan="2"><div class="divider"></div></td></tr>
      <tr class="row-pad">
        <td>Paid UPI:</td>
        <td class="right">Rs ${fmtMoney(order.paidUpi)}</td>
      </tr>
      <tr class="row-pad">
        <td>Paid Cash:</td>
        <td class="right">Rs ${fmtMoney(order.paidCash)}</td>
      </tr>
      <tr class="row-pad bold">
        <td>Total Paid:</td>
        <td class="right">Rs ${fmtMoney(totalPaid)}</td>
      </tr>
      <tr><td colspan="2"><div class="solid-divider"></div></td></tr>
      <tr class="total-row">
        <td>CLOSING DUE:</td>
        <td class="right">Rs ${fmtMoney(order.closingDue)}</td>
      </tr>
    </table>

    <div class="divider"></div>
    <div class="center" style="margin-top: 4px;">
      <div class="bold">Thank you for your business!</div>
      <div style="font-size: 9px; margin-top: 2px;">Computer Generated Thermal Receipt</div>
    </div>
  </body>
</html>`;
}

/**
 * Android/iOS System Print with a strict 10s timeout guard so the button spinner NEVER hangs.
 */
export async function printThermalReceipt(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  const html = buildThermalReceiptHtml(order, widthMm);
  try {
    await withTimeout(Print.printAsync({ html }), 10000, "System print");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.toLowerCase().includes("cancel") ||
      msg.toLowerCase().includes("dismiss")
    ) {
      return;
    }
    Alert.alert(
      "System Print Unavailable",
      "Android system print did not respond for this thermal printer. Use 'Print Bluetooth (MT580P)' or 'Share Text' instead.",
      [
        {
          text: "Print Bluetooth (MT580P)",
          onPress: () => {
            printViaBluetoothEscPos(order, widthMm);
          },
        },
        {
          text: "Share Text",
          onPress: () => {
            shareThermalReceiptText(order, widthMm);
          },
        },
        { text: "Close", style: "cancel" },
      ],
    );
  }
}

export async function shareThermalReceiptPdf(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  const html = buildThermalReceiptHtml(order, widthMm);
  const widthPts = widthMm === 58 ? 164 : 226;
  try {
    const { uri } = await withTimeout(
      Print.printToFileAsync({ html, width: widthPts }),
      10000,
      "PDF generation",
    );
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        dialogTitle: `Thermal Bill ${order.invoiceNumber}`,
        UTI: "com.adobe.pdf",
      });
    } else if (Platform.OS === "web") {
      await Print.printAsync({ html });
    } else {
      await shareThermalReceiptText(order, widthMm);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.toLowerCase().includes("cancel") ||
      msg.toLowerCase().includes("dismiss")
    ) {
      return;
    }
    // Fallback cleanly to plain-text share so DSE is never blocked
    await shareThermalReceiptText(order, widthMm);
  }
}
