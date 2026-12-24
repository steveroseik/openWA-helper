import { getDefaultPhoneCountry, getMemberAddIntervalMs } from "@/lib/config";
import { addParticipants, createGroup, listGroups } from "@/lib/openwa";
import { parsePhoneInput, toWid } from "@/lib/phone-parser";
import { parseIntervalMs } from "@/lib/safety";
import {
  CompletedOperationLogEntry,
  OperationDetails,
  OperationFailure,
  OperationProgressEvent,
  ParsedPhonePreview
} from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pushCreateResult(
  phone: string,
  response: unknown,
  added: string[],
  failed: OperationFailure[],
  log: CompletedOperationLogEntry[]
) {
  const responseRecord =
    response && typeof response === "object" ? (response as Record<string, unknown>) : {};
  const participantEntries = Array.isArray(responseRecord.participants)
    ? responseRecord.participants
    : [];
  const wid = toWid(phone);
  const rawEntry = participantEntries[0];
  const participantRecord =
    rawEntry && typeof rawEntry === "object" ? (rawEntry as Record<string, unknown>) : {};
  const participantStatus = participantRecord[wid];
  const statusRecord =
    participantStatus && typeof participantStatus === "object"
      ? (participantStatus as Record<string, unknown>)
      : {};
  const code = typeof statusRecord.code === "number" ? statusRecord.code : null;

  if (code === 200) {
    added.push(phone);
    log.push({
      phone,
      wid,
      status: "success",
      message: "Added successfully during group creation."
    });
    return;
  }

  let reason = "OpenWA did not confirm this participant.";
  if (code === 403) {
    reason = "Blocked by the contact's group privacy settings.";
  } else if (code === 400) {
    reason = "OpenWA reported this contact as invalid or unavailable.";
  }

  failed.push({
    phone,
    wid,
    reason
  });
  log.push({
    phone,
    wid,
    status: "error",
    message: reason
  });
}

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  try {
    const groups = await listGroups(sessionId);
    return NextResponse.json({ groups });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load groups";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function createGroupBatch(
  sessionId: string,
  name: string,
  preview: ParsedPhonePreview,
  intervalMs: number,
  report?: (event: OperationProgressEvent) => void
) {
  const [firstPhone, ...remainingPhones] = preview.valid;
  report?.({ type: "processing", phone: firstPhone, message: "Creating group with the first member..." });
  const createStartedAt = Date.now();
  const createResponse = await createGroup(sessionId, name, [toWid(firstPhone)]);
  const responseRecord =
    createResponse && typeof createResponse === "object"
      ? (createResponse as Record<string, unknown>)
      : {};
  const groupId = typeof responseRecord.gid === "string" ? responseRecord.gid : "";

  if (!groupId) {
    throw new Error("OpenWA did not return a group id after group creation.");
  }

  const added: string[] = [];
  const failed: OperationFailure[] = [];
  const log: CompletedOperationLogEntry[] = [];

  pushCreateResult(firstPhone, createResponse, added, failed, log);
  report?.({ type: "processed", entry: log[0], durationMs: Date.now() - createStartedAt });

  for (const phone of remainingPhones) {
    const wid = toWid(phone);

    if (intervalMs > 0) {
      report?.({ type: "waiting", phone, delayMs: intervalMs });
      await sleep(intervalMs);
    }

    report?.({ type: "processing", phone, message: "Adding member to the new group..." });
    const startedAt = Date.now();
    try {
      const addResponse = await addParticipants(sessionId, groupId, [wid]);
      if (addResponse === true) {
        added.push(phone);
        log.push({ phone, wid, status: "success", message: "Added successfully." });
      } else {
        const reason = "OpenWA returned an unsuccessful result for this participant.";
        failed.push({ phone, wid, reason });
        log.push({ phone, wid, status: "error", message: reason });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Failed to add participant.";
      failed.push({ phone, wid, reason });
      log.push({ phone, wid, status: "error", message: reason });
    }
    report?.({ type: "processed", entry: log[log.length - 1], durationMs: Date.now() - startedAt });
  }

  const details: OperationDetails = { attempted: preview.valid, added, failed, log, intervalMs };
  return { preview, details, response: { createResponse } };
}

function streamGroupCreation(sessionId: string, name: string, preview: ParsedPhonePreview, intervalMs: number) {
  const encoder = new TextEncoder();
  let cancelled = false;
  let heartbeat: ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function report(event: OperationProgressEvent) {
        if (!cancelled) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      }

      // Keep the connection active during long configured intervals.
      heartbeat = setInterval(() => {
        if (!cancelled) controller.enqueue(encoder.encode("\n"));
      }, 15000);
      try {
        const result = await createGroupBatch(sessionId, name, preview, intervalMs, report);
        report({ type: "complete", details: result.details });
      } catch (error) {
        report({ type: "error", error: error instanceof Error ? error.message : "Failed to create group" });
      } finally {
        clearInterval(heartbeat);
        if (!cancelled) controller.close();
      }
    },
    cancel() {
      cancelled = true;
      clearInterval(heartbeat);
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    }
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      name?: string;
      rawInput?: string;
      intervalMs?: number;
    };

    if (!body.sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Group name is required" }, { status: 400 });
    }

    const preview = parsePhoneInput(body.rawInput ?? "", getDefaultPhoneCountry());
    if (preview.valid.length === 0) {
      return NextResponse.json({ error: "No valid numbers found" }, { status: 400 });
    }

    const intervalMs = parseIntervalMs(body.intervalMs, getMemberAddIntervalMs());
    const name = body.name.trim();
    if (request.headers.get("accept")?.includes("application/x-ndjson")) {
      return streamGroupCreation(body.sessionId, name, preview, intervalMs);
    }

    return NextResponse.json(await createGroupBatch(body.sessionId, name, preview, intervalMs));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create group";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
