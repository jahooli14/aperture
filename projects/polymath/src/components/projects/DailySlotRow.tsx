/**
 * "Twenty minutes a day" on a project page (api/_lib/daily-slot.ts): one
 * push before work, already carrying where to start, so the twenty
 * minutes begins without deciding anything. Off until they turn it on.
 */

import { useState } from "react";
import { api } from "../../lib/apiClient";
import { ensurePushSubscription, isPushSupported } from "../../lib/push";
import { useProjectStore } from "../../stores/useProjectStore";
import type { Project } from "../../types";

type Days = "weekdays" | "daily";
interface Slot {
  enabled: boolean;
  hour: number;
  minute: number;
  timezone: string;
  days: Days;
  last_sent_date?: string;
}

function readSlot(project: Project): Slot | null {
  const raw = (project.metadata as { daily_slot?: Slot } | null | undefined)
    ?.daily_slot;
  return raw && typeof raw.hour === "number" && typeof raw.minute === "number"
    ? raw
    : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

function applyLocally(projectId: string, slot: Slot) {
  const swap = (list: Project[]) =>
    list.map((p) =>
      p.id === projectId
        ? { ...p, metadata: { ...(p.metadata ?? {}), daily_slot: slot } }
        : p,
    );
  const s = useProjectStore.getState();
  useProjectStore.setState({
    allProjects: swap(s.allProjects),
    projects: swap(s.projects),
  });
}

const selectStyle = {
  background: "var(--raised-2, var(--raised))",
  color: "var(--brand-text-primary)",
  border: "1.5px solid var(--edge-bold, var(--edge))",
};

export function DailySlotRow({ project }: { project: Project }) {
  const saved = readSlot(project);
  const [slot, setSlot] = useState<Slot>(
    saved ?? {
      enabled: false,
      hour: 7,
      minute: 0,
      days: "weekdays",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isPushSupported() && !saved?.enabled) return null;

  const save = async (next: Slot) => {
    const before = slot;
    setSlot(next);
    setBusy(true);
    setError(null);
    try {
      if (next.enabled && !before.enabled) await ensurePushSubscription();
      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const res = (await api.post("push?resource=slot", {
        project_id: project.id,
        ...next,
        timezone,
      })) as { daily_slot?: Slot };
      const stored = res?.daily_slot ?? { ...next, timezone };
      setSlot(stored);
      applyLocally(project.id, stored);
    } catch (e) {
      setSlot(before);
      setError(
        e instanceof Error && /permission|denied/i.test(e.message)
          ? "Notifications are off for this app. Turn them on in your phone settings."
          : "Couldn't save that. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-card-subtle">
      <div className="flex items-center justify-between px-4 py-3.5 gap-3">
        <div>
          <p
            className="text-[15px]"
            style={{ color: "var(--brand-text-secondary)" }}
          >
            Twenty minutes a day
          </p>
          <p
            className="text-[13px]"
            style={{ color: "var(--brand-text-muted)" }}
          >
            {slot.enabled
              ? `On your phone by ${pad(slot.hour)}:${pad(slot.minute)}${slot.days === "weekdays" ? " on weekdays" : ""}, with where to start.`
              : "A push before work with where to start, so there’s nothing to decide."}
          </p>
        </div>
        <button
          onClick={() => {
            void save({ ...slot, enabled: !slot.enabled });
          }}
          disabled={busy}
          aria-label={
            slot.enabled
              ? "Turn off twenty minutes a day"
              : "Turn on twenty minutes a day"
          }
          className="switch"
          data-on={slot.enabled}
          role="switch"
          aria-checked={slot.enabled}
        >
          <span />
        </button>
      </div>
      {slot.enabled && (
        <div className="px-4 pb-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <select
              value={slot.hour}
              disabled={busy}
              onChange={(e) => {
                void save({ ...slot, hour: Number(e.target.value) });
              }}
              aria-label="Hour"
              className="min-h-[44px] rounded-xl px-3 text-[14px] font-medium outline-none"
              style={selectStyle}
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>
                  {pad(i)}
                </option>
              ))}
            </select>
            <span style={{ color: "var(--brand-text-muted)" }}>:</span>
            <select
              value={slot.minute}
              disabled={busy}
              onChange={(e) => {
                void save({ ...slot, minute: Number(e.target.value) });
              }}
              aria-label="Minute"
              className="min-h-[44px] rounded-xl px-3 text-[14px] font-medium outline-none"
              style={selectStyle}
            >
              {[0, 15, 30, 45].map((m) => (
                <option key={m} value={m}>
                  {pad(m)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            {(["weekdays", "daily"] as const).map((d) => (
              <button
                key={d}
                onClick={() => {
                  if (slot.days !== d) void save({ ...slot, days: d });
                }}
                disabled={busy}
                className="quiet-pill min-h-[44px]"
                data-on={slot.days === d}
              >
                {d === "weekdays" ? "Weekdays" : "Every day"}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && (
        <div className="px-4 pb-3.5">
          <p
            className="text-[13px]"
            style={{ color: "rgb(var(--color-error-rgb))" }}
          >
            {error}
          </p>
        </div>
      )}
    </div>
  );
}
