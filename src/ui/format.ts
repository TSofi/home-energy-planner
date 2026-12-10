const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

export const formatMoney = (value: number) => euro.format(value);

export const formatKWh = (value: number) => `${value.toFixed(value < 10 ? 2 : 1)} kWh`;

export function formatWatts(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(2)} kW` : `${Math.round(value)} W`;
}

export const formatTemp = (value: number) => `${(Math.round(value * 10) / 10 || 0).toFixed(1)} °C`;

export function formatHours(exactMinutes: number): string {
  const minutes = Math.round(exactMinutes);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const formatPercent = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)} %` : "–");
