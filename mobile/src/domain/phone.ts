// Bangladeshi mobile numbers and staff PINs. Shared by the app and the server.

/** Normalises "+880 1712-345678", "8801712345678" or "01712345678" to "01712345678". Null if invalid. */
export function normalizeBdPhone(input: string): string | null {
  let d = String(input ?? '').replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))).replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(2);
  else if (d.startsWith('88')) d = d.slice(2);
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}

/** Every PIN is exactly 5 digits. */
export const PIN_LENGTH = 5;
export const isValidPin = (pin: string) => /^\d{5}$/.test(String(pin ?? ''));
