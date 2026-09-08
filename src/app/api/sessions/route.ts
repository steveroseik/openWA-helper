import {
  getDefaultPhoneCountry,
  getMemberAddIntervalMs,
  getMessageSendIntervalMs
} from "@/lib/config";
import { getOpenWADocsUrl, listSessions } from "@/lib/openwa";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const sessions = await listSessions();
    return NextResponse.json({
      sessions,
      defaultPhoneCountry: getDefaultPhoneCountry(),
      memberAddIntervalMs: getMemberAddIntervalMs(),
      messageSendIntervalMs: getMessageSendIntervalMs(),
      openwaDocsUrl: getOpenWADocsUrl(),
      loadError: null
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load sessions";
    return NextResponse.json({
      sessions: [],
      defaultPhoneCountry: getDefaultPhoneCountry(),
      memberAddIntervalMs: getMemberAddIntervalMs(),
      messageSendIntervalMs: getMessageSendIntervalMs(),
      openwaDocsUrl: getOpenWADocsUrl(),
      loadError: message
    });
  }
}
