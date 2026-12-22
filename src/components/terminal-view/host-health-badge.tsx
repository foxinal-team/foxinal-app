import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconActivity,
  IconClock,
  IconCpu,
  IconDatabase,
  IconRefresh,
  IconServer,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  detectCloudBadgeFromHint,
  detectOsBadgeFromLabel,
} from "@/inventory/badges";
import type { HostItem } from "@/inventory/types";
import {
  calcUsagePercent,
  disconnectHostHealth,
  fetchHostHealthSnapshot,
  fetchLocalHealthSnapshot,
  formatHealthBytes,
  formatUptimeShort,
  severityForLoad,
  severityForPercent,
  type HealthSeverity,
  type HostHealthSnapshot,
} from "@/lib/health";
import { cn } from "@/lib/utils";

const HEALTH_POLL_MS = 20_000;

function severityTextClass(severity: HealthSeverity): string {
  if (severity === "critical") return "text-destructive";
  if (severity === "warn") return "text-amber-600 dark:text-amber-400";
  return "text-ink";
}

function severityBarClass(severity: HealthSeverity): string {
  if (severity === "critical") return "bg-destructive";
  if (severity === "warn") return "bg-amber-500";
  return "bg-emerald-500";
}

function severityBadgeClass(severity: HealthSeverity): {
  label: string;
  cls: string;
} {
  if (severity === "critical") {
    return {
      label: "High load",
      cls: "bg-destructive/15 text-destructive border-destructive/25",
    };
  }
  if (severity === "warn") {
    return {
      label: "Elevated",
      cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25",
    };
  }
  return {
    label: "Healthy",
    cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  };
}

function overallSeverity(snap: HostHealthSnapshot): HealthSeverity {
  const memPct = calcUsagePercent(snap.memUsedBytes, snap.memTotalBytes);
  const diskPct = calcUsagePercent(snap.diskUsedBytes, snap.diskTotalBytes);
  const levels: HealthSeverity[] = [
    severityForLoad(snap.load1m, snap.cpuCores),
    severityForPercent(memPct),
    severityForPercent(diskPct),
  ];
  if (levels.includes("critical")) return "critical";
  if (levels.includes("warn")) return "warn";
  return "normal";
}

function MeterBar({
  percent,
  severity,
}: {
  percent: number | null;
  severity: HealthSeverity;
}) {
  const width = percent === null ? 0 : Math.min(100, Math.max(2, percent));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line/60">
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300",
          severityBarClass(severity),
        )}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

type HostHealthBadgeProps = {
  sessionId: string;
  host: HostItem | null;
  jump?: HostItem | null;
  label?: string;
  ready: boolean;
  active: boolean;
  compact?: boolean;
};

export function HostHealthBadge({
  sessionId,
  host,
  jump = null,
  label = "Local",
  ready,
  active,
  compact = false,
}: HostHealthBadgeProps) {
  const [snapshot, setSnapshot] = useState<HostHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlightRef.current || !ready) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const data = host
        ? await fetchHostHealthSnapshot(sessionId, host, jump)
        : await fetchLocalHealthSnapshot();
      if (!mountedRef.current) return;
      setSnapshot(data);
      setError(null);
      if (host && typeof window !== "undefined") {
        const os = detectOsBadgeFromLabel(data.osLabel);
        const cloud = detectCloudBadgeFromHint(data.cloudHint);
        if (os || cloud) {
          window.dispatchEvent(
            new CustomEvent("foxinal:host-badges-detected", {
              detail: { hostId: host.id, os, cloud },
            }),
          );
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Health probe unavailable",
      );
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, [sessionId, host, ready]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (host) {
        void disconnectHostHealth(sessionId).catch(() => undefined);
      }
    };
  }, [sessionId, host]);

  useEffect(() => {
    if (!ready || !active) return;
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, HEALTH_POLL_MS);
    return () => window.clearInterval(timer);
  }, [ready, active, refresh]);

  if (!ready) return null;

  const memPct = snapshot
    ? calcUsagePercent(snapshot.memUsedBytes, snapshot.memTotalBytes)
    : null;
  const diskPct = snapshot
    ? calcUsagePercent(snapshot.diskUsedBytes, snapshot.diskTotalBytes)
    : null;
  const loadPct =
    snapshot && snapshot.load1m !== null
      ? Math.min(
          100,
          Math.round(
            (snapshot.load1m /
              (snapshot.cpuCores && snapshot.cpuCores > 0
                ? snapshot.cpuCores
                : 1)) *
              100,
          ),
        )
      : null;

  const loadSev = snapshot
    ? severityForLoad(snapshot.load1m, snapshot.cpuCores)
    : "normal";
  const memSev = severityForPercent(memPct);
  const diskSev = severityForPercent(diskPct);
  const badgeSev = snapshot ? overallSeverity(snapshot) : "normal";
  const statusBadge = severityBadgeClass(badgeSev);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "h-7 gap-2 rounded-(--radius-sm) border border-line/70 bg-surface/65 px-2.5 text-[0.71rem] font-medium text-ink-muted shadow-(--shadow-xs) backdrop-blur-[var(--blur-sm)] hover:border-fox/35 hover:bg-surface/90 hover:text-ink",
            compact && "h-6 gap-1.5 px-2 text-[0.68rem]",
          )}
          title="Host health snapshot (click for details)"
          aria-label="Host health snapshot"
        >
          <span className="relative flex size-2 shrink-0" aria-hidden>
            <span
              className={cn(
                "size-2 rounded-full",
                severityBarClass(badgeSev),
                loading && "animate-ping opacity-75",
              )}
            />
            {loading ? (
              <span
                className={cn(
                  "absolute inset-0 size-2 rounded-full",
                  severityBarClass(badgeSev),
                )}
              />
            ) : null}
          </span>

          {snapshot ? (
            <span className="hidden @[380px]:flex items-center gap-2 tabular-nums">
              {snapshot.load1m !== null ? (
                <span className="flex items-center gap-1">
                  <span className="text-ink-muted">Load</span>
                  <span className={cn("font-semibold", severityTextClass(loadSev))}>
                    {snapshot.load1m.toFixed(2)}
                  </span>
                </span>
              ) : null}

              {memPct !== null ? (
                <>
                  <span className="h-3 w-px bg-line/70" aria-hidden />
                  <span className="flex items-center gap-1">
                    <span className="text-ink-muted">RAM</span>
                    <span className={cn("font-semibold", severityTextClass(memSev))}>
                      {memPct}%
                    </span>
                  </span>
                </>
              ) : null}

              {!compact && diskPct !== null ? (
                <>
                  <span className="h-3 w-px bg-line/70" aria-hidden />
                  <span className="flex items-center gap-1">
                    <span className="text-ink-muted">Disk</span>
                    <span className={cn("font-semibold", severityTextClass(diskSev))}>
                      {diskPct}%
                    </span>
                  </span>
                </>
              ) : null}

              {!compact && snapshot.uptimeSeconds !== null ? (
                <>
                  <span className="hidden h-3 w-px bg-line/70 lg:inline-block" aria-hidden />
                  <span className="hidden items-center gap-1 text-ink-muted lg:flex">
                    <span>Up</span>
                    <span className="font-medium text-ink">
                      {formatUptimeShort(snapshot.uptimeSeconds)}
                    </span>
                  </span>
                </>
              ) : null}
            </span>
          ) : (
            <span>{error ? "Health N/A" : "Checking…"}</span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 p-3.5 text-[0.78rem]">
        <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-(--radius-sm) bg-fox/12 text-fox">
              <IconServer size={14} stroke={1.75} />
            </span>
            <div className="min-w-0">
              <p className="m-0 truncate text-[0.82rem] font-bold text-ink">
                {host?.name || label}
              </p>
              <p className="m-0 truncate text-[0.68rem] text-ink-muted">
                {snapshot?.osLabel || "System metrics"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {snapshot ? (
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[0.66rem] font-semibold",
                  statusBadge.cls,
                )}
              >
                {statusBadge.label}
              </span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-6 text-ink-muted hover:text-ink"
              onClick={() => void refresh()}
              disabled={loading}
              title="Refresh health snapshot"
              aria-label="Refresh health snapshot"
            >
              <IconRefresh
                size={13}
                stroke={1.75}
                className={cn(loading && "animate-spin")}
              />
            </Button>
          </div>
        </div>

        {snapshot ? (
          <div className="mt-3 space-y-3 tabular-nums">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium text-ink">
                  <IconCpu size={14} stroke={1.75} className="text-ink-muted" />
                  CPU Load
                  {snapshot.cpuCores ? (
                    <span className="rounded bg-[var(--field-bg)] px-1.5 py-0.5 text-[0.66rem] font-normal text-ink-muted">
                      {snapshot.cpuCores} cores
                    </span>
                  ) : null}
                </span>
                <span className={cn("font-semibold", severityTextClass(loadSev))}>
                  {snapshot.load1m !== null ? snapshot.load1m.toFixed(2) : "—"}
                </span>
              </div>
              <MeterBar percent={loadPct} severity={loadSev} />
              <div className="flex items-center justify-between text-[0.68rem] text-ink-muted">
                <span>1m · 5m · 15m average</span>
                <span>
                  {snapshot.load1m !== null
                    ? `${snapshot.load1m.toFixed(2)} · ${snapshot.load5m?.toFixed(2) ?? "—"} · ${snapshot.load15m?.toFixed(2) ?? "—"}`
                    : "—"}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium text-ink">
                  <IconActivity size={14} stroke={1.75} className="text-ink-muted" />
                  Memory (RAM)
                </span>
                <span className={cn("font-semibold", severityTextClass(memSev))}>
                  {formatHealthBytes(snapshot.memUsedBytes)} /{" "}
                  {formatHealthBytes(snapshot.memTotalBytes)}
                  {memPct !== null ? ` (${memPct}%)` : ""}
                </span>
              </div>
              <MeterBar percent={memPct} severity={memSev} />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium text-ink">
                  <IconDatabase size={14} stroke={1.75} className="text-ink-muted" />
                  Storage
                </span>
                <span className={cn("font-semibold", severityTextClass(diskSev))}>
                  {formatHealthBytes(snapshot.diskUsedBytes)} /{" "}
                  {formatHealthBytes(snapshot.diskTotalBytes)}
                  {diskPct !== null ? ` (${diskPct}%)` : ""}
                </span>
              </div>
              <MeterBar percent={diskPct} severity={diskSev} />
            </div>

            <div className="flex items-center justify-between border-t border-line/70 pt-2 text-[0.7rem] text-ink-muted">
              <span className="flex items-center gap-1">
                <IconClock size={12} stroke={1.75} />
                Uptime:{" "}
                <strong className="font-semibold text-ink">
                  {formatUptimeShort(snapshot.uptimeSeconds)}
                </strong>
              </span>
              <span>Auto-refresh 20s</span>
            </div>
          </div>
        ) : (
          <p className="mt-3 m-0 text-[0.75rem] text-ink-muted">
            {error || "Fetching host metrics…"}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
