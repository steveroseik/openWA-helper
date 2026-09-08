import { addParticipants, getGroupInfo } from "@/lib/openwa";
import {
  getDefaultPhoneCountry,
  getGroupVerifyDelayMs,
  getMemberAddIntervalMs
} from "@/lib/config";
import { parsePhoneInput, toWid } from "@/lib/phone-parser";
import { MEMBER_BATCH_MAX } from "@/lib/safety";
import { OperationDetails, OperationFailure, OperationLogEntry } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{
    groupId: string;
  }>;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSuccessfulAddResponse(response: unknown) {
  if (response === true) {
    return true;
  }

  if (response && typeof response === "object") {
    const record = response as Record<string, unknown>;
    return record.success === true;
  }

  return false;
}

async function verifyParticipantAdded(sessionId: string, groupId: string, wid: string) {
  const group = await getGroupInfo(sessionId, groupId);
  return group.participants.some((participant) => participant.id === wid);
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { groupId } = await context.params;
    const body = (await request.json()) as {
      sessionId?: string;
      rawInput?: string;
    };

    if (!body.sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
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

    const intervalMs = getMemberAddIntervalMs();
    const verifyDelayMs = getGroupVerifyDelayMs();
    const added: string[] = [];
    const failed: OperationFailure[] = [];
    const log: OperationLogEntry[] = [];

    for (let index = 0; index < preview.valid.length; index += 1) {
      const phone = preview.valid[index];
      const wid = toWid(phone);

      if (index > 0 && intervalMs > 0) {
        await sleep(intervalMs);
      }

      try {
        const response = await addParticipants(body.sessionId, groupId, [wid]);
        if (verifyDelayMs > 0) {
          await sleep(verifyDelayMs);
        }

        const verified = await verifyParticipantAdded(body.sessionId, groupId, wid);
        if (verified || isSuccessfulAddResponse(response)) {
          added.push(phone);
          log.push({
            phone,
            wid,
            status: "success",
            message: verified
              ? "Added successfully and verified in the group."
              : "OpenWA reported success."
          });
        } else {
          const reason = "OpenWA did not confirm this participant in the group after the add attempt.";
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

        try {
          if (verifyDelayMs > 0) {
            await sleep(verifyDelayMs);
          }

          const verified = await verifyParticipantAdded(body.sessionId, groupId, wid);
          if (verified) {
            added.push(phone);
            log.push({
              phone,
              wid,
              status: "success",
              message: "Added successfully and verified after a transient add error."
            });
            continue;
          }
        } catch {
          // Keep the original failure reason if follow-up verification also fails.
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
      details
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to add participants";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
