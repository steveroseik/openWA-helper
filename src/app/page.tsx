"use client";

import { parsePhoneInput } from "@/lib/phone-parser";
import {
  MEMBER_ADD_INTERVAL_MS_DEFAULT,
  MEMBER_ADD_INTERVAL_MS_MIN,
  MEMBER_BATCH_MAX,
  MESSAGE_SEND_INTERVAL_MS_DEFAULT,
  MESSAGE_SEND_INTERVAL_MS_MIN,
  parseIntervalMs
} from "@/lib/safety";
import {
  OpenWAGroup,
  OpenWASession,
  OperationDetails,
  ParsedPhonePreview
} from "@/lib/types";
import { useEffect, useState } from "react";

type ResultState = {
  type: "success" | "error";
  message: string;
  details?: OperationDetails;
};

async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed");
  }

  return payload;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseIntervalSeconds(value: string, fallbackMs: number) {
  const seconds = Number(value);
  return parseIntervalMs(seconds * 1000, fallbackMs);
}

function getCommandHint(docsUrl: string) {
  try {
    const url = new URL(docsUrl);
    const port = url.port || (url.protocol === "https:" ? "443" : "80");
    return `npx @open-wa/wa-automate --port ${port} --api-key "<your-api-key>"`;
  } catch {
    return `npx @open-wa/wa-automate --port 2785 --api-key "<your-api-key>"`;
  }
}

function PreviewSection({ preview }: { preview: ParsedPhonePreview }) {
  return (
    <div className="stack">
      <div className="inline-stats">
        <span>Raw: {preview.rawCount}</span>
        <span>Valid: {preview.valid.length}</span>
        <span>Duplicates: {preview.duplicates.length}</span>
        <span>Invalid: {preview.invalid.length}</span>
      </div>

      <div className="preview-grid">
        <div className="preview-card">
          <h3>Valid</h3>
          <div className="list-scroll">
            {preview.valid.length > 0 ? (
              <ul>
                {preview.valid.map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No valid numbers yet.</p>
            )}
          </div>
        </div>

        <div className="preview-card">
          <h3>Duplicates</h3>
          <div className="list-scroll">
            {preview.duplicates.length > 0 ? (
              <ul>
                {preview.duplicates.map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No duplicates found.</p>
            )}
          </div>
        </div>

        <div className="preview-card">
          <h3>Invalid</h3>
          <div className="list-scroll">
            {preview.invalid.length > 0 ? (
              <ul>
                {preview.invalid.map((value, index) => (
                  <li key={`${value}-${index}`}>{value}</li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No invalid values.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function buildPendingDetails(phones: string[]): OperationDetails {
  return {
    attempted: phones,
    added: [],
    failed: [],
    log: phones.map((phone) => ({
      phone,
      wid: `${phone}@c.us`,
      status: "pending" as const,
      message: "Queued for processing."
    }))
  };
}

function updatePendingEntry(
  details: OperationDetails,
  phone: string,
  status: "pending" | "success" | "error",
  message: string
) {
  return {
    ...details,
    log: details.log.map((entry) =>
      entry.phone === phone
        ? {
            ...entry,
            status,
            message
          }
        : entry
    )
  };
}

function ResultDetails({ details }: { details: OperationDetails }) {
  return (
    <div className="details-stack">
      <div className="inline-stats">
        <span>Attempted: {details.attempted.length}</span>
        <span>Added: {details.added.length}</span>
        <span>Failed: {details.failed.length}</span>
        {typeof details.intervalMs === "number" ? (
          <span>Safety interval: {(details.intervalMs / 1000).toFixed(details.intervalMs % 1000 === 0 ? 0 : 1)}s</span>
        ) : null}
      </div>

      <div className="preview-grid">
        <div className="preview-card">
          <h3>Added</h3>
          <div className="list-scroll">
            {details.added.length > 0 ? (
              <ul>
                {details.added.map((phone) => (
                  <li key={phone}>{phone}</li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No numbers added yet.</p>
            )}
          </div>
        </div>

        <div className="preview-card">
          <h3>Failed</h3>
          <div className="list-scroll">
            {details.failed.length > 0 ? (
              <ul>
                {details.failed.map((entry) => (
                  <li key={entry.wid}>
                    {entry.phone}: {entry.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No failed numbers.</p>
            )}
          </div>
        </div>

        <div className="preview-card">
          <h3>Log</h3>
          <div className="list-scroll">
            {details.log.length > 0 ? (
              <ul className="log-list">
                {details.log.map((entry) => (
                  <li key={`${entry.wid}-${entry.status}`}>
                    <span className={`log-badge log-${entry.status}`}>{entry.status}</span>
                    <span>
                      {entry.phone}: {entry.message}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-text">No log entries yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [sessions, setSessions] = useState<OpenWASession[]>([]);
  const [groups, setGroups] = useState<OpenWAGroup[]>([]);
  const [defaultPhoneCountry, setDefaultPhoneCountry] = useState("EG");
  const [memberAddIntervalMs, setMemberAddIntervalMs] = useState(MEMBER_ADD_INTERVAL_MS_DEFAULT);
  const [messageSendIntervalMs, setMessageSendIntervalMs] = useState(MESSAGE_SEND_INTERVAL_MS_DEFAULT);
  const [openwaDocsUrl, setOpenWADocsUrl] = useState("");
  const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [groupName, setGroupName] = useState("");
  const [createInput, setCreateInput] = useState("");
  const [addInput, setAddInput] = useState("");
  const [messageInput, setMessageInput] = useState("");
  const [messageText, setMessageText] = useState("");
  const [memberIntervalInput, setMemberIntervalInput] = useState("120");
  const [messageIntervalInput, setMessageIntervalInput] = useState("60");
  const [createResult, setCreateResult] = useState<ResultState | null>(null);
  const [addResult, setAddResult] = useState<ResultState | null>(null);
  const [messageResult, setMessageResult] = useState<ResultState | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [submittingMessage, setSubmittingMessage] = useState(false);

  const readySessions = sessions.filter((session) => session.status === "ready");
  const createPreview = parsePhoneInput(createInput, defaultPhoneCountry);
  const addPreview = parsePhoneInput(addInput, defaultPhoneCountry);
  const messagePreview = parsePhoneInput(messageInput, defaultPhoneCountry);

  useEffect(() => {
    void (async () => {
      try {
        setLoadingSessions(true);
        const payload = (await readJson(await fetch("/api/sessions"))) as {
          sessions: OpenWASession[];
          defaultPhoneCountry?: string;
          memberAddIntervalMs?: number;
          messageSendIntervalMs?: number;
          openwaDocsUrl?: string;
          loadError?: string | null;
        };
        setSessions(payload.sessions);
        setDefaultPhoneCountry(payload.defaultPhoneCountry ?? "EG");
        const memberInterval = payload.memberAddIntervalMs ?? MEMBER_ADD_INTERVAL_MS_DEFAULT;
        const messageInterval = payload.messageSendIntervalMs ?? MESSAGE_SEND_INTERVAL_MS_DEFAULT;
        setMemberAddIntervalMs(memberInterval);
        setMessageSendIntervalMs(messageInterval);
        setMemberIntervalInput(String(memberInterval / 1000));
        setMessageIntervalInput(String(messageInterval / 1000));
        setOpenWADocsUrl(payload.openwaDocsUrl ?? "");
        setSessionLoadError(payload.loadError ?? null);

        const firstReady = payload.sessions.find((session) => session.status === "ready");
        if (firstReady) {
          setSelectedSessionId(firstReady.id);
        } else {
          setSelectedSessionId("");
          setGroups([]);
          setSelectedGroupId("");
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to load sessions";
        setCreateResult({ type: "error", message });
      } finally {
        setLoadingSessions(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      void loadGroups(selectedSessionId);
    }
  }, [selectedSessionId]);

  async function refreshSessions() {
    try {
      setLoadingSessions(true);
      const payload = (await readJson(await fetch("/api/sessions"))) as {
        sessions: OpenWASession[];
        defaultPhoneCountry?: string;
        memberAddIntervalMs?: number;
        messageSendIntervalMs?: number;
        openwaDocsUrl?: string;
        loadError?: string | null;
      };
      setSessions(payload.sessions);
      setDefaultPhoneCountry(payload.defaultPhoneCountry ?? "EG");
      const memberInterval = payload.memberAddIntervalMs ?? MEMBER_ADD_INTERVAL_MS_DEFAULT;
      const messageInterval = payload.messageSendIntervalMs ?? MESSAGE_SEND_INTERVAL_MS_DEFAULT;
      setMemberAddIntervalMs(memberInterval);
      setMessageSendIntervalMs(messageInterval);
      setMemberIntervalInput(String(memberInterval / 1000));
      setMessageIntervalInput(String(messageInterval / 1000));
      setOpenWADocsUrl(payload.openwaDocsUrl ?? "");
      setSessionLoadError(payload.loadError ?? null);
      setSelectedSessionId((current) => {
        if (current && payload.sessions.some((session) => session.id === current && session.status === "ready")) {
          return current;
        }

        const firstReady = payload.sessions.find((session) => session.status === "ready");
        return firstReady?.id ?? "";
      });

      if (!payload.sessions.some((session) => session.status === "ready")) {
        setGroups([]);
        setSelectedGroupId("");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load sessions";
      setCreateResult({ type: "error", message });
    } finally {
      setLoadingSessions(false);
    }
  }

  async function loadGroups(sessionId: string) {
    try {
      setLoadingGroups(true);
      const payload = (await readJson(
        await fetch(`/api/groups?sessionId=${encodeURIComponent(sessionId)}`)
      )) as {
        groups: OpenWAGroup[];
      };
      setGroups(payload.groups);
      setSelectedGroupId((current) => {
        if (payload.groups.some((group) => group.id === current)) {
          return current;
        }

        return payload.groups[0]?.id ?? "";
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load groups";
      setAddResult({ type: "error", message });
      setGroups([]);
      setSelectedGroupId("");
    } finally {
      setLoadingGroups(false);
    }
  }

  async function handleCreateGroup() {
    try {
      setSubmittingCreate(true);
      const activeIntervalMs = parseIntervalSeconds(
        memberIntervalInput,
        memberAddIntervalMs
      );
      setCreateResult({
        type: "success",
        message: `Creating group and processing ${createPreview.valid.length} numbers...`,
        details: buildPendingDetails(createPreview.valid)
      });

      const payload = await readJson(
        await fetch("/api/groups", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            sessionId: selectedSessionId,
            name: groupName,
            rawInput: createInput,
            intervalMs: activeIntervalMs
          })
        })
      );

      setCreateResult({
        type: "success",
        message: `Group created. Added ${payload.details.added.length}, failed ${payload.details.failed.length}.`,
        details: payload.details as OperationDetails
      });
      setCreateInput("");
      setGroupName("");
      await loadGroups(selectedSessionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to create group";
      setCreateResult({ type: "error", message });
    } finally {
      setSubmittingCreate(false);
    }
  }

  async function handleAddParticipants() {
    try {
      setSubmittingAdd(true);
      const activeIntervalMs = parseIntervalSeconds(
        memberIntervalInput,
        memberAddIntervalMs
      );
      let currentDetails: OperationDetails = {
        ...buildPendingDetails(addPreview.valid),
        intervalMs: activeIntervalMs
      };
      setAddResult({
        type: "success",
        message: `Adding 0/${addPreview.valid.length} numbers...`,
        details: currentDetails
      });

      const added: string[] = [];
      const failed: OperationDetails["failed"] = [];
      let completed = 0;

      for (let index = 0; index < addPreview.valid.length; index += 1) {
        const phone = addPreview.valid[index];
        currentDetails = updatePendingEntry(currentDetails, phone, "pending", "Sending to OpenWA...");
        setAddResult({
          type: "success",
          message: `Adding ${completed}/${addPreview.valid.length} numbers...`,
          details: currentDetails
        });

        try {
          const payload = (await readJson(
            await fetch(`/api/groups/${encodeURIComponent(selectedGroupId)}/participants`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                sessionId: selectedSessionId,
                rawInput: phone
              })
            })
          )) as {
            details: OperationDetails;
          };

          const entry = payload.details.log[0];
          if (payload.details.added.length > 0) {
            added.push(phone);
          }
          if (payload.details.failed.length > 0) {
            failed.push(...payload.details.failed);
          }
          currentDetails = {
            attempted: addPreview.valid,
            added: [...added],
            failed: [...failed],
            log: currentDetails.log.map((logEntry) =>
              logEntry.phone === phone && entry
                ? {
                    ...logEntry,
                    status: entry.status,
                    message: entry.message
                  }
                : logEntry
            ),
            intervalMs: activeIntervalMs
          };
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Failed to add participant";
          failed.push({
            phone,
            wid: `${phone}@c.us`,
            reason
          });
          currentDetails = {
            attempted: addPreview.valid,
            added: [...added],
            failed: [...failed],
            log: currentDetails.log.map((logEntry) =>
              logEntry.phone === phone
                ? {
                    ...logEntry,
                    status: "error",
                    message: reason
                  }
                : logEntry
            ),
            intervalMs: activeIntervalMs
          };
        }

        completed += 1;
        setAddResult({
          type: failed.length > 0 ? "error" : "success",
          message: `Processed ${completed}/${addPreview.valid.length}. Added ${added.length}, failed ${failed.length}.`,
          details: currentDetails
        });

        if (index < addPreview.valid.length - 1) {
          await sleep(activeIntervalMs);
        }
      }

      setAddResult({
        type: failed.length > 0 ? "error" : "success",
        message: `Participants processed. Added ${added.length}, failed ${failed.length}.`,
        details: currentDetails
      });
      setAddInput("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to add participants";
      setAddResult({ type: "error", message });
    } finally {
      setSubmittingAdd(false);
    }
  }

  async function handleBatchMessageSend() {
    try {
      setSubmittingMessage(true);
      const activeIntervalMs = parseIntervalSeconds(
        messageIntervalInput,
        messageSendIntervalMs
      );
      let currentDetails: OperationDetails = {
        ...buildPendingDetails(messagePreview.valid),
        intervalMs: activeIntervalMs
      };
      setMessageResult({
        type: "success",
        message: `Sending 0/${messagePreview.valid.length} messages...`,
        details: currentDetails
      });

      const sent: string[] = [];
      const failed: OperationDetails["failed"] = [];
      let completed = 0;

      for (let index = 0; index < messagePreview.valid.length; index += 1) {
        const phone = messagePreview.valid[index];
        currentDetails = updatePendingEntry(currentDetails, phone, "pending", "Sending message...");
        setMessageResult({
          type: "success",
          message: `Sending ${completed}/${messagePreview.valid.length} messages...`,
          details: currentDetails
        });

        try {
          const payload = (await readJson(
            await fetch("/api/messages", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                sessionId: selectedSessionId,
                rawInput: phone,
                text: messageText
              })
            })
          )) as {
            details: OperationDetails;
          };

          const entry = payload.details.log[0];
          if (payload.details.added.length > 0) {
            sent.push(phone);
          }
          if (payload.details.failed.length > 0) {
            failed.push(...payload.details.failed);
          }
          currentDetails = {
            attempted: messagePreview.valid,
            added: [...sent],
            failed: [...failed],
            log: currentDetails.log.map((logEntry) =>
              logEntry.phone === phone && entry
                ? {
                    ...logEntry,
                    status: entry.status,
                    message: entry.message
                  }
                : logEntry
            ),
            intervalMs: activeIntervalMs
          };
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Failed to send message";
          failed.push({
            phone,
            wid: `${phone}@c.us`,
            reason
          });
          currentDetails = {
            attempted: messagePreview.valid,
            added: [...sent],
            failed: [...failed],
            log: currentDetails.log.map((logEntry) =>
              logEntry.phone === phone
                ? {
                    ...logEntry,
                    status: "error",
                    message: reason
                  }
                : logEntry
            ),
            intervalMs: activeIntervalMs
          };
        }

        completed += 1;
        setMessageResult({
          type: failed.length > 0 ? "error" : "success",
          message: `Processed ${completed}/${messagePreview.valid.length}. Sent ${sent.length}, failed ${failed.length}.`,
          details: currentDetails
        });

        if (index < messagePreview.valid.length - 1) {
          await sleep(activeIntervalMs);
        }
      }

      setMessageResult({
        type: failed.length > 0 ? "error" : "success",
        message: `Batch finished. Sent ${sent.length}, failed ${failed.length}.`,
        details: currentDetails
      });
      setMessageInput("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to send batch messages";
      setMessageResult({ type: "error", message });
    } finally {
      setSubmittingMessage(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="hero">
        <h1>OpenWA Group Manager</h1>
        <p>
          Minimal personal MVP. Pick one ready session, clean pasted numbers, create a group, or
          add another batch to an existing one.
        </p>
        <div className="status-bar">
          <span className="pill">Sessions: {sessions.length}</span>
          <span className="pill">Ready: {readySessions.length}</span>
          <span className="pill">Default country: {defaultPhoneCountry}</span>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void refreshSessions()}
            disabled={loadingSessions}
          >
            {loadingSessions ? "Refreshing..." : "Refresh sessions"}
          </button>
        </div>
        <p className="helper-text">
          No interval guarantees that WhatsApp will not restrict an account. Only contact people
          who explicitly opted in, stop immediately after any warning, and do not use this tool
          while an account restriction is active.
        </p>
      </section>

      <section className="panel">
        <h2>Session Access</h2>
        <p>
          This app uses sessions that exist in your OpenWA runtime. If you do not have one yet,
          start OpenWA, finish the QR or link-code login there, then refresh this page.
        </p>

        <div className="stack">
          {sessionLoadError ? (
            <div className="result result-error">
              OpenWA is not reachable from this app right now. {sessionLoadError}
            </div>
          ) : null}

          {!sessionLoadError && readySessions.length === 0 ? (
            <div className="result">
              No ready session is available yet. Authenticate one in OpenWA first, then refresh
              sessions here.
            </div>
          ) : null}

          <div className="actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => void refreshSessions()}
              disabled={loadingSessions}
            >
              {loadingSessions ? "Refreshing..." : "Refresh sessions"}
            </button>
            {openwaDocsUrl ? (
              <a className="button" href={openwaDocsUrl} target="_blank" rel="noreferrer">
                Open OpenWA docs
              </a>
            ) : null}
          </div>

          {(sessionLoadError || readySessions.length === 0) && openwaDocsUrl ? (
            <div className="helper-block">
              <p className="helper-text">
                If OpenWA is stopped, launch it first. After it starts, use its login flow to
                create or reconnect the WhatsApp session.
              </p>
              <code className="command-hint">{getCommandHint(openwaDocsUrl)}</code>
            </div>
          ) : null}
        </div>
      </section>

      <div className="grid">
        <section className="panel">
          <h2>Create Group</h2>
          <p>Load ready sessions, paste messy numbers, preview them, then create one group.</p>

          <div className="stack">
            <div className="field">
              <label htmlFor="session-create">Ready session</label>
              <select
                id="session-create"
                className="select"
                value={selectedSessionId}
                onChange={(event) => {
                  setSelectedSessionId(event.target.value);
                  setGroups([]);
                  setSelectedGroupId("");
                  setAddResult(null);
                }}
                disabled={loadingSessions || readySessions.length === 0}
              >
                <option value="">
                  {loadingSessions ? "Loading sessions..." : "Select a ready session"}
                </option>
                {readySessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name} ({session.status})
                  </option>
                ))}
              </select>
              {readySessions.length === 0 && !loadingSessions ? (
                <p className="helper-text">No ready session found in OpenWA.</p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="group-name">Group name</label>
              <input
                id="group-name"
                className="input"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Parents July Batch"
              />
            </div>

            <div className="field">
              <label htmlFor="create-input">Phone numbers</label>
              <textarea
                id="create-input"
                className="textarea"
                value={createInput}
                onChange={(event) => setCreateInput(event.target.value)}
                placeholder="+20 100 123 4567, 0100 999 2222, Ahmed: +966551234567"
              />
            </div>

            <div className="field">
              <label htmlFor="create-member-interval">Delay between member additions (seconds)</label>
              <input
                id="create-member-interval"
                className="input"
                type="number"
                min={0}
                step={10}
                value={memberIntervalInput}
                onChange={(event) => setMemberIntervalInput(event.target.value)}
              />
              <p className="helper-text">
                Recommended default: 120s. Warning below {MEMBER_ADD_INTERVAL_MS_MIN / 1000}s.
                Limited to {MEMBER_BATCH_MAX} expected members per action.
              </p>
            </div>

            <PreviewSection preview={createPreview} />

            <div className="actions">
              <button
                className="button"
                onClick={() => void handleCreateGroup()}
                disabled={
                  submittingCreate ||
                  !selectedSessionId ||
                  !groupName.trim() ||
                  createPreview.valid.length === 0 ||
                  createPreview.valid.length > MEMBER_BATCH_MAX
                }
              >
                {submittingCreate ? "Creating..." : "Create group"}
              </button>
              <button
                className="button button-secondary"
                onClick={() => {
                  setGroupName("");
                  setCreateInput("");
                  setCreateResult(null);
                }}
              >
                Reset
              </button>
            </div>

            {createResult ? (
              <div
                className={`result ${
                  createResult.type === "success" ? "result-success" : "result-error"
                }`}
              >
                <p className="result-message">{createResult.message}</p>
                {createResult.details ? <ResultDetails details={createResult.details} /> : null}
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <h2>Add Members</h2>
          <p>Choose an existing group for the selected session and send another cleaned batch.</p>

          <div className="stack">
            <div className="field">
              <label htmlFor="group-select">Existing group</label>
              <select
                id="group-select"
                className="select"
                value={selectedGroupId}
                onChange={(event) => setSelectedGroupId(event.target.value)}
                disabled={!selectedSessionId || loadingGroups || groups.length === 0}
              >
                <option value="">
                  {loadingGroups ? "Loading groups..." : "Select an existing group"}
                </option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                    {typeof group.participantCount === "number"
                      ? ` (${group.participantCount})`
                      : ""}
                  </option>
                ))}
              </select>
              {loadingGroups ? (
                <p className="helper-text">Loading groups. This should fail fast if OpenWA stalls.</p>
              ) : null}
              {!loadingGroups && selectedSessionId && groups.length === 0 ? (
                <p className="helper-text">No groups loaded for this session, or OpenWA timed out while listing them.</p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="add-input">More phone numbers</label>
              <textarea
                id="add-input"
                className="textarea"
                value={addInput}
                onChange={(event) => setAddInput(event.target.value)}
                placeholder="Paste another batch here"
              />
            </div>

            <div className="field">
              <label htmlFor="add-member-interval">Delay between member additions (seconds)</label>
              <input
                id="add-member-interval"
                className="input"
                type="number"
                min={0}
                step={10}
                value={memberIntervalInput}
                onChange={(event) => setMemberIntervalInput(event.target.value)}
              />
              <p className="helper-text">
                Recommended default: 120s. Warning below {MEMBER_ADD_INTERVAL_MS_MIN / 1000}s.
                Limited to {MEMBER_BATCH_MAX} expected members per action.
              </p>
            </div>

            <PreviewSection preview={addPreview} />

            <div className="actions">
              <button
                className="button"
                onClick={() => void handleAddParticipants()}
                disabled={
                  submittingAdd ||
                  !selectedSessionId ||
                  !selectedGroupId ||
                  addPreview.valid.length === 0 ||
                  addPreview.valid.length > MEMBER_BATCH_MAX
                }
              >
                {submittingAdd ? "Adding..." : "Add members"}
              </button>
              <button
                className="button button-secondary"
                onClick={() => {
                  setAddInput("");
                  setAddResult(null);
                }}
              >
                Reset
              </button>
            </div>

            {addResult ? (
              <div
                className={`result ${
                  addResult.type === "success" ? "result-success" : "result-error"
                }`}
              >
                <p className="result-message">{addResult.message}</p>
                {addResult.details ? <ResultDetails details={addResult.details} /> : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <section className="panel panel-wide">
        <h2>Batch Message</h2>
        <p>Send the same text message to a cleaned list of numbers with a safety interval.</p>

        <div className="stack">
          <div className="field">
            <label htmlFor="message-input">Phone numbers</label>
            <textarea
              id="message-input"
              className="textarea"
              value={messageInput}
              onChange={(event) => setMessageInput(event.target.value)}
              placeholder="Paste the recipient list here"
            />
          </div>

          <div className="field">
            <label htmlFor="message-text">Message text</label>
            <textarea
              id="message-text"
              className="textarea textarea-compact"
              value={messageText}
              onChange={(event) => setMessageText(event.target.value)}
              placeholder="Write the message to send to every valid number"
            />
          </div>

          <div className="field">
            <label htmlFor="message-interval">Delay between messages (seconds)</label>
            <input
              id="message-interval"
              className="input"
              type="number"
              min={0}
              step={5}
              value={messageIntervalInput}
              onChange={(event) => setMessageIntervalInput(event.target.value)}
            />
            <p className="helper-text">
              Recommended default: 60s. Warning below {MESSAGE_SEND_INTERVAL_MS_MIN / 1000}s. Only
              message opted-in recipients. Repeated identical messages can still trigger a
              restriction.
            </p>
          </div>

          <PreviewSection preview={messagePreview} />

          <div className="actions">
            <button
              className="button"
              onClick={() => void handleBatchMessageSend()}
              disabled={
                submittingMessage ||
                !selectedSessionId ||
                !messageText.trim() ||
                messagePreview.valid.length === 0
              }
            >
              {submittingMessage ? "Sending..." : "Send batch message"}
            </button>
            <button
              className="button button-secondary"
              onClick={() => {
                setMessageInput("");
                setMessageText("");
                setMessageIntervalInput(String(messageSendIntervalMs / 1000));
                setMessageResult(null);
              }}
            >
              Reset
            </button>
          </div>

          {messageResult ? (
            <div
              className={`result ${
                messageResult.type === "success" ? "result-success" : "result-error"
              }`}
            >
              <p className="result-message">{messageResult.message}</p>
              {messageResult.details ? <ResultDetails details={messageResult.details} /> : null}
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
