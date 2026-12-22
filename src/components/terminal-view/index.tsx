import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { toast } from "sonner";
import { spawn, type IPty } from "tauri-pty";
import {
  IconChevronLeft,
  IconChevronRight,
  IconLayoutColumns,
  IconLayoutRows,
  IconMaximize,
  IconMinimize,
  IconPlugConnected,
  IconSearch,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { ConnectionOverlay } from "@/components/connection-overlay";
import { HostOsIcon } from "@/components/host-badge";
import { HostHealthBadge } from "@/components/terminal-view/host-health-badge";
import { resolveHostOsBadge } from "@/inventory/badges";
import {
  createTerminalLinkProvider,
  isLinkModifierPressed,
} from "@/components/terminal-view/link-provider";
import { attachOutputHighlighter } from "@/components/terminal-view/output-highlighter";
import {
  createOutputTriggerProcessor,
  playTriggerBeep,
} from "@/components/terminal-view/output-triggers";
import {
  TerminalSearchBar,
  type SearchOptions,
} from "@/components/terminal-search-bar";
import { Button } from "@/components/ui/button";
import { hostSummary } from "@/inventory/types";
import type { TerminalSession } from "@/lib/sessions";
import { isApplePlatform, matchTerminalShortcut } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import {
  loadOutputRules,
  subscribeOutputRules,
} from "@/settings/outputRules";
import { isNonRetryableSshDisconnect } from "@/components/terminal-view/ssh-reconnect";
import {
  nextReconnectDelayMs,
  shouldAutoReconnect,
  type ConnectionPrefs,
} from "@/settings/connectionPrefs";
import {
  fontFamilyForId,
  isHostHealthEnabled,
  resolveScrollback,
  resolveTerminalTheme,
  type TerminalPrefs,
} from "@/settings/terminalPrefs";
import "@xterm/xterm/css/xterm.css";
import "@/styles/xterm-host.css";

export type { TerminalSession };

type SshLaunch = {
  program: string;
  args: string[];
  env: Record<string, string>;
  cleanupPaths: string[];
};

type ConnPhase = "connecting" | "reconnecting" | "ready" | "error";

type TerminalViewProps = {
  session: TerminalSession;
  /** Stable tab / pane id — keeps each PTY instance independent across remounts. */
  sessionId: string;
  active?: boolean;
  isDetached?: boolean;
  isFocusedPane?: boolean;
  onFocusPane?: () => void;
  isSplitView?: boolean;
  canMaximize?: boolean;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  paneIndex?: number;
  paneCount?: number;
  onNavigateNextPane?: () => void;
  onNavigatePrevPane?: () => void;
  onSplitVertical?: () => void;
  onSplitHorizontal?: () => void;
  onCloseSession?: () => void;
  onOpenFile?: (rawPath: string) => void;
  terminalPrefs: TerminalPrefs;
  connectionPrefs: ConnectionPrefs;
  appTheme: string;
};

const SSH_ERROR_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /permission denied/i, label: "Permission denied" },
  { re: /authentication failed/i, label: "Authentication failed" },
  { re: /too many authentication failures/i, label: "Too many authentication failures" },
  { re: /connection refused/i, label: "Connection refused" },
  { re: /connection timed out|operation timed out/i, label: "Connection timed out" },
  { re: /could not resolve hostname/i, label: "Could not resolve hostname" },
  { re: /no route to host/i, label: "No route to host" },
  { re: /network is unreachable/i, label: "Network is unreachable" },
  { re: /host key verification failed/i, label: "Host key verification failed" },
  { re: /connection reset by peer/i, label: "Connection reset" },
  { re: /connection closed by/i, label: "Connection closed by remote host" },
  { re: /broken pipe/i, label: "Connection lost" },
  { re: /client_loop:\s*send disconnect/i, label: "Connection lost" },
];

const CONNECT_TIMEOUT_MS = 45_000;
const CONNECT_LOG_MAX = 12_000;

function decodePtyChunk(data: string | Uint8Array): string {
  if (typeof data === "string") return data;
  return new TextDecoder().decode(data);
}

function stripAnsi(input: string): string {
  return input.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
}

function formatConnectionLog(raw: string): string {
  return stripAnsi(raw)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
}

async function writeClipboardText(text: string): Promise<void> {
  try {
    await invoke("clipboard_write_text", { text });
    return;
  } catch {
    // Fall back to Web Clipboard API when running outside Tauri.
  }
  await navigator.clipboard.writeText(text);
}

async function readClipboardText(): Promise<string> {
  try {
    const text = await invoke<string>("clipboard_read_text");
    if (text) return text;
  } catch {
    // Fall back to Web Clipboard API when running outside Tauri.
  }
  return navigator.clipboard.readText();
}

function isCopyChord(e: KeyboardEvent): boolean {
  const key = e.key.toLowerCase();
  if (e.metaKey && !e.ctrlKey && !e.altKey && key === "c") return true;
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && key === "c") {
    return true;
  }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key === "Insert") {
    return true;
  }
  return false;
}

function isPasteChord(e: KeyboardEvent): boolean {
  const key = e.key.toLowerCase();
  if (e.metaKey && !e.ctrlKey && !e.altKey && key === "v") return true;
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && key === "v") {
    return true;
  }
  if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Insert") {
    return true;
  }
  return false;
}

function looksLikePasswordPrompt(buffer: string): boolean {
  const text = stripAnsi(buffer).replace(/\r/g, "");
  return /(?:password|passphrase)[^:\n]*:\s*$/i.test(text);
}

function extractSshError(buffer: string): string | null {
  const text = stripAnsi(buffer);
  for (const { re, label } of SSH_ERROR_PATTERNS) {
    if (!re.test(text)) continue;
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const hit = [...lines].reverse().find((line) => re.test(line));
    return hit || label;
  }
  return null;
}

function looksLikeShellReady(buffer: string): boolean {
  const text = stripAnsi(buffer).replace(/\r/g, "");
  if (looksLikePasswordPrompt(text)) return false;
  if (extractSshError(text)) return false;

  const trimmed = text.trimEnd();
  if (/[%$#~>]\s*$/.test(trimmed)) return true;

  const lines = trimmed.split("\n").filter((line) => line.trim());
  if (lines.length === 0) return false;
  const last = lines[lines.length - 1];
  return /[%$#~>]\s*$/.test(last) || /@[^:\s]+:[^\n]*[#$]\s*$/.test(last);
}

// Persistent cache for pane UI / search state across layout reorganizations
type PaneUiState = {
  searchOpen: boolean;
  searchQuery: string;
  searchOptions: SearchOptions;
};

const paneUiCache = new Map<string, PaneUiState>();

export function TerminalView({
  session,
  sessionId,
  active = true,
  isDetached = false,
  isFocusedPane = true,
  onFocusPane,
  isSplitView = false,
  canMaximize = false,
  isMaximized = false,
  onToggleMaximize,
  paneIndex,
  paneCount,
  onNavigateNextPane,
  onNavigatePrevPane,
  onSplitVertical,
  onSplitHorizontal,
  onCloseSession,
  onOpenFile,
  terminalPrefs,
  connectionPrefs,
  appTheme,
}: TerminalViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const ptyRef = useRef<IPty | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const prefsRef = useRef(terminalPrefs);
  const connectionPrefsRef = useRef(connectionPrefs);
  const appThemeRef = useRef(appTheme);
  const onOpenFileRef = useRef(onOpenFile);
  const outputRulesRef = useRef(loadOutputRules());
  const autoReconnectCancelRef = useRef(false);
  const autoReconnectTimerRef = useRef<number | null>(null);
  prefsRef.current = terminalPrefs;
  connectionPrefsRef.current = connectionPrefs;
  appThemeRef.current = appTheme;
  onOpenFileRef.current = onOpenFile;

  useEffect(() => {
    return subscribeOutputRules((rules) => {
      outputRulesRef.current = rules;
    });
  }, []);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<ConnPhase>(
    session.kind === "local" ? "ready" : "connecting",
  );
  const [error, setError] = useState<string | null>(null);
  const [errorLog, setErrorLog] = useState<string | null>(null);
  /** True once an SSH session reached ready — exit then means reconnect, not first-connect retry. */
  const [canReconnect, setCanReconnect] = useState(false);
  /** 1-based auto-reconnect attempt within the current disconnect streak. */
  const [autoReconnectAttempt, setAutoReconnectAttempt] = useState(0);

  // Search Bar persistent state
  const cachedUi = paneUiCache.get(sessionId);
  const [searchOpen, setSearchOpen] = useState(cachedUi?.searchOpen ?? false);
  const [savedSearchQuery, setSavedSearchQuery] = useState(
    cachedUi?.searchQuery ?? "",
  );
  const [savedSearchOptions, setSavedSearchOptions] = useState(
    cachedUi?.searchOptions,
  );
  const [matchCount, setMatchCount] = useState<{
    current: number;
    total: number;
  } | null>(null);

  const handleOpenSearch = () => {
    setSearchOpen(true);
    paneUiCache.set(sessionId, {
      searchOpen: true,
      searchQuery: savedSearchQuery,
      searchOptions: savedSearchOptions || {
        caseSensitive: false,
        wholeWord: false,
        regex: false,
      },
    });
  };

  const handleCloseSearch = () => {
    setSearchOpen(false);
    setMatchCount(null);
    paneUiCache.set(sessionId, {
      searchOpen: false,
      searchQuery: "",
      searchOptions: savedSearchOptions || {
        caseSensitive: false,
        wholeWord: false,
        regex: false,
      },
    });
    searchRef.current?.clearDecorations?.();
    termRef.current?.focus();
  };

  const handleSearchStateChange = (q: string, opts: SearchOptions) => {
    setSavedSearchQuery(q);
    setSavedSearchOptions(opts);
    paneUiCache.set(sessionId, {
      searchOpen: true,
      searchQuery: q,
      searchOptions: opts,
    });
  };

  // One PTY lifecycle per pane/tab
  const sessionKey = sessionId;

  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    let disposed = false;
    let pty: IPty | null = null;
    let term: Terminal | null = null;
    let fitAddon: FitAddon | null = null;
    let searchAddon: SearchAddon | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let cleanupPaths: string[] = [];
    let connectTimer: number | undefined;
    let readyTimer: number | undefined;
    const disposables: Array<{ dispose: () => void }> = [];

    const isSsh = session.kind === "ssh";
    const isAutoRetry = isSsh && autoReconnectAttempt > 0;
    setPhase(isSsh ? (isAutoRetry ? "reconnecting" : "connecting") : "ready");
    setError(null);
    setErrorLog(null);
    if (!isAutoRetry) setCanReconnect(false);

    function markReady() {
      if (disposed) return;
      window.clearTimeout(connectTimer);
      window.clearTimeout(readyTimer);
      if (autoReconnectTimerRef.current !== null) {
        window.clearTimeout(autoReconnectTimerRef.current);
        autoReconnectTimerRef.current = null;
      }
      autoReconnectCancelRef.current = false;
      setAutoReconnectAttempt(0);
      setPhase("ready");
      setError(null);
      setErrorLog(null);
      if (isSsh) setCanReconnect(true);
    }

    function scheduleAutoReconnect(message: string, log: string | null) {
      if (disposed || !isSsh) return false;
      if (autoReconnectCancelRef.current) return false;
      if (isNonRetryableSshDisconnect(message)) return false;

      const prefs = connectionPrefsRef.current;
      const nextAttempt = autoReconnectAttempt + 1;
      if (!shouldAutoReconnect(prefs, autoReconnectAttempt)) return false;

      const delay = nextReconnectDelayMs(
        nextAttempt,
        prefs.autoReconnectBaseDelayMs,
      );
      setAutoReconnectAttempt(nextAttempt);
      setPhase("reconnecting");
      setError(null);
      setErrorLog(log);
      setCanReconnect(true);

      if (autoReconnectTimerRef.current !== null) {
        window.clearTimeout(autoReconnectTimerRef.current);
      }
      autoReconnectTimerRef.current = window.setTimeout(() => {
        autoReconnectTimerRef.current = null;
        if (disposed || autoReconnectCancelRef.current) return;
        setAttempt((n) => n + 1);
      }, delay);
      return true;
    }

    function markError(
      message: string,
      reconnectable = false,
      log: string | null = null,
    ) {
      if (disposed) return;
      window.clearTimeout(connectTimer);
      window.clearTimeout(readyTimer);
      setPhase("error");
      setError(message);
      const formatted = log ? formatConnectionLog(log) : "";
      setErrorLog(
        formatted ||
          (message.trim()
            ? message.trim()
            : "No connection output was captured."),
      );
      if (reconnectable) setCanReconnect(true);
    }

    async function start() {
      try {
        let program: string;
        let args: string[] = [];
        let extraEnv: Record<string, string> = {};

        if (session.kind === "local") {
          program = await invoke<string>("default_shell");
        } else {
          const conn = connectionPrefsRef.current;
          const launch = await invoke<SshLaunch>("prepare_ssh_launch", {
            address: session.host.address,
            port: session.host.port,
            username: session.host.username,
            authMethod: session.host.authMethod,
            privateKey: session.host.privateKey,
            serverAliveInterval: conn.serverAliveInterval,
            serverAliveCountMax: conn.serverAliveCountMax,
            tcpKeepAlive: conn.tcpKeepAlive,
            ...(session.jump
              ? {
                  jumpAddress: session.jump.address,
                  jumpPort: session.jump.port,
                  jumpUsername: session.jump.username,
                  jumpAuthMethod: session.jump.authMethod,
                  jumpPrivateKey: session.jump.privateKey,
                }
              : {}),
          });
          program = launch.program;
          args = launch.args;
          extraEnv = launch.env ?? {};
          cleanupPaths = launch.cleanupPaths ?? [];
        }

        if (disposed || !hostEl) return;

        const handleOpenTerminalUrl = (url: string) => {
          void openUrl(url).catch(() => {
            toast.error("Could not open link in browser.");
          });
        };

        const handleOpenTerminalFile = (filePath: string) => {
          onOpenFileRef.current?.(filePath);
        };

        const prefs = prefsRef.current;
        term = new Terminal({
          cursorBlink: true,
          fontFamily: fontFamilyForId(prefs.fontId),
          fontSize: prefs.fontSize,
          scrollback: resolveScrollback(prefs.scrollback),
          theme: resolveTerminalTheme(prefs.theme, appThemeRef.current),
          allowProposedApi: true,
          linkHandler: {
            activate(event, text) {
              if (!isLinkModifierPressed(event)) return;
              if (/^https?:\/\//i.test(text)) {
                handleOpenTerminalUrl(text);
              } else if (text.startsWith("file://")) {
                handleOpenTerminalFile(text.slice("file://".length));
              } else {
                handleOpenTerminalFile(text);
              }
            },
          },
        });

        fitAddon = new FitAddon();
        searchAddon = new SearchAddon();
        term.loadAddon(fitAddon);
        term.loadAddon(searchAddon);
        disposables.push(
          term.registerLinkProvider(
            createTerminalLinkProvider(term, {
              onOpenUrl: handleOpenTerminalUrl,
              onOpenFile: handleOpenTerminalFile,
            }),
          ),
        );
        disposables.push(
          attachOutputHighlighter(term, () => outputRulesRef.current),
        );

        const triggerProcessor = createOutputTriggerProcessor({
          getRules: () => outputRulesRef.current,
          isNormalBuffer: () => term?.buffer.active.type === "normal",
          onToast: (rule, matchedLine) => {
            const snippet =
              matchedLine.length > 90
                ? `${matchedLine.slice(0, 87)}…`
                : matchedLine;
            toast.info(`Trigger: ${rule.name}`, { description: snippet });
          },
          onBeep: playTriggerBeep,
          onSendText: (text) => {
            if (!disposed && pty) {
              pty.write(text.replace(/\\n/g, "\r").replace(/\r?\n/g, "\r"));
            }
          },
        });

        searchAddon.onDidChangeResults?.((e: { resultIndex: number; resultCount: number }) => {
          if (e.resultIndex !== undefined && e.resultCount !== undefined) {
            setMatchCount({ current: e.resultIndex + 1, total: e.resultCount });
          } else {
            setMatchCount(null);
          }
        });

        term.open(hostEl);
        fitAddon.fit();
        termRef.current = term;
        fitRef.current = fitAddon;
        searchRef.current = searchAddon;

        const savedPasswords: string[] = [];
        if (session.kind === "ssh") {
          if (
            session.jump?.authMethod === "password" &&
            session.jump.password
          ) {
            savedPasswords.push(session.jump.password);
          }
          if (session.host.authMethod === "password" && session.host.password) {
            savedPasswords.push(session.host.password);
          }
        }
        let outputBuffer = "";
        let passwordSent = false;
        let passwordIndex = 0;
        let settled = !isSsh;

        if (isSsh) {
          connectTimer = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              markError(
                "Connection timed out. Check the host and try again.",
                false,
                outputBuffer ||
                  "No output received before the connection timed out.",
              );
            }
          }, CONNECT_TIMEOUT_MS);
        }

        pty = spawn(program, args, {
          cols: term.cols,
          rows: term.rows,
          env: {
            TERM: "xterm-256color",
            COLORTERM: "truecolor",
            ...extraEnv,
          },
        });
        ptyRef.current = pty;

        const writePaste = (text: string) => {
          if (!text || disposed || !pty) return;
          // Terminals expect CR for line breaks.
          pty.write(text.replace(/\r\n/g, "\r").replace(/\n/g, "\r"));
        };

        let pasteFallbackTimer: number | undefined;
        let expectPasteEvent = false;

        const onBrowserPaste = (e: Event) => {
          const ev = e as ClipboardEvent;
          ev.preventDefault();
          ev.stopPropagation();
          const text = ev.clipboardData?.getData("text/plain") ?? "";
          if (!text) return;
          expectPasteEvent = false;
          window.clearTimeout(pasteFallbackTimer);
          writePaste(text);
        };

        const pasteTarget =
          (term as { textarea?: HTMLTextAreaElement | null }).textarea ??
          hostEl;
        pasteTarget.addEventListener("paste", onBrowserPaste, true);
        disposables.push({
          dispose: () => {
            expectPasteEvent = false;
            window.clearTimeout(pasteFallbackTimer);
            pasteTarget.removeEventListener("paste", onBrowserPaste, true);
          },
        });

        // Linux/Windows: Ctrl+Shift+C/V · macOS: ⌘C/⌘V · also Ctrl/Shift+Insert.
        term.attachCustomKeyEventHandler((ev) => {
          if (ev.type !== "keydown") return true;

          const key = ev.key.toLowerCase();

          // Command Palette (⌘K) & Settings (⌘,)
          if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && (key === "k" || key === ",")) {
            return false;
          }

          // Cross-platform tab/pane shortcuts
          if (matchTerminalShortcut(ev, isApplePlatform())) {
            return false;
          }

          // Search buffer (⌘F / Ctrl+F)
          if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && key === "f") {
            handleOpenSearch();
            return false;
          }

          if (isCopyChord(ev)) {
            ev.preventDefault();
            const selection = term?.getSelection() ?? "";
            if (selection) {
              void writeClipboardText(selection).catch(() => undefined);
            }
            return false;
          }

          if (isPasteChord(ev)) {
            expectPasteEvent = true;
            window.clearTimeout(pasteFallbackTimer);
            pasteFallbackTimer = window.setTimeout(() => {
              if (!expectPasteEvent || disposed) return;
              expectPasteEvent = false;
              void readClipboardText()
                .then((text) => {
                  if (!disposed) writePaste(text);
                })
                .catch(() => undefined);
            }, 50);
            return false;
          }

          return true;
        });

        disposables.push(
          pty.onData((data) => {
            term?.write(data);
            const textChunk = decodePtyChunk(data);
            triggerProcessor.pushChunk(textChunk);

            if (!isSsh) return;

            outputBuffer = (outputBuffer + textChunk).slice(
              -CONNECT_LOG_MAX,
            );

            if (
              passwordIndex < savedPasswords.length &&
              looksLikePasswordPrompt(outputBuffer)
            ) {
              const nextPassword = savedPasswords[passwordIndex];
              passwordIndex += 1;
              passwordSent = passwordIndex >= savedPasswords.length;
              outputBuffer = "";
              window.setTimeout(() => {
                if (!disposed && pty) {
                  pty.write(`${nextPassword}\n`);
                }
              }, 30);
              return;
            }

            if (settled) return;

            const sshError = extractSshError(outputBuffer);
            if (sshError) {
              settled = true;
              markError(sshError, false, outputBuffer);
              return;
            }

            if (looksLikeShellReady(outputBuffer)) {
              settled = true;
              markReady();
              return;
            }

            // After auth starts, treat a short burst of non-error output as connected.
            if (
              passwordSent ||
              (session.kind === "ssh" && session.host.authMethod === "key")
            ) {
              window.clearTimeout(readyTimer);
              readyTimer = window.setTimeout(() => {
                if (disposed || settled) return;
                const lateError = extractSshError(outputBuffer);
                if (lateError) {
                  settled = true;
                  markError(lateError, false, outputBuffer);
                  return;
                }
                if (outputBuffer.trim().length > 0) {
                  settled = true;
                  markReady();
                }
              }, 450);
            }
          }),
        );
        disposables.push(
          term.onData((data) => {
            pty?.write(data);
          }),
        );
        disposables.push(
          pty.onExit(({ exitCode }) => {
            term?.writeln(`\r\n[process exited with code ${exitCode}]`);
            if (!isSsh) return;

            const exitNote = `\n[process exited with code ${exitCode}]`;
            const log = `${outputBuffer}${exitNote}`;

            if (!settled) {
              settled = true;
              const sshError = extractSshError(outputBuffer);
              const message =
                sshError ||
                (exitCode === 0
                  ? "Connection closed before the session was ready."
                  : `Connection failed (exit ${exitCode}).`);
              // Continue the auto-reconnect streak if this was already a retry.
              if (
                autoReconnectAttempt > 0 &&
                scheduleAutoReconnect(message, log)
              ) {
                return;
              }
              markError(message, false, log);
              return;
            }

            const sshError = extractSshError(outputBuffer);
            const message =
              sshError ||
              (exitCode === 0
                ? "Session ended."
                : `Connection lost (exit ${exitCode}).`);
            if (scheduleAutoReconnect(message, log)) return;
            markError(message, true, log);
          }),
        );

        let resizeRaf: number | null = null;
        const syncSize = () => {
          if (!term || !fitAddon || !pty) return;
          if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
          resizeRaf = requestAnimationFrame(() => {
            if (!term || !fitAddon || !pty) return;
            fitAddon.fit();
            pty.resize(term.cols, term.rows);
          });
        };

        resizeObserver = new ResizeObserver(() => syncSize());
        resizeObserver.observe(hostEl);
        window.addEventListener("resize", syncSize);
        disposables.push({
          dispose: () => {
            if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
            window.removeEventListener("resize", syncSize);
          },
        });

        if (!isSsh) {
          term.focus();
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : typeof err === "string"
              ? err
              : "Could not start the session. Run the app with `pnpm tauri dev`.";
        markError(message, false, message);
      }
    }

    void start();

    return () => {
      disposed = true;
      window.clearTimeout(connectTimer);
      window.clearTimeout(readyTimer);
      if (autoReconnectTimerRef.current !== null) {
        window.clearTimeout(autoReconnectTimerRef.current);
        autoReconnectTimerRef.current = null;
      }
      resizeObserver?.disconnect();
      for (const d of disposables) d.dispose();
      try {
        pty?.kill();
      } catch {
        // PTY may already be closed.
      }
      term?.dispose();
      termRef.current = null;
      fitRef.current = null;
      searchRef.current = null;
      ptyRef.current = null;
      if (cleanupPaths.length > 0) {
        void invoke("cleanup_ssh_temp", { paths: cleanupPaths }).catch(
          () => undefined,
        );
      }
    };
  }, [sessionKey, attempt]);

  useEffect(() => {
    const term = termRef.current;
    const fitAddon = fitRef.current;
    const pty = ptyRef.current;
    if (!term) return;

    term.options.fontFamily = fontFamilyForId(terminalPrefs.fontId);
    term.options.fontSize = terminalPrefs.fontSize;
    term.options.scrollback = resolveScrollback(terminalPrefs.scrollback);
    term.options.theme = resolveTerminalTheme(terminalPrefs.theme, appTheme);

    requestAnimationFrame(() => {
      if (!fitAddon) return;
      fitAddon.fit();
      if (pty) pty.resize(term.cols, term.rows);
    });
  }, [terminalPrefs, appTheme]);

  useEffect(() => {
    if (!active || !isFocusedPane || phase !== "ready") return;
    const fitAddon = fitRef.current;
    const pty = ptyRef.current;
    const term = termRef.current;
    if (!fitAddon || !pty || !term) return;

    requestAnimationFrame(() => {
      fitAddon.fit();
      pty.resize(term.cols, term.rows);
      term.focus();
    });
  }, [active, isFocusedPane, phase, attempt]);

  const handleSearch = (query: string, opts: SearchOptions) => {
    if (!searchRef.current || !query) {
      searchRef.current?.clearDecorations?.();
      setMatchCount(null);
      return;
    }
    searchRef.current.findNext(query, {
      caseSensitive: opts.caseSensitive,
      wholeWord: opts.wholeWord,
      regex: opts.regex,
      decorations: {
        matchBackground: "rgba(234, 88, 12, 0.35)",
        matchBorder: "rgba(234, 88, 12, 0.75)",
        matchOverviewRuler: "rgba(234, 88, 12, 0.75)",
        activeMatchBackground: "rgba(234, 88, 12, 0.75)",
        activeMatchBorder: "#f97316",
        activeMatchColorOverviewRuler: "#f97316",
      },
    });
  };

  const handleFindNext = (query: string, opts: SearchOptions) => {
    if (!searchRef.current || !query) return;
    searchRef.current.findNext(query, {
      caseSensitive: opts.caseSensitive,
      wholeWord: opts.wholeWord,
      regex: opts.regex,
    });
  };

  const handleFindPrevious = (query: string, opts: SearchOptions) => {
    if (!searchRef.current || !query) return;
    searchRef.current.findPrevious(query, {
      caseSensitive: opts.caseSensitive,
      wholeWord: opts.wholeWord,
      regex: opts.regex,
    });
  };

  const title =
    session.kind === "local"
      ? "Local"
      : session.host.name || hostSummary(session.host);
  const subtitle =
    session.kind === "local" ? "Your OS shell" : hostSummary(session.host);
  const host = session.kind === "ssh" ? session.host : null;

  function retry() {
    autoReconnectCancelRef.current = false;
    if (autoReconnectTimerRef.current !== null) {
      window.clearTimeout(autoReconnectTimerRef.current);
      autoReconnectTimerRef.current = null;
    }
    setAutoReconnectAttempt(0);
    setAttempt((n) => n + 1);
  }

  function cancelAutoReconnect() {
    autoReconnectCancelRef.current = true;
    if (autoReconnectTimerRef.current !== null) {
      window.clearTimeout(autoReconnectTimerRef.current);
      autoReconnectTimerRef.current = null;
    }
    try {
      ptyRef.current?.kill();
    } catch {
      /* already closed */
    }
    setAutoReconnectAttempt(0);
    setPhase("error");
    setCanReconnect(true);
    setError("Reconnection cancelled.");
  }

  const resolvedTheme = resolveTerminalTheme(terminalPrefs.theme, appTheme);

  const reconnecting = phase === "reconnecting";
  const errorTitle = canReconnect ? "Disconnected" : "Connection failed";
  const isHostKeyError =
    !!error && /host key verification failed/i.test(error);
  const errorMessage = isHostKeyError
    ? "This host’s SSH key is new or has changed. Trust it only if you expect that (reinstall, rebuild, or IP reuse)."
    : error ||
      (canReconnect
        ? "The SSH session ended. Reconnect to continue."
        : "Something went wrong while connecting.");
  const retryLabel = canReconnect ? "Reconnect" : "Retry";
  const reconnectMeta =
    autoReconnectAttempt > 0
      ? `Attempt ${autoReconnectAttempt} of ${connectionPrefs.autoReconnectMaxAttempts}`
      : undefined;

  async function trustHostAndRetry() {
    if (session.kind !== "ssh") {
      retry();
      return;
    }
    try {
      await invoke("clear_ssh_host_key", {
        address: session.host.address,
        port: session.host.port,
      });
    } catch {
      // Still retry
    }
    retry();
  }

  return (
    <section
      className={cn(
        "@container flex w-full min-h-0 flex-1 flex-col relative",
        isSplitView ? "p-2.5 gap-2" : "gap-[0.45rem]",
        !isSplitView &&
          active &&
          "motion-safe:animate-[panel-rise_0.3s_var(--ease-fox)_both]",
      )}
      aria-hidden={!active}
      inert={!active ? true : undefined}
      onFocus={onFocusPane}
      onClick={onFocusPane}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-3",
          isSplitView && "px-1",
        )}
      >
        {isDetached && !isSplitView ? (
          <div className="min-w-0" />
        ) : (
          <div className="flex min-w-0 items-center gap-[0.55rem]">
            <span
              className={cn(
                "grid shrink-0 place-items-center rounded-(--radius-sm) bg-fox/12 text-fox",
                isSplitView ? "size-7" : "size-(--control-h)",
              )}
              aria-hidden
            >
              {session.kind === "local" ? (
                <IconTerminal2 size={isSplitView ? 16 : 18} stroke={1.75} />
              ) : resolveHostOsBadge(session.host) ? (
                <HostOsIcon
                  host={session.host}
                  size={isSplitView ? 16 : 18}
                  stroke={1.75}
                />
              ) : (
                <IconPlugConnected size={isSplitView ? 16 : 18} stroke={1.75} />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "m-0 font-(family-name:--font-brand) font-bold tracking-tight text-ink",
                  isSplitView ? "text-[0.88rem]" : "text-[0.95rem]",
                )}
              >
                {title}
              </p>
              {!isSplitView && (
                <p className="m-0 mt-px overflow-hidden text-ellipsis whitespace-nowrap text-xs text-ink-muted">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Full-screen pane switcher indicator */}
        {isMaximized && paneCount && paneCount > 1 ? (
          <div className="flex items-center gap-0.5 rounded-(--radius-sm) border border-line/70 bg-surface-elevated/70 px-1 py-0.5 text-xs text-ink shadow-(--shadow-xs)">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onNavigatePrevPane}
              title="Previous split pane"
              aria-label="Previous split pane"
              className="relative size-7 rounded text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer after:absolute after:inset-[-0.15rem] after:content-['']"
            >
              <IconChevronLeft size={13} stroke={1.75} />
            </Button>

            <span className="font-mono text-[11px] text-ink font-semibold px-1.5 select-none">
              {paneIndex} of {paneCount}
            </span>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onNavigateNextPane}
              title="Next split pane"
              aria-label="Next split pane"
              className="relative size-7 rounded text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer after:absolute after:inset-[-0.15rem] after:content-['']"
            >
              <IconChevronRight size={13} stroke={1.75} />
            </Button>
          </div>
        ) : null}

        <div className="flex items-center gap-1">
          {isHostHealthEnabled(terminalPrefs) ? (
            <HostHealthBadge
              sessionId={sessionId}
              host={host}
              jump={session.kind === "ssh" ? session.jump : null}
              label={title}
              ready={phase === "ready"}
              active={active}
              compact={isSplitView}
            />
          ) : null}
          {onSplitVertical ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Split Right"
              title="Split Right (Side-by-side)"
              onClick={onSplitVertical}
              className="size-7 p-0 text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <IconLayoutColumns size={16} stroke={1.75} />
            </Button>
          ) : null}

          {onSplitHorizontal ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Split Down"
              title="Split Down (Stacked)"
              onClick={onSplitHorizontal}
              className="size-7 p-0 text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <IconLayoutRows size={16} stroke={1.75} />
            </Button>
          ) : null}

          {canMaximize && onToggleMaximize ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={isMaximized ? "Restore Split View" : "Maximize Pane"}
              title={
                isMaximized
                  ? "Restore Split View"
                  : "Maximize Pane (Full Screen)"
              }
              onClick={onToggleMaximize}
              className="size-7 p-0 text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              {isMaximized ? (
                <IconMinimize size={16} stroke={1.75} />
              ) : (
                <IconMaximize size={16} stroke={1.75} />
              )}
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Search buffer (Cmd+F)"
            title="Search buffer (Cmd+F / Ctrl+F)"
            onClick={handleOpenSearch}
            className="size-7 p-0 text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <IconSearch size={16} stroke={1.75} />
          </Button>

          {onCloseSession && (!isDetached || isSplitView) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Close ${title}`}
              title={`Close ${title}`}
              onClick={onCloseSession}
              className={
                isSplitView
                  ? "size-7 p-0 text-ink-muted hover:bg-destructive/10 hover:text-destructive"
                  : "h-7 gap-1 px-2 text-xs text-ink-muted hover:bg-destructive/10 hover:text-destructive"
              }
            >
              <IconX size={15} stroke={1.75} aria-hidden />
              {!isSplitView && <span>Close</span>}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Floating Search Bar Overlay */}
        <TerminalSearchBar
          isOpen={searchOpen}
          initialQuery={savedSearchQuery}
          initialOptions={savedSearchOptions}
          onClose={handleCloseSearch}
          onSearch={handleSearch}
          onFindNext={handleFindNext}
          onFindPrevious={handleFindPrevious}
          matchCount={matchCount}
          onStateChange={handleSearchStateChange}
        />

        {(phase === "connecting" || reconnecting) && host ? (
          <ConnectionOverlay
            variant="connecting"
            title={reconnecting ? "Reconnecting" : "Connecting"}
            hostLabel={host.name || hostSummary(host)}
            meta={
              reconnecting
                ? [reconnectMeta, hostSummary(host)].filter(Boolean).join(" · ")
                : hostSummary(host)
            }
            onDismiss={reconnecting ? cancelAutoReconnect : undefined}
            dismissLabel="Cancel"
          />
        ) : null}

        {phase === "error" ? (
          <ConnectionOverlay
            variant="error"
            title={errorTitle}
            hostLabel={
              host ? host.name || hostSummary(host) : undefined
            }
            message={errorMessage}
            logs={errorLog}
            onTrustHost={isHostKeyError ? () => void trustHostAndRetry() : undefined}
            onRetry={retry}
            retryLabel={retryLabel}
            onDismiss={onCloseSession}
          />
        ) : null}

        <div
          style={{ backgroundColor: resolvedTheme.background }}
          className={cn(
            "fox-xterm-host h-full min-h-0 flex-1 overflow-hidden rounded-md border border-line shadow-(--shadow-sm)",
            phase !== "ready" &&
              "pointer-events-none absolute inset-0 opacity-0",
          )}
          ref={hostRef}
        />
      </div>
    </section>
  );
}
