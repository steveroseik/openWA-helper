import { ParsedPhonePreview } from "@/lib/types";

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9"
};

function normalizeNumerals(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, (char) => ARABIC_INDIC_MAP[char] ?? char);
}

function extractTokenCandidate(token: string) {
  const match = token.match(/(?:\+|00)?[\d\s().-]{6,}\d/);
  return match?.[0] ?? token;
}

function normalizeToDigits(token: string, defaultCountry: string) {
  const candidate = extractTokenCandidate(normalizeNumerals(token).trim());
  if (!candidate) {
    return null;
  }

  const cleaned = candidate.replace(/[^\d+]/g, "");
  if (!cleaned) {
    return null;
  }

  let digits = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (!/^\d+$/.test(digits)) {
    return null;
  }

  if (defaultCountry === "EG") {
    if (digits.startsWith("0") && digits.length === 11) {
      digits = `20${digits.slice(1)}`;
    }

    if (digits.startsWith("1") && digits.length === 10) {
      digits = `20${digits}`;
    }

    if (digits.startsWith("20") && digits.length === 12) {
      return digits;
    }
  }

  if (digits.length >= 10 && digits.length <= 15 && !digits.startsWith("0")) {
    return digits;
  }

  return null;
}

export function parsePhoneInput(input: string, defaultCountry = "EG"): ParsedPhonePreview {
  const prepared = normalizeNumerals(input)
    .replace(/\u00a0/g, " ")
    .replace(/[|/]+/g, ",")
    .replace(/\r/g, "\n");

  const rawTokens = prepared
    .split(/[\n,;\t]+| {2,}/)
    .map((token) => token.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const token of rawTokens) {
    const normalized = normalizeToDigits(token, defaultCountry);
    if (!normalized) {
      invalid.push(token);
      continue;
    }

    if (seen.has(normalized)) {
      duplicates.add(normalized);
      continue;
    }

    seen.add(normalized);
    valid.push(normalized);
  }

  return {
    rawCount: rawTokens.length,
    valid,
    duplicates: Array.from(duplicates),
    invalid
  };
}

export function toWid(phoneDigits: string) {
  return `${phoneDigits}@c.us`;
}
