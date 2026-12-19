import { Alert, Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { RetailerOrder } from "../feature/dse/types/dse.types";

export type ThermalPaperWidth = 58 | 80;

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

export async function printThermalReceipt(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  const html = buildThermalReceiptHtml(order, widthMm);
  try {
    await Print.printAsync({ html });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.toLowerCase().includes("cancel") ||
      msg.toLowerCase().includes("dismiss")
    ) {
      return;
    }
    Alert.alert(
      "Thermal Print Notice",
      "Could not open the print service directly. Try 'Share / Save PDF' to send to your Bluetooth thermal printer app.",
    );
  }
}

export async function shareThermalReceiptPdf(
  order: RetailerOrder,
  widthMm: ThermalPaperWidth = 58,
): Promise<void> {
  const html = buildThermalReceiptHtml(order, widthMm);
  try {
    const { uri } = await Print.printToFileAsync({ html });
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
      Alert.alert("Receipt Ready", `Saved bill ${order.invoiceNumber}`);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.toLowerCase().includes("cancel") ||
      msg.toLowerCase().includes("dismiss")
    ) {
      return;
    }
    Alert.alert("Share Failed", "Unable to generate or share the thermal receipt.");
  }
}
