import { getDefaultPhoneCountry } from "@/lib/config";
import { sendTextMessage } from "@/lib/openwa";
import { parsePhoneInput, toWid } from "@/lib/phone-parser";
import { OperationDetails, OperationFailure, OperationLogEntry } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      rawInput?: string;
      text?: string;
    };

    if (!body.sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }

    if (!body.text?.trim()) {
      return NextResponse.json({ error: "Message text is required" }, { status: 400 });
    }

    const preview = parsePhoneInput(body.rawInput ?? "", getDefaultPhoneCountry());
    if (preview.valid.length === 0) {
      return NextResponse.json({ error: "No valid numbers found" }, { status: 400 });
    }

    const phone = preview.valid[0];
    const wid = toWid(phone);

    try {
      await sendTextMessage(body.sessionId, wid, body.text.trim());

      const details: OperationDetails = {
        attempted: [phone],
        added: [phone],
        failed: [],
        log: [
          {
            phone,
            wid,
            status: "success",
            message: "Message sent successfully."
          }
        ]
      };

      return NextResponse.json({
        preview,
        details
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Failed to send message.";
      const failed: OperationFailure[] = [
        {
          phone,
          wid,
          reason
        }
      ];
      const log: OperationLogEntry[] = [
        {
          phone,
          wid,
          status: "error",
          message: reason
        }
      ];

      return NextResponse.json({
        preview,
        details: {
          attempted: [phone],
          added: [],
          failed,
          log
        }
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to send message";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
