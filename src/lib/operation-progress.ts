import { toWid } from "@/lib/phone-parser";
import { OperationDetails, OperationProgressEvent } from "@/lib/types";

export type OperationProgress = {
  phase: "processing" | "waiting" | "between" | "complete" | "interrupted";
  startedAt: number;
  phaseStartedAt: number;
  finishedAt?: number;
  phone?: string;
  waitUntil?: number;
  requestDurationMs: number;
};

export type OperationResult = {
  type: "success" | "error";
  message: string;
  details: OperationDetails;
  progress: OperationProgress;
};

export function createOperationReporter(
  phones: string[],
  intervalMs: number,
  initialMessage: string,
  completionMessage: string,
  successLabel: string,
  publish: (result: OperationResult) => void
) {
  const startedAt = Date.now();
  let details: OperationDetails = {
    attempted: phones,
    added: [],
    failed: [],
    intervalMs,
    log: phones.map((phone) => ({
      phone,
      wid: toWid(phone),
      status: "pending",
      message: "Queued for processing."
    }))
  };
  let progress: OperationProgress = {
    phase: "processing",
    startedAt,
    phaseStartedAt: startedAt,
    phone: phones[0],
    requestDurationMs: 0
  };
  publish({ type: "success", message: initialMessage, details, progress });

  return (event: OperationProgressEvent) => {
    const now = Date.now();
    let message: string;
    let type: OperationResult["type"] = details.failed.length ? "error" : "success";

    switch (event.type) {
      case "processing":
      case "waiting": {
        const waiting = event.type === "waiting";
        message = waiting ? "Waiting before the next number..." : event.message;
        progress = {
          ...progress,
          phase: waiting ? "waiting" : "processing",
          phaseStartedAt: now,
          phone: event.phone,
          waitUntil: waiting ? now + event.delayMs : undefined
        };
        details = {
          ...details,
          log: details.log.map((entry) =>
            entry.phone === event.phone ? { ...entry, message } : entry
          )
        };
        break;
      }
      case "processed": {
        const { entry, durationMs } = event;
        details = {
          ...details,
          added: entry.status === "success" ? [...details.added, entry.phone] : details.added,
          failed: entry.status === "error"
            ? [...details.failed, { phone: entry.phone, wid: entry.wid, reason: entry.message }]
            : details.failed,
          log: details.log.map((previous) => previous.phone === entry.phone ? entry : previous)
        };
        progress = {
          ...progress,
          phase: "between",
          phaseStartedAt: now,
          phone: undefined,
          waitUntil: undefined,
          requestDurationMs: progress.requestDurationMs + durationMs
        };
        message = `${successLabel} ${details.added.length}, failed ${details.failed.length}.`;
        type = details.failed.length ? "error" : "success";
        break;
      }
      case "complete":
        details = event.details ?? details;
        progress = { ...progress, phase: "complete", finishedAt: now, phone: undefined, waitUntil: undefined };
        message = `${completionMessage} ${successLabel} ${details.added.length}, failed ${details.failed.length}.`;
        type = details.failed.length ? "error" : "success";
        break;
      case "error":
        progress = { ...progress, phase: "interrupted", finishedAt: now, waitUntil: undefined };
        message = `Operation interrupted. ${event.error}`;
        type = "error";
        break;
    }

    publish({ type, message, details, progress });
  };
}

export function formatDuration(ms: number, roundUp = true) {
  const seconds = Math.max(0, ms) / 1000;
  const totalSeconds = roundUp ? Math.ceil(seconds) : Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  const parts: string[] = [];
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (remainingSeconds || !parts.length) parts.push(`${remainingSeconds}s`);
  return parts.join(" ");
}

export function estimateRemaining(details: OperationDetails, progress: OperationProgress, now: number) {
  if (progress.finishedAt !== undefined) return null;

  const completed = details.added.length + details.failed.length;
  const remaining = details.attempted.length - completed;
  const intervalMs = details.intervalMs ?? 0;
  const currentWaitMs = Math.max(0, (progress.waitUntil ?? now) - now);
  const futureWaits = progress.phase === "between" ? remaining : Math.max(0, remaining - 1);
  const waitingMs = currentWaitMs + futureWaits * intervalMs;

  if (!completed) {
    return waitingMs > 0 ? `At least ${formatDuration(waitingMs)}` : "Estimating...";
  }

  const averageMs = progress.requestDurationMs / completed;
  const currentElapsed = progress.phase === "processing" ? Math.max(0, now - progress.phaseStartedAt) : 0;
  const requestMs = remaining * averageMs - Math.min(currentElapsed, averageMs);
  const estimateMs = waitingMs + requestMs;

  return estimateMs > 0 ? `About ${formatDuration(estimateMs)}` : "Estimating...";
}

export async function readOperationStream(
  response: Response,
  report: (event: OperationProgressEvent) => void
) {
  if (!response.body) throw new Error("OpenWA progress stream is unavailable.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let complete = false;

  function consume(line: string) {
    if (!line.trim()) return;
    const event = JSON.parse(line) as OperationProgressEvent;
    if (event.type === "error") throw new Error(event.error);
    if (event.type === "complete") complete = true;
    report(event);
  }

  try {
    while (!complete) {
      const { done, value } = await reader.read();
      if (done) {
        consume(buffer + decoder.decode());
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) consume(line);
    }

    if (!complete) throw new Error("The progress connection ended before completion was confirmed.");
  } finally {
    reader.releaseLock();
  }
}
