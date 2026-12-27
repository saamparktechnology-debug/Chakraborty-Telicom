import { PermissionsAndroid, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export interface BluetoothPrinterDevice {
  name: string;
  address: string;
  bonded?: boolean;
}

const SAVED_BT_PRINTER_KEY = "amul_saved_bt_thermal_printer_v1";

interface NativeBtDevice {
  name?: string;
  address?: string;
  id?: string;
  bonded?: boolean;
  isConnected?: () => Promise<boolean>;
  connect?: (options?: Record<string, unknown>) => Promise<boolean>;
  write?: (data: string, encoding?: string) => Promise<boolean>;
  disconnect?: () => Promise<boolean>;
}

interface NativeBtClassicModule {
  isBluetoothAvailable?: () => Promise<boolean>;
  isBluetoothEnabled?: () => Promise<boolean>;
  requestBluetoothEnabled?: () => Promise<boolean>;
  getBondedDevices?: () => Promise<NativeBtDevice[]>;
  startDiscovery?: () => Promise<NativeBtDevice[]>;
  cancelDiscovery?: () => Promise<boolean>;
  getConnectedDevice?: (address: string) => Promise<NativeBtDevice | null>;
  connectToDevice?: (
    address: string,
    options?: Record<string, unknown>,
  ) => Promise<NativeBtDevice>;
}

function getNativeBluetoothModule(): NativeBtClassicModule | null {
  if (Platform.OS !== "android") return null;
  try {
    // Dynamic require so Expo Go / Web / iOS never crash when the native module isn't linked
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-bluetooth-classic");
    const bt: NativeBtClassicModule | undefined = mod?.default ?? mod;
    if (bt && typeof bt.getBondedDevices === "function") {
      return bt;
    }
    return null;
  } catch {
    return null;
  }
}

export function isNativeBluetoothAvailable(): boolean {
  return getNativeBluetoothModule() !== null;
}

export async function getSavedBluetoothPrinter(): Promise<BluetoothPrinterDevice | null> {
  try {
    let raw: string | null = null;
    if (Platform.OS === "web") {
      raw =
        typeof window !== "undefined"
          ? window.localStorage.getItem(SAVED_BT_PRINTER_KEY)
          : null;
    } else {
      raw = await SecureStore.getItemAsync(SAVED_BT_PRINTER_KEY);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BluetoothPrinterDevice>;
    if (parsed && typeof parsed.address === "string" && parsed.address.trim()) {
      return {
        name: parsed.name || "Bluetooth Printer",
        address: parsed.address.trim(),
        bonded: parsed.bonded ?? true,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveBluetoothPrinter(
  device: BluetoothPrinterDevice,
): Promise<void> {
  const payload = JSON.stringify({
    name: device.name || "Bluetooth Printer",
    address: device.address,
    bonded: device.bonded ?? true,
  });
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SAVED_BT_PRINTER_KEY, payload);
      }
      return;
    }
    await SecureStore.setItemAsync(SAVED_BT_PRINTER_KEY, payload);
  } catch {
    // ignore storage errors
  }
}

export async function clearSavedBluetoothPrinter(): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(SAVED_BT_PRINTER_KEY);
      }
      return;
    }
    await SecureStore.deleteItemAsync(SAVED_BT_PRINTER_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const apiLevel =
    typeof Platform.Version === "number"
      ? Platform.Version
      : parseInt(String(Platform.Version), 10) || 0;

  try {
    if (apiLevel >= 31) {
      const result = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ]);
      const scanOk =
        result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
        PermissionsAndroid.RESULTS.GRANTED;
      const connectOk =
        result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] ===
        PermissionsAndroid.RESULTS.GRANTED;
      return scanOk && connectOk;
    }

    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: "Bluetooth Printer Permission",
        message:
          "Amul Party needs Bluetooth & Location permission to discover and connect to your thermal printer.",
        buttonPositive: "Allow",
        buttonNegative: "Cancel",
      },
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

function mapDevice(d: NativeBtDevice, bondedFallback = false): BluetoothPrinterDevice | null {
  const address = String(d.address || d.id || "").trim();
  if (!address) return null;
  return {
    name: String(d.name || "Bluetooth Device").trim(),
    address,
    bonded: d.bonded ?? bondedFallback,
  };
}

async function ensureBluetoothReady(bt: NativeBtClassicModule): Promise<void> {
  const permsOk = await requestBluetoothPermissions();
  if (!permsOk) {
    throw new Error(
      "Bluetooth permission denied. Allow Nearby Devices / Bluetooth in Android Settings.",
    );
  }

  if (typeof bt.isBluetoothEnabled === "function") {
    const enabled = await bt.isBluetoothEnabled();
    if (!enabled) {
      if (typeof bt.requestBluetoothEnabled === "function") {
        const turnedOn = await bt.requestBluetoothEnabled();
        if (!turnedOn) {
          throw new Error("Please turn ON Bluetooth on your phone to connect your printer.");
        }
      } else {
        throw new Error("Bluetooth is OFF. Turn ON Bluetooth in phone settings and try again.");
      }
    }
  }
}

export async function listPairedBluetoothPrinters(): Promise<BluetoothPrinterDevice[]> {
  const bt = getNativeBluetoothModule();
  if (!bt || typeof bt.getBondedDevices !== "function") {
    throw new Error(
      "Native Bluetooth module is not linked in this build. Install the latest EAS APK to use direct Bluetooth printing.",
    );
  }

  await ensureBluetoothReady(bt);
  const raw = await bt.getBondedDevices();
  const seen = new Set<string>();
  const devices: BluetoothPrinterDevice[] = [];
  for (const item of raw || []) {
    const mapped = mapDevice(item, true);
    if (mapped && !seen.has(mapped.address)) {
      seen.add(mapped.address);
      devices.push(mapped);
    }
  }
  return devices;
}

export async function discoverNearbyBluetoothPrinters(): Promise<BluetoothPrinterDevice[]> {
  const bt = getNativeBluetoothModule();
  if (!bt) {
    throw new Error(
      "Native Bluetooth module is not linked in this build. Install the latest EAS APK to scan Bluetooth printers.",
    );
  }

  await ensureBluetoothReady(bt);

  const paired = await listPairedBluetoothPrinters();
  const seen = new Set<string>(paired.map((d) => d.address));
  const combined: BluetoothPrinterDevice[] = [...paired];

  if (typeof bt.startDiscovery === "function") {
    try {
      const discovered = await bt.startDiscovery();
      for (const item of discovered || []) {
        const mapped = mapDevice(item, false);
        if (mapped && !seen.has(mapped.address)) {
          seen.add(mapped.address);
          combined.push(mapped);
        }
      }
    } finally {
      if (typeof bt.cancelDiscovery === "function") {
        await bt.cancelDiscovery().catch(() => {});
      }
    }
  }

  return combined;
}

export async function printEscPosOverBluetooth(
  address: string,
  base64EscPos: string,
): Promise<void> {
  const bt = getNativeBluetoothModule();
  if (!bt || typeof bt.connectToDevice !== "function") {
    throw new Error(
      "Native Bluetooth module is not available in Expo Go. Build and install the Android APK, or use RawBT / Share Text.",
    );
  }

  await ensureBluetoothReady(bt);

  let device: NativeBtDevice | null = null;
  if (typeof bt.getConnectedDevice === "function") {
    try {
      device = await bt.getConnectedDevice(address);
    } catch {
      device = null;
    }
  }

  const alreadyConnected =
    device && typeof device.isConnected === "function"
      ? await device.isConnected().catch(() => false)
      : false;

  if (!device || !alreadyConnected) {
    device = await bt.connectToDevice(address, {
      CONNECTOR_TYPE: "rfcomm",
      DELIMITER: "",
      SECURE_SOCKET: false,
    });
  }

  if (!device || typeof device.write !== "function") {
    throw new Error(
      "Connected to Bluetooth printer, but write channel was unavailable. Power-cycle the printer and try again.",
    );
  }

  const ok = await device.write(base64EscPos, "base64");
  if (ok === false) {
    throw new Error(
      "Bluetooth printer rejected print data. Check paper roll and battery, then retry.",
    );
  }

  // Give the 58mm thermal buffer a brief moment to finish flushing before returning
  await new Promise((resolve) => setTimeout(resolve, 300));
}
