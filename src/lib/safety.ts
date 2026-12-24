export const MESSAGE_SEND_INTERVAL_MS_DEFAULT = 60000;
export const MESSAGE_SEND_INTERVAL_MS_MIN = 30000;

export const MEMBER_ADD_INTERVAL_MS_DEFAULT = 120000;
export const MEMBER_ADD_INTERVAL_MS_MIN = 60000;
export const MEMBER_BATCH_WARNING_THRESHOLD = 5;

export function parseIntervalMs(value: unknown, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }

  return Math.floor(parsed);
}
