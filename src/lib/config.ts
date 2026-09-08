import {
  MEMBER_ADD_INTERVAL_MS_DEFAULT,
  MESSAGE_SEND_INTERVAL_MS_DEFAULT,
  parseIntervalMs
} from "@/lib/safety";

const DEFAULT_PHONE_COUNTRY_FALLBACK = "EG";
const GROUP_VERIFY_DELAY_MS_FALLBACK = 3000;
const OPENWA_REQUEST_TIMEOUT_MS_FALLBACK = 12000;

export function getDefaultPhoneCountry() {
  return (process.env.DEFAULT_PHONE_COUNTRY ?? DEFAULT_PHONE_COUNTRY_FALLBACK).trim() || DEFAULT_PHONE_COUNTRY_FALLBACK;
}

export function getOpenWABaseUrl() {
  const value = process.env.OPENWA_BASE_URL?.trim();
  if (!value) {
    throw new Error("Missing required environment variable: OPENWA_BASE_URL");
  }

  return value.replace(/\/+$/, "");
}

export function getMemberAddIntervalMs() {
  const rawValue = process.env.OPENWA_MEMBER_ADD_INTERVAL_MS?.trim();
  return parseIntervalMs(
    rawValue || MEMBER_ADD_INTERVAL_MS_DEFAULT,
    MEMBER_ADD_INTERVAL_MS_DEFAULT
  );
}

export function getGroupVerifyDelayMs() {
  const rawValue = process.env.OPENWA_GROUP_VERIFY_DELAY_MS?.trim();
  if (!rawValue) {
    return GROUP_VERIFY_DELAY_MS_FALLBACK;
  }

  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return GROUP_VERIFY_DELAY_MS_FALLBACK;
  }

  return Math.floor(parsed);
}

export function getOpenWARequestTimeoutMs() {
  const rawValue = process.env.OPENWA_REQUEST_TIMEOUT_MS?.trim();
  if (!rawValue) {
    return OPENWA_REQUEST_TIMEOUT_MS_FALLBACK;
  }

  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return OPENWA_REQUEST_TIMEOUT_MS_FALLBACK;
  }

  return Math.floor(parsed);
}

export function getMessageSendIntervalMs() {
  const rawValue = process.env.OPENWA_MESSAGE_SEND_INTERVAL_MS?.trim();
  return parseIntervalMs(
    rawValue || MESSAGE_SEND_INTERVAL_MS_DEFAULT,
    MESSAGE_SEND_INTERVAL_MS_DEFAULT
  );
}
