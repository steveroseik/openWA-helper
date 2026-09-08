import { getOpenWABaseUrl, getOpenWARequestTimeoutMs } from "@/lib/config";
import { OpenWAGroup, OpenWAGroupInfo, OpenWASession } from "@/lib/types";

function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function getBaseUrl() {
  return getOpenWABaseUrl();
}

function getApiKey() {
  return requireEnv("OPENWA_API_KEY");
}

type OpenWARequestInit = RequestInit & {
  timeoutMs?: number;
};

async function request<T>(path: string, init?: OpenWARequestInit): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = init?.timeoutMs ?? getOpenWARequestTimeoutMs();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;

  try {
    response = await fetch(`${getBaseUrl()}/api${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": getApiKey(),
        ...init?.headers
      },
      cache: "no-store",
      signal: controller.signal
    });
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`OpenWA request timed out after ${timeoutMs}ms`);
    }

    throw error;
  }

  clearTimeout(timeoutId);

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `OpenWA request failed with status ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

function extractArrayPayload(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const candidateKeys = ["data", "sessions", "groups", "result"];

    for (const key of candidateKeys) {
      const candidate = record[key];
      if (Array.isArray(candidate)) {
        return candidate;
      }
    }
  }

  return [];
}

function normalizeSession(raw: Record<string, unknown>, index: number): OpenWASession {
  return {
    id: String(raw.id ?? raw.sessionId ?? raw.name ?? `session-${index}`),
    name: String(raw.name ?? raw.sessionName ?? raw.id ?? `Session ${index + 1}`),
    status: String(raw.status ?? "unknown"),
    phone: raw.phone ? String(raw.phone) : null
  };
}

function normalizeGroup(raw: Record<string, unknown>, index: number): OpenWAGroup {
  return {
    id: String(raw.id ?? raw.groupId ?? raw.gid ?? `group-${index}`),
    name: String(raw.name ?? raw.subject ?? raw.id ?? `Group ${index + 1}`),
    participantCount:
      typeof raw.participantCount === "number"
        ? raw.participantCount
        : typeof raw.size === "number"
          ? raw.size
          : undefined
  };
}

export async function listSessions() {
  const payload = await request<unknown>("/sessions");
  return extractArrayPayload(payload).map((item, index) =>
    normalizeSession((item ?? {}) as Record<string, unknown>, index)
  );
}

export async function listGroups(sessionId: string) {
  const payload = await request<unknown>(`/sessions/${sessionId}/groups`);
  return extractArrayPayload(payload).map((item, index) =>
    normalizeGroup((item ?? {}) as Record<string, unknown>, index)
  );
}

export async function getGroupInfo(sessionId: string, groupId: string) {
  return request<OpenWAGroupInfo>(`/sessions/${sessionId}/groups/${groupId}`);
}

export async function createGroup(sessionId: string, name: string, participants: string[]) {
  return request<unknown>(`/sessions/${sessionId}/groups`, {
    method: "POST",
    body: JSON.stringify({
      name,
      participants
    })
  });
}

export async function addParticipants(sessionId: string, groupId: string, participants: string[]) {
  return request<unknown>(`/sessions/${sessionId}/groups/${groupId}/participants`, {
    method: "POST",
    body: JSON.stringify({
      participants
    })
  });
}

export async function sendTextMessage(sessionId: string, chatId: string, text: string) {
  return request<unknown>(`/sessions/${sessionId}/messages/send-text`, {
    method: "POST",
    body: JSON.stringify({
      chatId,
      text
    })
  });
}

export function getOpenWADocsUrl() {
  return `${getBaseUrl()}/api-docs/`;
}
