const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

export function formatPrice(minor: number | null): string {
  return minor == null ? "Free" : naira.format(minor / 100);
}
