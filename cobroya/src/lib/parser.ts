export const BANKS = [
  "Banco Andino",
  "Banco del Valle",
  "Mi Banco Digital",
  "Banco Altiplano",
] as const;

export type Bank = (typeof BANKS)[number];
export type PaymentStatus = "confirmado" | "dudoso" | "ilegible";

export interface ParsedNotice {
  amount: number;
  sender: string;
  time: string;
}

export interface Payment {
  id: string;
  bank: Bank;
  amount: number;
  sender: string;
  rawText: string;
  receivedAt: string;
  confirmLatencyMs: number;
  status: PaymentStatus;
  readCorrectly: boolean;
}

const patterns: Record<Bank, RegExp> = {
  "Banco Andino": /^Has recibido Bs\s*([\d.,]+) de (.+?) por QR\. Ref \d+$/i,
  "Banco del Valle": /^Abono QR \+([\d.,]+) BOB \| Origen: (.+?) \| (\d{2}:\d{2})$/i,
  "Mi Banco Digital": /^Pago QR recibido: (.+?) envió Bs ([\d.,]+) a las (\d{2}:\d{2})$/i,
  "Banco Altiplano": /^Crédito QR Bs ([\d.,]+) \| De: (.+?) \| Hora: (\d{2}:\d{2})$/i,
};

function amountNumber(value: string): number {
  const normalized = value.includes(",") && value.includes(".")
    ? value.replace(/,/g, "")
    : value.replace(",", ".");
  return Number(normalized);
}

export function parseBankNotice(bank: Bank, rawText: string): ParsedNotice | null {
  const match = rawText.trim().match(patterns[bank]);
  if (!match) return null;

  if (bank === "Banco Andino") {
    const amount = amountNumber(match[1]);
    return Number.isFinite(amount) ? { amount, sender: match[2].trim(), time: "" } : null;
  }
  if (bank === "Banco del Valle") {
    const amount = amountNumber(match[1]);
    return Number.isFinite(amount) ? { amount, sender: match[2].trim(), time: match[3] } : null;
  }
  if (bank === "Mi Banco Digital") {
    const amount = amountNumber(match[2]);
    return Number.isFinite(amount) ? { amount, sender: match[1].trim(), time: match[3] } : null;
  }
  const amount = amountNumber(match[1]);
  return Number.isFinite(amount) ? { amount, sender: match[2].trim(), time: match[3] } : null;
}

export function formatBankNotice(bank: Bank, amount: number, sender: string, date: Date): string {
  const value = amount.toFixed(2);
  const commaValue = value.replace(".", ",");
  const time = date.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false });
  switch (bank) {
    case "Banco Andino":
      return `Has recibido Bs ${commaValue} de ${sender.toUpperCase()} por QR. Ref ${Math.floor(100000 + Math.random() * 900000)}`;
    case "Banco del Valle":
      return `Abono QR +${value} BOB | Origen: ${sender} | ${time}`;
    case "Mi Banco Digital":
      return `Pago QR recibido: ${sender} envió Bs ${value} a las ${time}`;
    case "Banco Altiplano":
      return `Crédito QR Bs ${value} | De: ${sender} | Hora: ${time}`;
  }
}
