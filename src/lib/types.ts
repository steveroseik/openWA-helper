export type SessionStatus =
  | "created"
  | "initializing"
  | "qr_ready"
  | "authenticating"
  | "ready"
  | "disconnected"
  | "failed"
  | string;

export type OpenWASession = {
  id: string;
  name: string;
  status: SessionStatus;
  phone?: string | null;
};

export type OpenWAGroup = {
  id: string;
  name: string;
  participantCount?: number;
};

export type OpenWAGroupInfo = {
  id: string;
  name: string;
  participants: {
    id: string;
    number?: string;
    name?: string;
    isAdmin?: boolean;
    isSuperAdmin?: boolean;
  }[];
};

export type ParsedPhonePreview = {
  rawCount: number;
  valid: string[];
  duplicates: string[];
  invalid: string[];
};

export type OperationLogStatus = "pending" | "success" | "error";

export type OperationLogEntry = {
  phone: string;
  wid: string;
  status: OperationLogStatus;
  message: string;
};

export type OperationFailure = {
  phone: string;
  wid: string;
  reason: string;
};

export type OperationDetails = {
  attempted: string[];
  added: string[];
  failed: OperationFailure[];
  log: OperationLogEntry[];
  intervalMs?: number;
};

export type CompletedOperationLogEntry = OperationLogEntry & {
  status: "success" | "error";
};

export type OperationProgressEvent =
  | { type: "processing"; phone: string; message: string }
  | { type: "waiting"; phone: string; delayMs: number }
  | { type: "processed"; entry: CompletedOperationLogEntry; durationMs: number }
  | { type: "complete"; details?: OperationDetails }
  | { type: "error"; error: string };

export type ApiErrorPayload = {
  error: string;
};
