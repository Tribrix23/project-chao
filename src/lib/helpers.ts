import { CURRENCY_SYMBOL } from "./config";

export type AvailabilityState = "available" | "low_stock" | "out_of_stock";

export interface ProductRecord {
  id: number;
  product_id: number;
  sku: string;
  name: string;
  product_name: string;
  category_name: string;
  category_slug: string;
  brand: string | null;
  description: string | null;
  price: string;
  stock_quantity: number;
  low_stock_threshold: number;
  availability_status: AvailabilityState;
  raw_availability_status: string;
  floor_number: number;
  floor_label: string;
  section_label: string;
  aisle_label: string;
  shelf_label: string;
  bin_location: string | null;
  location_note: string | null;
  image_path: string | null;
  is_active: number;
}

export function decimalToCentavos(amount: string | number): number {
  const str = String(amount ?? "").trim();
  if (str === "" || !/^-?\d+(?:\.\d+)?$/.test(str)) {
    return 0;
  }
  const negative = str.startsWith("-");
  const clean = negative ? str.slice(1) : str;
  const [wholeRaw, fracRaw = "00"] = clean.split(".");
  let whole = Number.parseInt(wholeRaw, 10);
  const fracPadded = fracRaw.slice(0, 3).padEnd(3, "0");
  let cents = Number.parseInt(fracPadded.slice(0, 2), 10);
  const thirdDigit = Number.parseInt(fracPadded[2], 10);

  if (thirdDigit >= 5) {
    cents += 1;
    if (cents >= 100) {
      whole += 1;
      cents -= 100;
    }
  }
  const total = whole * 100 + cents;
  return negative ? -total : total;
}

export function centavosToDecimal(centavos: number): string {
  const negative = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${cents}`;
}

export function calculateLineSubtotal(unitPrice: string | number, quantity: number): string {
  if (quantity <= 0) return "0.00";
  const unitCentavos = decimalToCentavos(unitPrice);
  return centavosToDecimal(unitCentavos * quantity);
}

export function sumDecimalAmounts(amounts: Array<string | number>): string {
  let sum = 0;
  for (const amt of amounts) {
    sum += decimalToCentavos(amt);
  }
  return centavosToDecimal(sum);
}

export function formatPeso(amount: string | number): string {
  const centavos = decimalToCentavos(amount);
  const negative = centavos < 0;
  const abs = Math.abs(centavos);
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${CURRENCY_SYMBOL}${whole.toLocaleString("en-US")}.${cents}`;
}

export function effectiveAvailability(product: {
  stock_quantity?: number;
  availability_status?: string;
  low_stock_threshold?: number;
  is_active?: number;
}): AvailabilityState {
  const stock = Number(product.stock_quantity ?? 0);
  const rawStatus = String(product.availability_status ?? "out_of_stock").toLowerCase();
  const threshold = Math.max(1, Number(product.low_stock_threshold ?? 5));
  const isActive = Number(product.is_active ?? 1);

  if (stock <= 0 || rawStatus === "out_of_stock" || rawStatus === "out of stock" || isActive !== 1) {
    return "out_of_stock";
  }
  if (rawStatus === "low_stock" || rawStatus === "low stock" || stock <= threshold) {
    return "low_stock";
  }
  return "available";
}

export function availabilityLabel(status: string): string {
  switch (status) {
    case "available":
      return "Available";
    case "low_stock":
      return "Low Stock";
    default:
      return "Out of Stock";
  }
}

export function isProductPurchasable(product: {
  stock_quantity?: number;
  availability_status?: string;
  low_stock_threshold?: number;
  is_active?: number;
}): boolean {
  return effectiveAvailability(product) !== "out_of_stock" && Number(product.stock_quantity ?? 0) > 0;
}

export function formatDatetime(datetime: string | null | undefined): string {
  if (!datetime) return "—";
  const iso = datetime.includes("T") ? datetime : datetime.replace(" ", "T");
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return datetime;
  }
  const datePart = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
  return `${datePart} · ${timePart}`;
}

export function parseManilaSqlTimestamp(datetime: string | null | undefined): number {
  if (!datetime) return Date.now();
  const normalized = datetime.includes("T") ? datetime : datetime.replace(" ", "T");
  // Treat stored Manila localtime string as +08:00
  const withOffset = normalized.includes("+") || normalized.endsWith("Z") ? normalized : `${normalized}+08:00`;
  const ms = Date.parse(withOffset);
  return Number.isNaN(ms) ? Date.now() : ms;
}

export function safeReturnUrl(url: string | null | undefined, fallback = "/browse"): string {
  if (!url || !url.trim()) return fallback;
  const trimmed = url.trim();
  if (/^(?:https?:|\/\/|javascript:|data:)/i.test(trimmed)) {
    return fallback;
  }
  if (!trimmed.startsWith("/")) {
    return `/${trimmed.replace(/\.php(\?|$)/, "$1")}`;
  }
  return trimmed;
}
