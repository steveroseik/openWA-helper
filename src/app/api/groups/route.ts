import { getDefaultPhoneCountry, getMemberAddIntervalMs } from "@/lib/config";
import { addParticipants, createGroup, listGroups } from "@/lib/openwa";
import { parsePhoneInput, toWid } from "@/lib/phone-parser";
import { MEMBER_BATCH_MAX, parseIntervalMs } from "@/lib/safety";
import { OperationDetails, OperationFailure, OperationLogEntry } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pushCreateResult(
  phone: string,
  response: unknown,
  added: string[],
  failed: OperationFailure[],
  log: OperationLogEntry[]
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

    if (preview.valid.length > MEMBER_BATCH_MAX) {
      return NextResponse.json(
        { error: `For account safety, group actions are limited to ${MEMBER_BATCH_MAX} numbers at a time.` },
        { status: 400 }
      );
    }

    const intervalMs = parseIntervalMs(
      body.intervalMs,
      getMemberAddIntervalMs()
    );
    const [firstPhone, ...remainingPhones] = preview.valid;
    const createResponse = await createGroup(
      body.sessionId,
      body.name.trim(),
      [toWid(firstPhone)]
    );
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
    const log: OperationLogEntry[] = [];

    pushCreateResult(firstPhone, createResponse, added, failed, log);

    for (let index = 0; index < remainingPhones.length; index += 1) {
      const phone = remainingPhones[index];
      const wid = toWid(phone);

      if (intervalMs > 0) {
        await sleep(intervalMs);
      }

      try {
        const addResponse = await addParticipants(body.sessionId, groupId, [wid]);
        if (addResponse === true) {
          added.push(phone);
          log.push({
            phone,
            wid,
            status: "success",
            message: "Added successfully after safety wait."
          });
        } else {
          const reason = "OpenWA returned an unsuccessful result for this participant.";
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
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Failed to add participant.";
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
    }

    const details: OperationDetails = {
      attempted: preview.valid,
      added,
      failed,
      log,
      intervalMs
    };

    return NextResponse.json({
      preview,
      details,
      response: {
        createResponse
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create group";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
