import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { TerminalSession } from "@/lib/sessions";
import { fsHomeDir, sftpConnect, sftpDisconnect } from "@/sftp/api";
import type { FsEntry, PaneConnection } from "@/sftp/types";

function basenameOf(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const idx = trimmed.lastIndexOf("/");
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

function resolvePathWithHome(rawPath: string, homeDir: string): string {
  const cleanHome = homeDir.replace(/\/+$/, "") || "/";
  if (rawPath === "~") return cleanHome;
  if (rawPath.startsWith("~/")) {
    return `${cleanHome}/${rawPath.slice(2)}`;
  }
  if (rawPath.startsWith("/")) {
    return rawPath;
  }
  const rel = rawPath.replace(/^\.\//, "");
  return `${cleanHome}/${rel}`;
}

function buildEntry(resolvedPath: string): FsEntry {
  const name = basenameOf(resolvedPath) || resolvedPath;
  return {
    name,
    path: resolvedPath,
    kind: "file",
    size: 0,
    modified: null,
    hidden: name.startsWith("."),
  };
}

export function useTerminalFileEditor() {
  const [editorEntry, setEditorEntry] = useState<FsEntry | null>(null);
  const [editorConnection, setEditorConnection] =
    useState<PaneConnection | null>(null);
  const remoteSessionIdRef = useRef<string | null>(null);
  const openingRef = useRef(false);

  const disconnectActiveSession = useCallback(() => {
    const sid = remoteSessionIdRef.current;
    remoteSessionIdRef.current = null;
    if (sid) {
      void sftpDisconnect(sid).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnectActiveSession();
    };
  }, [disconnectActiveSession]);

  const closeTerminalFile = useCallback(() => {
    setEditorEntry(null);
    setEditorConnection(null);
    disconnectActiveSession();
  }, [disconnectActiveSession]);

  const openTerminalFile = useCallback(
    async (session: TerminalSession, rawPath: string) => {
      if (openingRef.current) return;
      openingRef.current = true;
      disconnectActiveSession();

      const label = basenameOf(rawPath) || rawPath;

      try {
        if (session.kind === "local") {
          const needsHome = !rawPath.startsWith("/");
          const home = needsHome ? await fsHomeDir() : "";
          const resolved = needsHome
            ? resolvePathWithHome(rawPath, home)
            : rawPath;
          setEditorConnection({ kind: "local" });
          setEditorEntry(buildEntry(resolved));
          return;
        }

        const toastId = toast.loading(`Opening ${label} in SFTP editor…`);
        try {
          const { sessionId, home } = await sftpConnect(session.host, session.jump);
          remoteSessionIdRef.current = sessionId;
          const resolved = rawPath.startsWith("/")
            ? rawPath
            : resolvePathWithHome(rawPath, home);
          toast.dismiss(toastId);
          setEditorConnection({
            kind: "remote",
            hostId: session.host.id,
            hostName: session.host.name,
            sessionId,
          });
          setEditorEntry(buildEntry(resolved));
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : typeof err === "string"
                ? err
                : "Could not connect SFTP to open file.";
          toast.error(msg, { id: toastId });
        }
      } finally {
        openingRef.current = false;
      }
    },
    [disconnectActiveSession],
  );

  return {
    editorEntry,
    editorConnection,
    openTerminalFile,
    closeTerminalFile,
  };
}
