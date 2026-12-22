import {
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconInfoCircle,
  IconLock,
  IconRefresh,
  IconSettings,
  IconShieldLock,
  IconTerminal2,
  IconUser,
  IconX,
} from "@tabler/icons-react";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DialogIcon } from "@/components/dialog-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, fieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SecretInput } from "@/components/ui/secret-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import type { InventoryItem } from "@/inventory/types";
import { toast } from "@/lib/toast";
import {
  checkForUpdates,
  openReleasePage,
  skipVersion,
  type UpdateCheckResult,
} from "@/lib/updates";
import { cn } from "@/lib/utils";
import { APP_NAME, APP_VERSION } from "@/lib/version";
import {
  hasMasterPassword,
  MASTER_PASSWORD_MIN_LENGTH,
  validateMasterPasswordInput,
} from "@/security/masterPassword";
import {
  AUTO_LOCK_MINUTE_OPTIONS,
  saveSecurityPrefs,
  type SecurityPrefs,
} from "@/security/prefs";
import {
  changeMasterPassword,
  disableMasterPassword,
  enableMasterPassword,
} from "@/security/session";
import {
  DEFAULT_TERMINAL_PREFS,
  TERMINAL_FONTS,
  TERMINAL_FONT_SIZE_MAX,
  TERMINAL_FONT_SIZE_MIN,
  TERMINAL_SCROLLBACK_INPUT_MAX,
  TERMINAL_THEMES,
  fontFamilyForId,
  isHostHealthEnabled,
  resolveTerminalTheme,
  themeAccentColors,
  type TerminalPrefs,
  type TerminalThemeId,
  type XtermTheme,
} from "@/settings/terminalPrefs";
import {
  AUTO_RECONNECT_ATTEMPTS_MAX,
  DEFAULT_CONNECTION_PREFS,
  SERVER_ALIVE_COUNT_MAX,
  SERVER_ALIVE_INTERVAL_MAX,
  type ConnectionPrefs,
} from "@/settings/connectionPrefs";
import { KnownHostsSection } from "./known-hosts-section";
import { OutputRulesSection } from "./output-rules-section";

type SettingsSection = "terminal" | "account" | "security" | "about";

function ThemeSwatchPreview({
  swatch,
  className,
}: {
  swatch: XtermTheme;
  className?: string;
}) {
  const accents = themeAccentColors(swatch);
  return (
    <span
      className={cn(
        "relative block overflow-hidden rounded-[calc(var(--radius-sm)-0.15rem)] border border-black/10 px-2.5 py-2 font-mono text-[0.68rem] leading-none dark:border-white/10",
        className,
      )}
      style={{
        background: swatch.background,
        color: swatch.foreground,
      }}
      aria-hidden
    >
      <span className="flex items-center gap-1 opacity-90">
        <span style={{ color: swatch.green }}>❯</span>
        <span style={{ color: swatch.cyan }}>fox</span>
        <span style={{ color: swatch.yellow }}>~</span>
      </span>
      <span className="mt-2 flex gap-1">
        {accents.map((color) => (
          <span
            key={color}
            className="size-2 rounded-full"
            style={{ background: color }}
          />
        ))}
      </span>
    </span>
  );
}

/** Keep Foxinal segmented control inside the rail (reset shadcn Tabs chrome). */
const SETTINGS_TAB_TRIGGER_CLASS = cn(
  "!h-auto min-h-0 min-w-0 flex-1 shrink",
  "inline-flex items-center justify-center gap-[0.35rem]",
  "rounded-[calc(var(--radius-md)-0.2rem)] border-0 bg-transparent",
  "px-2 py-[0.55rem] text-[0.78rem] leading-none font-semibold",
  "text-ink-muted shadow-none",
  "after:!hidden after:content-none",
  "hover:bg-transparent hover:text-ink",
  "data-active:!bg-surface-solid data-active:!text-ink data-active:!shadow-(--shadow-sm)",
  "dark:data-active:!border-transparent dark:data-active:!bg-surface-solid dark:data-active:!text-ink",
);

const SELECT_TRIGGER_CLASS =
  "!h-10 w-full min-w-0 rounded-[var(--radius-sm)] border-line bg-[var(--field-bg)]";

type TermErrors = {
  scrollback?: string;
  aliveInterval?: string;
  aliveCount?: string;
  reconnectAttempts?: string;
  reconnectDelay?: string;
};

type SecurityErrors = {
  current?: string;
  next?: string;
  confirm?: string;
  remove?: string;
};

function intOrNaN(raw: string): number {
  return raw.trim() === "" ? Number.NaN : Number(raw);
}

function finiteValue(value: number): number | "" {
  return Number.isFinite(value) ? value : "";
}

const SETTINGS_SECTION_CLASS = cn(
  "mt-0 flex min-h-[26rem] flex-col gap-[0.85rem]",
  "motion-safe:animate-settings-panel-in",
  "data-[state=inactive]:!hidden",
);

type SettingsDialogProps = {
  open: boolean;
  appTheme: string;
  terminalPrefs: TerminalPrefs;
  connectionPrefs: ConnectionPrefs;
  inventoryItems: InventoryItem[];
  inventoryIdentities?: import("@/inventory/types").Identity[];
  securityEnabled: boolean;
  securityPrefs: SecurityPrefs;
  onChangeTerminalPrefs: (prefs: TerminalPrefs) => void;
  onChangeConnectionPrefs: (prefs: ConnectionPrefs) => void;
  onSecurityChange: () => void;
  onVaultKeyChange: (key: CryptoKey | null) => void;
  onSecurityPrefsChange: (prefs: SecurityPrefs) => void;
  onClose: () => void;
};

export function SettingsDialog({
  open,
  appTheme,
  terminalPrefs,
  connectionPrefs,
  inventoryItems,
  inventoryIdentities = [],
  securityEnabled,
  securityPrefs,
  onChangeTerminalPrefs,
  onChangeConnectionPrefs,
  onSecurityChange,
  onVaultKeyChange,
  onSecurityPrefsChange,
  onClose,
}: SettingsDialogProps) {
  const [section, setSection] = useState<SettingsSection>("terminal");
  const [draft, setDraft] = useState<TerminalPrefs>(terminalPrefs);
  const [connDraft, setConnDraft] = useState<ConnectionPrefs>(connectionPrefs);
  const [securityOn, setSecurityOn] = useState(securityEnabled);
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [removePassword, setRemovePassword] = useState("");
  const [termErrors, setTermErrors] = useState<TermErrors>({});
  const [securityErrors, setSecurityErrors] = useState<SecurityErrors>({});
  const [securityBusy, setSecurityBusy] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(
    null,
  );
  const [bodyHeight, setBodyHeight] = useState<number | undefined>(undefined);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const bodyInnerRef = useRef<HTMLDivElement | null>(null);
  const terminalPrefsRef = useRef(terminalPrefs);
  const connectionPrefsRef = useRef(connectionPrefs);
  terminalPrefsRef.current = terminalPrefs;
  connectionPrefsRef.current = connectionPrefs;

  useEffect(() => {
    if (!open) return;
    setSection("terminal");
    setDraft(terminalPrefsRef.current);
    setConnDraft(connectionPrefsRef.current);
    setSecurityOn(hasMasterPassword());
    setCurrentPassword("");
    setNextPassword("");
    setConfirmPassword("");
    setRemovePassword("");
    setTermErrors({});
    setSecurityErrors({});
    setUpdateResult(null);
    setUpdateBusy(false);
    setBodyHeight(undefined);
    setThemeMenuOpen(false);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const node = bodyInnerRef.current;
    if (!node) return;

    const syncHeight = () => {
      setBodyHeight(node.scrollHeight);
    };

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, section, securityOn, updateResult, updateBusy]);

  const connDirty =
    connDraft.serverAliveInterval !== connectionPrefs.serverAliveInterval ||
    connDraft.serverAliveCountMax !== connectionPrefs.serverAliveCountMax ||
    connDraft.tcpKeepAlive !== connectionPrefs.tcpKeepAlive ||
    connDraft.autoReconnect !== connectionPrefs.autoReconnect ||
    connDraft.autoReconnectMaxAttempts !==
      connectionPrefs.autoReconnectMaxAttempts ||
    connDraft.autoReconnectBaseDelayMs !==
      connectionPrefs.autoReconnectBaseDelayMs ||
    connDraft.restoreLastSession !== connectionPrefs.restoreLastSession;

  const dirty =
    draft.fontId !== terminalPrefs.fontId ||
    draft.fontSize !== terminalPrefs.fontSize ||
    draft.theme !== terminalPrefs.theme ||
    draft.scrollback !== terminalPrefs.scrollback ||
    isHostHealthEnabled(draft) !== isHostHealthEnabled(terminalPrefs) ||
    connDirty;

  const atDefaults =
    draft.fontId === DEFAULT_TERMINAL_PREFS.fontId &&
    draft.fontSize === DEFAULT_TERMINAL_PREFS.fontSize &&
    draft.theme === DEFAULT_TERMINAL_PREFS.theme &&
    draft.scrollback === DEFAULT_TERMINAL_PREFS.scrollback &&
    isHostHealthEnabled(draft) &&
    connDraft.serverAliveInterval ===
      DEFAULT_CONNECTION_PREFS.serverAliveInterval &&
    connDraft.serverAliveCountMax ===
      DEFAULT_CONNECTION_PREFS.serverAliveCountMax &&
    connDraft.tcpKeepAlive === DEFAULT_CONNECTION_PREFS.tcpKeepAlive &&
    connDraft.autoReconnect === DEFAULT_CONNECTION_PREFS.autoReconnect &&
    connDraft.autoReconnectMaxAttempts ===
      DEFAULT_CONNECTION_PREFS.autoReconnectMaxAttempts &&
    connDraft.autoReconnectBaseDelayMs ===
      DEFAULT_CONNECTION_PREFS.autoReconnectBaseDelayMs &&
    connDraft.restoreLastSession === DEFAULT_CONNECTION_PREFS.restoreLastSession;

  const previewTheme = resolveTerminalTheme(draft.theme, appTheme);
  const previewThemeLabel =
    TERMINAL_THEMES.find((theme) => theme.id === draft.theme)?.label ??
    draft.theme;

  function updateDraft<K extends keyof TerminalPrefs>(
    key: K,
    value: TerminalPrefs[K],
  ) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (key === "scrollback") {
      setTermErrors((prev) =>
        prev.scrollback ? { ...prev, scrollback: undefined } : prev,
      );
    }
  }

  function applyTerminal() {
    const next: TermErrors = {};
    if (
      !Number.isInteger(draft.scrollback) ||
      draft.scrollback < 0 ||
      draft.scrollback > TERMINAL_SCROLLBACK_INPUT_MAX
    ) {
      next.scrollback = `Scrollback must be a whole number from 0 to ${TERMINAL_SCROLLBACK_INPUT_MAX.toLocaleString()}.`;
    }
    if (connDraft.serverAliveInterval !== 0) {
      if (
        !Number.isInteger(connDraft.serverAliveInterval) ||
        connDraft.serverAliveInterval < 1 ||
        connDraft.serverAliveInterval > SERVER_ALIVE_INTERVAL_MAX
      ) {
        next.aliveInterval = `Interval must be between 1 and ${SERVER_ALIVE_INTERVAL_MAX} seconds.`;
      }
      if (
        !Number.isInteger(connDraft.serverAliveCountMax) ||
        connDraft.serverAliveCountMax < 1 ||
        connDraft.serverAliveCountMax > SERVER_ALIVE_COUNT_MAX
      ) {
        next.aliveCount = `Missed probes must be between 1 and ${SERVER_ALIVE_COUNT_MAX}.`;
      }
    }
    if (connDraft.autoReconnect) {
      if (
        !Number.isInteger(connDraft.autoReconnectMaxAttempts) ||
        connDraft.autoReconnectMaxAttempts < 1 ||
        connDraft.autoReconnectMaxAttempts > AUTO_RECONNECT_ATTEMPTS_MAX
      ) {
        next.reconnectAttempts = `Max attempts must be between 1 and ${AUTO_RECONNECT_ATTEMPTS_MAX}.`;
      }
      const delaySeconds = connDraft.autoReconnectBaseDelayMs / 1000;
      if (
        !Number.isFinite(delaySeconds) ||
        delaySeconds < 0.25 ||
        delaySeconds > 30
      ) {
        next.reconnectDelay = "Base delay must be between 0.25 and 30 seconds.";
      }
    }
    if (Object.values(next).some(Boolean)) {
      setTermErrors(next);
      setSection("terminal");
      return;
    }
    setTermErrors({});
    onChangeTerminalPrefs(draft);
    onChangeConnectionPrefs(connDraft);
    toast.success("Terminal preferences saved");
  }

  /** Draft-only — Apply still required to persist. */
  function resetDraftToDefaults() {
    setDraft({ ...DEFAULT_TERMINAL_PREFS });
    setConnDraft({ ...DEFAULT_CONNECTION_PREFS });
    setTermErrors({});
  }

  function discardTerminalDraft() {
    setDraft({ ...terminalPrefs });
    setConnDraft({ ...connectionPrefs });
    setTermErrors({});
  }

  function updateConnDraft<K extends keyof ConnectionPrefs>(
    key: K,
    value: ConnectionPrefs[K],
  ) {
    setConnDraft((prev) => ({ ...prev, [key]: value }));
    setTermErrors((prev) => {
      const next = { ...prev };
      if (key === "serverAliveInterval") next.aliveInterval = undefined;
      if (key === "serverAliveCountMax") next.aliveCount = undefined;
      if (key === "autoReconnectMaxAttempts") next.reconnectAttempts = undefined;
      if (key === "autoReconnectBaseDelayMs") next.reconnectDelay = undefined;
      return next;
    });
  }

  function requestClose() {
    if (securityBusy || updateBusy) return;
    if (dirty) {
      toast.warning("Unsaved changes", "Save or Cancel before closing.");
      return;
    }
    onClose();
  }

  function clearSecurityForm() {
    setCurrentPassword("");
    setNextPassword("");
    setConfirmPassword("");
    setRemovePassword("");
    setSecurityErrors({});
  }

  function updateSecurityPrefs(patch: Partial<SecurityPrefs>) {
    const next = { ...securityPrefs, ...patch };
    saveSecurityPrefs(next);
    onSecurityPrefsChange(next);
  }

  async function handleSetMasterPassword(e: FormEvent) {
    e.preventDefault();
    const nextErrors: SecurityErrors = {};
    if (securityOn && !currentPassword) {
      nextErrors.current = "Enter your current master password.";
    }
    const passwordError = validateMasterPasswordInput(nextPassword);
    if (passwordError) nextErrors.next = passwordError;
    if (!confirmPassword) {
      nextErrors.confirm = "Confirm the new master password.";
    } else if (nextPassword !== confirmPassword) {
      nextErrors.confirm = "New passwords do not match.";
    }
    if (nextErrors.current || nextErrors.next || nextErrors.confirm) {
      setSecurityErrors(nextErrors);
      return;
    }

    setSecurityBusy(true);
    setSecurityErrors({});
    try {
      const result = securityOn
        ? await changeMasterPassword(
            currentPassword,
            nextPassword,
            { items: inventoryItems, identities: inventoryIdentities },
          )
        : await enableMasterPassword(nextPassword, {
            items: inventoryItems,
            identities: inventoryIdentities,
          });
      if (!result.ok) {
        const lower = result.error.toLowerCase();
        if (lower.includes("least") || lower.includes("character")) {
          setSecurityErrors({ next: result.error });
        } else if (securityOn) {
          setSecurityErrors({ current: result.error });
        } else {
          toast.error(result.error);
        }
        return;
      }
      setSecurityOn(true);
      onVaultKeyChange(result.key);
      clearSecurityForm();
      toast.success(
        securityOn
          ? "Master password updated. Inventory re-encrypted."
          : "Master password set. Inventory is encrypted on this device.",
      );
      onSecurityChange();
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleRemoveMasterPassword(e?: FormEvent) {
    e?.preventDefault();

    if (!removePassword) {
      setSecurityErrors({ remove: "Enter your master password to remove it." });
      return;
    }

    setSecurityBusy(true);
    setSecurityErrors({});
    try {
      const result = await disableMasterPassword(
        removePassword,
        { items: inventoryItems, identities: inventoryIdentities },
      );
      if (!result.ok) {
        setSecurityErrors({ remove: result.error });
        return;
      }
      setSecurityOn(false);
      onVaultKeyChange(null);
      clearSecurityForm();
      updateSecurityPrefs({
        autoLockEnabled: false,
        lockOnBlurEnabled: false,
      });
      toast.success(
        "Master password removed. Inventory stored in plaintext again.",
      );
      onSecurityChange();
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleCheckForUpdates() {
    if (updateBusy) return;
    setUpdateBusy(true);
    setUpdateResult(null);
    try {
      const result = await checkForUpdates({ force: true });
      setUpdateResult(result);
      if (result.status === "up-to-date") {
        toast.success("You’re up to date.", `Foxinal v${APP_VERSION}`);
      } else if (result.status === "available") {
        toast.info(`Update available: v${result.latest.version}`);
      } else if (result.status === "error") {
        toast.error(result.error);
      }
    } finally {
      setUpdateBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) requestClose();
      }}
    >
      <DialogContent
        size="settings"
        showCloseButton={false}
        className="gap-0"
        aria-busy={securityBusy || undefined}
      >
        <div className="flex items-start justify-between gap-3">
          <DialogHeader>
            <DialogIcon>
              <IconSettings size={22} stroke={1.75} />
            </DialogIcon>
            <div>
              <DialogTitle>Settings</DialogTitle>
              <DialogDescription>
                Preferences for this app instance.
              </DialogDescription>
            </div>
          </DialogHeader>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-8 shrink-0 rounded-[var(--radius-xs)] text-ink-muted hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-ink"
            aria-label="Close settings"
            onClick={requestClose}
          >
            <IconX size={18} stroke={1.75} aria-hidden />
          </Button>
        </div>

        <Tabs
          value={section}
          onValueChange={(value) => setSection(value as SettingsSection)}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <TabsList
            aria-label="Settings sections"
            className="relative z-10 !mt-4 !mb-[0.95rem] !flex !h-auto min-h-0 w-full shrink-0 flex-wrap items-stretch justify-stretch gap-1 overflow-visible rounded-[var(--radius-md)] border border-line bg-[var(--field-bg)] !p-[0.2rem] group-data-horizontal/tabs:!h-auto"
          >
            <TabsTrigger
              value="terminal"
              className={SETTINGS_TAB_TRIGGER_CLASS}
              title="Terminal"
              aria-label="Terminal"
            >
              <IconTerminal2 size={16} stroke={1.75} aria-hidden />
              <span>Terminal</span>
            </TabsTrigger>
            <TabsTrigger
              value="account"
              className={SETTINGS_TAB_TRIGGER_CLASS}
              title="Account"
              aria-label="Account"
            >
              <IconUser size={16} stroke={1.75} aria-hidden />
              <span>Account</span>
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className={SETTINGS_TAB_TRIGGER_CLASS}
              title="Security"
              aria-label="Security"
            >
              <IconShieldLock size={16} stroke={1.75} aria-hidden />
              <span>Security</span>
            </TabsTrigger>
            <TabsTrigger
              value="about"
              className={SETTINGS_TAB_TRIGGER_CLASS}
              title="About"
              aria-label="About"
            >
              <IconInfoCircle size={16} stroke={1.75} aria-hidden />
              <span>About</span>
            </TabsTrigger>
          </TabsList>

          {section === "terminal" ? (
            <div className="flex min-h-0 flex-1 flex-col gap-[0.85rem] motion-safe:animate-settings-panel-in">
              <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pr-[0.15rem] space-y-[0.85rem] [scrollbar-width:thin]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Label className="text-[0.78rem] font-semibold">
                        Live preview
                        <span className="font-medium text-ink-muted">
                          {" "}
                          · {previewThemeLabel}
                        </span>
                      </Label>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-[0.72rem] text-ink-muted hover:text-ink"
                      disabled={atDefaults}
                      onClick={resetDraftToDefaults}
                    >
                      <IconRefresh size={14} stroke={1.75} aria-hidden />
                      Defaults
                    </Button>
                  </div>
                  <div
                    className="m-0 overflow-hidden rounded-[var(--radius-sm)] border border-line px-[0.85rem] py-2.5 font-mono leading-[1.45] transition-[background-color,color,border-color] duration-150 ease-[var(--ease)]"
                    style={{
                      fontFamily: fontFamilyForId(draft.fontId),
                      fontSize: draft.fontSize,
                      background: previewTheme.background,
                      color: previewTheme.foreground,
                      borderColor: previewTheme.selectionBackground,
                    }}
                    aria-label={`Terminal appearance preview · ${previewThemeLabel}`}
                  >
                    <p className="m-0 truncate">
                      <span style={{ color: previewTheme.green }}>user</span>
                      <span style={{ color: previewTheme.foreground }}>
                        @
                      </span>
                      <span style={{ color: previewTheme.cyan }}>foxinal</span>
                      <span style={{ color: previewTheme.foreground }}>
                        :
                      </span>
                      <span style={{ color: previewTheme.blue }}>~</span>
                      <span style={{ color: previewTheme.foreground }}>
                        ${" "}
                      </span>
                      <span style={{ color: previewTheme.foreground }}>
                        ls{" "}
                      </span>
                      <span style={{ color: previewTheme.yellow }}>src</span>
                    </p>
                    <p className="m-0 truncate">
                      <span style={{ color: previewTheme.blue }}>app/</span>
                      <span style={{ color: previewTheme.foreground }}>
                        {"  "}
                      </span>
                      <span style={{ color: previewTheme.blue }}>
                        components/
                      </span>
                      <span style={{ color: previewTheme.foreground }}>
                        {"  "}
                      </span>
                      <span style={{ color: previewTheme.magenta }}>
                        sftp/
                      </span>
                    </p>
                    <p className="m-0 truncate">
                      <span style={{ color: previewTheme.green }}>user</span>
                      <span style={{ color: previewTheme.foreground }}>
                        @
                      </span>
                      <span style={{ color: previewTheme.cyan }}>foxinal</span>
                      <span style={{ color: previewTheme.foreground }}>
                        :
                      </span>
                      <span style={{ color: previewTheme.blue }}>~</span>
                      <span style={{ color: previewTheme.foreground }}>
                        ${" "}
                      </span>
                      <span style={{ color: previewTheme.red }}>
                        error:{" "}
                      </span>
                      <span style={{ color: previewTheme.foreground }}>
                        could not compile
                      </span>
                      <span
                        className="ml-0.5 inline-block w-[0.55ch] animate-pulse"
                        style={{ background: previewTheme.cursor }}
                        aria-hidden
                      >
                        &nbsp;
                      </span>
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                  <Field label="Font" htmlFor="term-font">
                    <Select
                      value={draft.fontId}
                      onValueChange={(value) => updateDraft("fontId", value)}
                    >
                      <SelectTrigger
                        id="term-font"
                        className={SELECT_TRIGGER_CLASS}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TERMINAL_FONTS.map((font) => (
                          <SelectItem key={font.id} value={font.id}>
                            {font.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field
                    htmlFor="term-size"
                    label={
                      <>
                        Size{" "}
                        <em className="ml-[0.35rem] not-italic font-bold text-fox">
                          {draft.fontSize}px
                        </em>
                      </>
                    }
                  >
                    <div className="flex h-10 items-center">
                      <Slider
                        id="term-size"
                        min={TERMINAL_FONT_SIZE_MIN}
                        max={TERMINAL_FONT_SIZE_MAX}
                        step={1}
                        value={[draft.fontSize]}
                      onValueChange={(value) =>
                        updateDraft("fontSize", value[0] ?? draft.fontSize)
                      }
                        className="py-1"
                      />
                    </div>
                  </Field>
                </div>

                <Field
                  htmlFor="term-scrollback"
                  error={termErrors.scrollback}
                  label="Scrollback lines"
                  helpTitle="Scrollback buffer"
                  help={
                    <>
                      <p>
                        How many lines to keep above the visible terminal so you
                        can scroll up through history. Higher values use more
                        memory.
                      </p>
                      <p>
                        Set to <strong>0</strong> for the maximum buffer (
                        {TERMINAL_SCROLLBACK_INPUT_MAX.toLocaleString()} lines).
                      </p>
                    </>
                  }
                >
                  <Input
                    id="term-scrollback"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={TERMINAL_SCROLLBACK_INPUT_MAX}
                    step={1000}
                    value={finiteValue(draft.scrollback)}
                    onChange={(e) =>
                      updateDraft("scrollback", intOrNaN(e.target.value))
                    }
                    className="h-10"
                    {...fieldControlProps("term-scrollback", termErrors.scrollback)}
                  />
                </Field>

                <div className="flex flex-col gap-1.5">
                  <Label
                    id="term-theme-label"
                    className="text-[0.78rem] font-semibold"
                  >
                    Theme
                  </Label>
                  <Popover open={themeMenuOpen} onOpenChange={setThemeMenuOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        id="term-theme"
                        aria-labelledby="term-theme-label"
                        aria-haspopup="listbox"
                        aria-expanded={themeMenuOpen}
                        className={cn(
                          "h-auto w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] border-line bg-[var(--field-bg)] p-2 text-left shadow-none",
                          "hover:bg-[var(--field-bg-hover)]",
                        )}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-2.5">
                          <ThemeSwatchPreview
                            swatch={previewTheme}
                            className="w-[5.5rem] shrink-0"
                          />
                          <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
                            <span className="truncate text-[0.8rem] font-bold text-ink">
                              {previewThemeLabel}
                            </span>
                            <span className="truncate text-[0.7rem] font-medium text-ink-muted">
                              {TERMINAL_THEMES.find(
                                (theme) => theme.id === draft.theme,
                              )?.blurb ?? ""}
                            </span>
                          </span>
                        </span>
                        <IconChevronDown
                          size={16}
                          stroke={1.75}
                          className={cn(
                            "size-4 shrink-0 self-center text-ink-muted transition-transform",
                            themeMenuOpen && "rotate-180",
                          )}
                          aria-hidden
                        />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={6}
                      collisionPadding={12}
                      onWheel={(e) => e.stopPropagation()}
                      className="pointer-events-auto flex w-[var(--radix-popover-trigger-width)] max-h-[min(22rem,var(--radix-popover-content-available-height))] flex-col overflow-hidden p-0"
                      role="listbox"
                      aria-labelledby="term-theme-label"
                    >
                      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:thin]">
                        <div className="flex flex-col gap-1">
                          {TERMINAL_THEMES.map((theme) => {
                            const swatch = resolveTerminalTheme(
                              theme.id,
                              appTheme,
                            );
                            const selected = draft.theme === theme.id;
                            return (
                              <Button
                                key={theme.id}
                                type="button"
                                variant="ghost"
                                role="option"
                                aria-selected={selected}
                                className={cn(
                                  "h-auto flex-col items-stretch gap-2 whitespace-normal rounded-[var(--radius-sm)] p-2 text-left shadow-none",
                                  "hover:bg-[var(--field-bg-hover)]",
                                  selected &&
                                    "bg-[color-mix(in_srgb,var(--fox)_8%,var(--field-bg))] ring-[2px] ring-[var(--ring)]",
                                )}
                                onClick={() => {
                                  updateDraft(
                                    "theme",
                                    theme.id as TerminalThemeId,
                                  );
                                  setThemeMenuOpen(false);
                                }}
                              >
                                <ThemeSwatchPreview swatch={swatch} />
                                <span className="flex min-w-0 items-start justify-between gap-2 px-0.5">
                                  <span className="flex min-w-0 flex-col gap-0.5">
                                    <span className="truncate text-[0.8rem] font-bold text-ink">
                                      {theme.label}
                                    </span>
                                    <span className="truncate text-[0.7rem] font-medium text-ink-muted">
                                      {theme.blurb}
                                    </span>
                                  </span>
                                  {selected ? (
                                    <IconCheck
                                      size={16}
                                      stroke={1.75}
                                      className="mt-0.5 shrink-0 text-fox"
                                      aria-hidden
                                    />
                                  ) : null}
                                </span>
                              </Button>
                            );
                          })}
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] px-3 py-2">
                  <label
                    htmlFor="host-health-switch"
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <span className="block text-[0.78rem] font-semibold text-ink">
                      Host Health Snapshot
                    </span>
                    <span className="block text-[0.71rem] text-ink-muted">
                      Show live CPU, RAM, disk, and uptime in terminal headers
                    </span>
                  </label>
                  <Switch
                    id="host-health-switch"
                    checked={isHostHealthEnabled(draft)}
                    onCheckedChange={(checked) =>
                      updateDraft("hostHealthEnabled", checked)
                    }
                    aria-label="Enable Host Health Snapshot"
                  />
                </div>

                <div className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="ssh-keepalive-switch"
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <span className="block text-[0.78rem] font-semibold text-ink">
                        SSH keep-alive
                      </span>
                      <span className="block text-[0.71rem] text-ink-muted">
                        Probe idle sessions so NAT timeouts don’t drop them
                        silently
                      </span>
                    </label>
                    <Switch
                      id="ssh-keepalive-switch"
                      checked={connDraft.serverAliveInterval !== 0}
                      onCheckedChange={(checked) =>
                        updateConnDraft(
                          "serverAliveInterval",
                          checked
                            ? connDraft.serverAliveInterval !== 0
                              ? connDraft.serverAliveInterval
                              : DEFAULT_CONNECTION_PREFS.serverAliveInterval
                            : 0,
                        )
                      }
                      aria-label="Enable SSH keep-alive"
                    />
                  </div>
                  <div
                    className={cn(
                      "grid gap-3 sm:grid-cols-2",
                      connDraft.serverAliveInterval === 0 && "opacity-60",
                    )}
                  >
                    <Field
                      label="Interval (seconds)"
                      htmlFor="ssh-alive-interval"
                      error={termErrors.aliveInterval}
                      helpTitle="Keep-alive interval"
                      help={
                        <p>
                          How often Foxinal sends an SSH keep-alive probe while
                          the session is idle. Shorter intervals detect dead
                          connections sooner.
                        </p>
                      }
                    >
                      <Input
                        id="ssh-alive-interval"
                        type="number"
                        min={1}
                        max={SERVER_ALIVE_INTERVAL_MAX}
                        disabled={connDraft.serverAliveInterval === 0}
                        value={
                          connDraft.serverAliveInterval === 0
                            ? DEFAULT_CONNECTION_PREFS.serverAliveInterval
                            : finiteValue(connDraft.serverAliveInterval)
                        }
                        onChange={(e) =>
                          updateConnDraft(
                            "serverAliveInterval",
                            intOrNaN(e.target.value),
                          )
                        }
                        {...fieldControlProps(
                          "ssh-alive-interval",
                          termErrors.aliveInterval,
                        )}
                      />
                    </Field>
                    <Field
                      label="Max missed probes"
                      htmlFor="ssh-alive-count"
                      error={termErrors.aliveCount}
                      helpTitle="Missed probes"
                      help={
                        <p>
                          How many unanswered keep-alive probes before the
                          session is treated as dropped. Total wait is roughly
                          interval × this count.
                        </p>
                      }
                    >
                      <Input
                        id="ssh-alive-count"
                        type="number"
                        min={1}
                        max={SERVER_ALIVE_COUNT_MAX}
                        disabled={connDraft.serverAliveInterval === 0}
                        value={finiteValue(connDraft.serverAliveCountMax)}
                        onChange={(e) =>
                          updateConnDraft(
                            "serverAliveCountMax",
                            intOrNaN(e.target.value),
                          )
                        }
                        {...fieldControlProps(
                          "ssh-alive-count",
                          termErrors.aliveCount,
                        )}
                      />
                    </Field>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="tcp-keepalive-switch"
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <span className="block text-[0.78rem] font-semibold text-ink">
                        TCP keep-alive
                      </span>
                      <span className="block text-[0.71rem] text-ink-muted">
                        Send low-level probes on the network connection
                      </span>
                    </label>
                    <Switch
                      id="tcp-keepalive-switch"
                      checked={connDraft.tcpKeepAlive}
                      onCheckedChange={(checked) =>
                        updateConnDraft("tcpKeepAlive", checked)
                      }
                      aria-label="Enable TCP keep-alive"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="auto-reconnect-switch"
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <span className="block text-[0.78rem] font-semibold text-ink">
                        Auto-reconnect
                      </span>
                      <span className="block text-[0.71rem] text-ink-muted">
                        After a ready SSH session drops, retry with backoff
                      </span>
                    </label>
                    <Switch
                      id="auto-reconnect-switch"
                      checked={connDraft.autoReconnect}
                      onCheckedChange={(checked) =>
                        updateConnDraft("autoReconnect", checked)
                      }
                      aria-label="Enable auto-reconnect"
                    />
                  </div>
                  <div
                    className={cn(
                      "grid gap-3 sm:grid-cols-2",
                      !connDraft.autoReconnect && "opacity-60",
                    )}
                  >
                    <Field
                      label="Max attempts"
                      htmlFor="auto-reconnect-attempts"
                      error={termErrors.reconnectAttempts}
                      helpTitle="Reconnect attempts"
                      help={
                        <p>
                          How many times to retry after a ready SSH session
                          drops. Auth failures and deliberate disconnects are
                          not retried.
                        </p>
                      }
                    >
                      <Input
                        id="auto-reconnect-attempts"
                        type="number"
                        min={1}
                        max={AUTO_RECONNECT_ATTEMPTS_MAX}
                        disabled={!connDraft.autoReconnect}
                        value={finiteValue(connDraft.autoReconnectMaxAttempts)}
                        onChange={(e) =>
                          updateConnDraft(
                            "autoReconnectMaxAttempts",
                            intOrNaN(e.target.value),
                          )
                        }
                        {...fieldControlProps(
                          "auto-reconnect-attempts",
                          termErrors.reconnectAttempts,
                        )}
                      />
                    </Field>
                    <Field
                      label="Base delay (seconds)"
                      htmlFor="auto-reconnect-delay"
                      error={termErrors.reconnectDelay}
                      helpTitle="Reconnect delay"
                      help={
                        <p>
                          Wait before the first retry. Later attempts use
                          exponential backoff from this base delay.
                        </p>
                      }
                    >
                      <Input
                        id="auto-reconnect-delay"
                        type="number"
                        min={0.25}
                        max={30}
                        step={0.25}
                        disabled={!connDraft.autoReconnect}
                        value={
                          Number.isFinite(connDraft.autoReconnectBaseDelayMs)
                            ? Math.round(
                                (connDraft.autoReconnectBaseDelayMs / 1000) * 100,
                              ) / 100
                            : ""
                        }
                        onChange={(e) => {
                          const seconds = intOrNaN(e.target.value);
                          updateConnDraft(
                            "autoReconnectBaseDelayMs",
                            Number.isFinite(seconds)
                              ? Math.round(seconds * 1000)
                              : Number.NaN,
                          );
                        }}
                        {...fieldControlProps(
                          "auto-reconnect-delay",
                          termErrors.reconnectDelay,
                        )}
                      />
                    </Field>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-3">
                  <label htmlFor="restore-session-switch" className="min-w-0 flex-1 cursor-pointer">
                    <span className="block text-[0.78rem] font-semibold text-ink">
                      Restore last session
                    </span>
                    <span className="block text-[0.71rem] text-ink-muted">
                      Reopen previous tabs, splits, and SFTP panes on launch
                    </span>
                  </label>
                  <Switch
                    id="restore-session-switch"
                    checked={connDraft.restoreLastSession}
                    onCheckedChange={(checked) =>
                      updateConnDraft("restoreLastSession", checked)
                    }
                    aria-label="Restore last session"
                  />
                </div>

                <OutputRulesSection />
              </div>
            </div>
          ) : (
            <div
              className={cn(
                "min-h-0 flex-1 overflow-x-hidden overflow-y-auto pr-[0.15rem] [scrollbar-width:thin]",
                bodyHeight !== undefined &&
                  "motion-safe:transition-[height] motion-safe:duration-300 motion-safe:ease-[var(--ease)]",
              )}
              style={
                bodyHeight !== undefined
                  ? { height: `min(${bodyHeight}px, 100%)` }
                  : undefined
              }
            >
              <div ref={bodyInnerRef} className="block">
              <TabsContent value="account" className={SETTINGS_SECTION_CLASS}>
                <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-line bg-[var(--field-bg)] p-[0.85rem]">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-fox/12 text-fox"
                    aria-hidden
                  >
                    <IconLock size={18} stroke={1.75} />
                  </span>
                  <div>
                    <p className="m-0 font-bold tracking-tight text-ink">
                      Local mode
                    </p>
                    <p className="mt-[0.2rem] mb-0 text-[0.8125rem] leading-snug text-ink-muted">
                      Data stays on this device. Server sync is not enabled yet.
                    </p>
                  </div>
                </div>
                <p className="m-0 text-[0.78rem] leading-[1.45] text-ink-muted">
                  Account sync and profile options will show up here in a later
                  release. Use the Security tab for master password and lock
                  behavior.
                </p>
              </TabsContent>

              <TabsContent value="security" className={SETTINGS_SECTION_CLASS}>
                <div className="flex items-start gap-3">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--leaf)_12%,transparent)] text-[var(--leaf)]"
                    aria-hidden
                  >
                    <IconShieldLock size={18} stroke={1.75} />
                  </span>
                  <div>
                    <h3
                      id="security-heading"
                      className="m-0 text-[0.95rem] font-bold tracking-tight text-ink"
                    >
                      Master password
                    </h3>
                    <p className="mt-[0.2rem] mb-0 text-[0.8125rem] leading-snug text-ink-muted">
                      {securityOn
                        ? "Encrypts your inventory and unlocks Foxinal on this device."
                        : "Optional. Encrypt inventory and require unlock on launch."}
                    </p>
                  </div>
                </div>

                <form
                  className="flex flex-col gap-4"
                  onSubmit={handleSetMasterPassword}
                  noValidate
                >
                  {securityOn ? (
                    <Field
                      label="Current master password"
                      htmlFor="mp-current"
                      error={securityErrors.current}
                    >
                      <SecretInput
                        id="mp-current"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => {
                          setCurrentPassword(e.target.value);
                          if (securityErrors.current) {
                            setSecurityErrors((prev) => ({
                              ...prev,
                              current: undefined,
                            }));
                          }
                        }}
                        disabled={securityBusy}
                        {...fieldControlProps("mp-current", securityErrors.current)}
                      />
                    </Field>
                  ) : null}

                  <Field
                    label={securityOn ? "New master password" : "Master password"}
                    htmlFor="mp-new"
                    error={securityErrors.next}
                    hint={`At least ${MASTER_PASSWORD_MIN_LENGTH} characters.`}
                    helpTitle="Master password"
                    help={
                      <p>
                        Encrypts your host inventory and identities on this
                        device. Foxinal never sends it to a server — unlock stays
                        local.
                      </p>
                    }
                  >
                    <SecretInput
                      id="mp-new"
                      autoComplete="new-password"
                      value={nextPassword}
                      onChange={(e) => {
                        setNextPassword(e.target.value);
                        if (securityErrors.next) {
                          setSecurityErrors((prev) => ({
                            ...prev,
                            next: undefined,
                          }));
                        }
                      }}
                      disabled={securityBusy}
                      {...fieldControlProps("mp-new", securityErrors.next, {
                        hint: true,
                      })}
                    />
                  </Field>

                  <Field
                    label="Confirm master password"
                    htmlFor="mp-confirm"
                    error={securityErrors.confirm}
                  >
                    <SecretInput
                      id="mp-confirm"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (securityErrors.confirm) {
                          setSecurityErrors((prev) => ({
                            ...prev,
                            confirm: undefined,
                          }));
                        }
                      }}

                      disabled={securityBusy}
                      {...fieldControlProps("mp-confirm", securityErrors.confirm)}
                    />
                  </Field>

                  <div className="flex flex-wrap gap-[0.45rem]">
                    <Button type="submit" disabled={securityBusy}>
                      <IconCheck size={16} stroke={1.75} aria-hidden />
                      <span>
                        {securityBusy
                          ? "Saving…"
                          : securityOn
                            ? "Update password"
                            : "Set master password"}
                      </span>
                    </Button>
                  </div>
                </form>

                <div
                  className={cn(
                    "flex flex-col gap-3 rounded-[var(--radius-md)] border border-line bg-field/50 p-3",
                    !securityOn && "opacity-60",
                  )}
                >
                  <div>
                    <p className="m-0 text-[0.85rem] font-bold tracking-tight text-ink">
                      Lock behavior
                    </p>
                    <p className="mt-[0.2rem] mb-0 text-[0.8125rem] leading-snug text-ink-muted">
                      {securityOn
                        ? "Choose when Foxinal should lock and require your master password again."
                        : "Available after you set a master password."}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="auto-lock-enabled"
                      className={cn(
                        "min-w-0 flex-1",
                        securityOn ? "cursor-pointer" : "cursor-default",
                      )}
                    >
                      <span className="block text-[0.78rem] font-semibold text-ink">
                        Auto-lock after inactivity
                      </span>
                      <span className="block text-[0.71rem] text-ink-muted">
                        Lock automatically when you’re idle
                      </span>
                    </label>
                    <Switch
                      id="auto-lock-enabled"
                      checked={securityPrefs.autoLockEnabled}
                      disabled={!securityOn}
                      onCheckedChange={(checked) =>
                        updateSecurityPrefs({
                          autoLockEnabled: checked,
                        })
                      }
                    />
                  </div>

                  <Field
                    className={cn(
                      (!securityOn || !securityPrefs.autoLockEnabled) &&
                        "opacity-60",
                    )}
                    label="Idle timeout"
                    htmlFor="auto-lock-minutes"
                    helpTitle="Idle timeout"
                    help={
                      <p>
                        After this much inactivity, Foxinal locks and asks for
                        the master password again before showing inventory or
                        sessions.
                      </p>
                    }
                  >
                    <Select
                      value={String(securityPrefs.autoLockMinutes)}
                      onValueChange={(value) =>
                        updateSecurityPrefs({
                          autoLockMinutes: Number(value),
                        })
                      }
                      disabled={!securityOn || !securityPrefs.autoLockEnabled}
                    >
                      <SelectTrigger
                        id="auto-lock-minutes"
                        className={SELECT_TRIGGER_CLASS}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {AUTO_LOCK_MINUTE_OPTIONS.map((minutes) => (
                          <SelectItem key={minutes} value={String(minutes)}>
                            {minutes} minute{minutes === 1 ? "" : "s"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="lock-on-blur"
                      className={cn(
                        "min-w-0 flex-1",
                        securityOn ? "cursor-pointer" : "cursor-default",
                      )}
                    >
                      <span className="block text-[0.78rem] font-semibold text-ink">
                        Lock when app is hidden
                      </span>
                      <span className="block text-[0.71rem] text-ink-muted">
                        Require unlock after Foxinal leaves the foreground
                      </span>
                    </label>
                    <Switch
                      id="lock-on-blur"
                      checked={securityPrefs.lockOnBlurEnabled}
                      disabled={!securityOn}
                      onCheckedChange={(checked) =>
                        updateSecurityPrefs({
                          lockOnBlurEnabled: checked,
                        })
                      }
                    />
                  </div>
                </div>

                {securityOn ? (
                  <form
                    className="flex flex-col gap-4 border-t border-line pt-3"
                    onSubmit={(e) => void handleRemoveMasterPassword(e)}
                    noValidate
                  >
                    <p className="m-0 text-[0.8125rem] leading-snug text-ink-muted">
                      Removing the master password decrypts inventory to
                      plaintext and opens Foxinal unlocked.
                    </p>
                    <Field
                      label="Confirm master password"
                      htmlFor="mp-remove"
                      error={securityErrors.remove}
                    >
                      <SecretInput
                        id="mp-remove"
                        autoComplete="current-password"
                        value={removePassword}
                        onChange={(e) => {
                          setRemovePassword(e.target.value);
                          if (securityErrors.remove) {
                            setSecurityErrors((prev) => ({
                              ...prev,
                              remove: undefined,
                            }));
                          }
                        }}
                        disabled={securityBusy}
                        {...fieldControlProps("mp-remove", securityErrors.remove)}
                      />
                    </Field>
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={securityBusy}
                    >
                      <span>
                        {securityBusy ? "Removing…" : "Remove master password"}
                      </span>
                    </Button>
                  </form>
                ) : null}

                <KnownHostsSection
                  active={section === "security"}
                  inventoryItems={inventoryItems}
                />
              </TabsContent>

              <TabsContent
                value="about"
                className={cn(
                  SETTINGS_SECTION_CLASS,
                  "items-center px-2 py-6 text-center",
                )}
              >
                <p className="m-0 font-(family-name:--font-brand) text-2xl font-bold tracking-tight text-ink">
                  {APP_NAME}
                </p>
                <p className="mt-[0.35rem] mb-0 text-[0.95rem] font-semibold text-fox">
                  v{APP_VERSION}
                </p>
                <p className="m-0 text-[0.78rem] leading-[1.45] text-ink-muted">
                  Manage local terminals and SSH hosts in one place.
                </p>

                <div className="mt-5 flex w-full max-w-72 flex-col items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 w-full"
                    disabled={updateBusy}
                    onClick={() => void handleCheckForUpdates()}
                  >
                    <IconRefresh size={16} stroke={1.75} aria-hidden />
                    <span>
                      {updateBusy ? "Checking…" : "Check for updates"}
                    </span>
                  </Button>

                  {updateResult?.status === "up-to-date" ? (
                    <p className="m-0 text-[0.78rem] font-semibold text-ink-muted">
                      You’re up to date.
                    </p>
                  ) : null}

                  {updateResult?.status === "available" ? (
                    <div className="flex w-full flex-col items-center gap-2">
                      <p className="m-0 text-[0.78rem] font-semibold text-ink">
                        v{updateResult.latest.version} is available
                        {updateResult.skipped ? " (skipped)" : ""}.
                      </p>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            void openReleasePage(
                              updateResult.latest.htmlUrl,
                            ).catch(() => {
                              toast.error("Could not open the release page.");
                            });
                          }}
                        >
                          <IconDownload size={16} stroke={1.75} aria-hidden />
                          <span>Open release</span>
                        </Button>
                        {!updateResult.skipped ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              skipVersion(updateResult.latest.version);
                              setUpdateResult({
                                ...updateResult,
                                skipped: true,
                              });
                              toast.message(
                                `Skipped v${updateResult.latest.version}`,
                              );
                            }}
                          >
                            Skip this version
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {updateResult?.status === "error" ? (
                    <p className="m-0 text-[0.78rem] font-semibold text-destructive">
                      {updateResult.error}
                    </p>
                  ) : null}
                </div>
              </TabsContent>
            </div>
          </div>
          )}
        </Tabs>

        {section === "terminal" || dirty ? (
          <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border-t border-line pt-3">
            <p
              className={cn(
                "m-0 min-w-0 text-[0.72rem] text-ink-muted transition-opacity",
                dirty ? "opacity-100" : "opacity-0",
              )}
              aria-live="polite"
            >
              Unsaved changes
              {dirty && section !== "terminal" ? " · Terminal" : ""}
            </p>
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (dirty) {
                    discardTerminalDraft();
                    if (section !== "terminal") return;
                  } else {
                    onClose();
                  }
                }}
              >
                {dirty ? "Cancel" : "Close"}
              </Button>
              <Button
                type="button"
                disabled={!dirty}
                onClick={applyTerminal}
              >
                <span>Save</span>
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
