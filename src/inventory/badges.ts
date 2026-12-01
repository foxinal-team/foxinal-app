export type DetectedOsBadge =
  | "ubuntu"
  | "debian"
  | "alpine"
  | "arch"
  | "fedora"
  | "rhel"
  | "macos"
  | "windows"
  | "linux";

export type HostOsBadge = "auto" | DetectedOsBadge;

export type DetectedCloudBadge =
  | "aws"
  | "gcp"
  | "azure"
  | "digitalocean"
  | "hetzner"
  | "proxmox"
  | "docker"
  | "baremetal";

export type HostCloudBadge = "auto" | "none" | DetectedCloudBadge;

export type BadgeMeta = {
  label: string;
  shortLabel: string;
  accentClass: string;
  pillClass: string;
};

export const OS_BADGE_META: Record<DetectedOsBadge, BadgeMeta> = {
  ubuntu: {
    label: "Ubuntu",
    shortLabel: "Ubuntu",
    accentClass: "text-orange-400",
    pillClass: "border-orange-500/25 bg-orange-500/10 text-orange-400",
  },
  debian: {
    label: "Debian",
    shortLabel: "Debian",
    accentClass: "text-rose-400",
    pillClass: "border-rose-500/25 bg-rose-500/10 text-rose-400",
  },
  alpine: {
    label: "Alpine",
    shortLabel: "Alpine",
    accentClass: "text-sky-400",
    pillClass: "border-sky-500/25 bg-sky-500/10 text-sky-400",
  },
  arch: {
    label: "Arch Linux",
    shortLabel: "Arch",
    accentClass: "text-cyan-400",
    pillClass: "border-cyan-500/25 bg-cyan-500/10 text-cyan-400",
  },
  fedora: {
    label: "Fedora",
    shortLabel: "Fedora",
    accentClass: "text-blue-400",
    pillClass: "border-blue-500/25 bg-blue-500/10 text-blue-400",
  },
  rhel: {
    label: "RHEL / Rocky / Alma",
    shortLabel: "RHEL",
    accentClass: "text-red-400",
    pillClass: "border-red-500/25 bg-red-500/10 text-red-400",
  },
  macos: {
    label: "macOS",
    shortLabel: "macOS",
    accentClass: "text-zinc-300",
    pillClass: "border-zinc-500/25 bg-zinc-500/10 text-zinc-300",
  },
  windows: {
    label: "Windows",
    shortLabel: "Win",
    accentClass: "text-sky-400",
    pillClass: "border-sky-500/25 bg-sky-500/10 text-sky-400",
  },
  linux: {
    label: "Linux",
    shortLabel: "Linux",
    accentClass: "text-amber-400",
    pillClass: "border-amber-500/25 bg-amber-500/10 text-amber-400",
  },
};

export const CLOUD_BADGE_META: Record<DetectedCloudBadge, BadgeMeta> = {
  aws: {
    label: "AWS",
    shortLabel: "AWS",
    accentClass: "text-amber-400",
    pillClass: "border-amber-500/25 bg-amber-500/10 text-amber-400",
  },
  gcp: {
    label: "Google Cloud",
    shortLabel: "GCP",
    accentClass: "text-blue-400",
    pillClass: "border-blue-500/25 bg-blue-500/10 text-blue-400",
  },
  azure: {
    label: "Azure",
    shortLabel: "Azure",
    accentClass: "text-sky-400",
    pillClass: "border-sky-500/25 bg-sky-500/10 text-sky-400",
  },
  digitalocean: {
    label: "DigitalOcean",
    shortLabel: "DO",
    accentClass: "text-blue-400",
    pillClass: "border-blue-500/25 bg-blue-500/10 text-blue-400",
  },
  hetzner: {
    label: "Hetzner",
    shortLabel: "Hetzner",
    accentClass: "text-red-400",
    pillClass: "border-red-500/25 bg-red-500/10 text-red-400",
  },
  proxmox: {
    label: "Proxmox / VM",
    shortLabel: "Proxmox",
    accentClass: "text-orange-400",
    pillClass: "border-orange-500/25 bg-orange-500/10 text-orange-400",
  },
  docker: {
    label: "Docker",
    shortLabel: "Docker",
    accentClass: "text-cyan-400",
    pillClass: "border-cyan-500/25 bg-cyan-500/10 text-cyan-400",
  },
  baremetal: {
    label: "Bare Metal",
    shortLabel: "Metal",
    accentClass: "text-emerald-400",
    pillClass: "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
  },
};

export function detectOsBadgeFromLabel(
  osLabel: string | null | undefined,
): DetectedOsBadge | null {
  if (!osLabel) return null;
  const s = osLabel.toLowerCase();
  if (s.includes("ubuntu")) return "ubuntu";
  if (s.includes("debian")) return "debian";
  if (s.includes("alpine")) return "alpine";
  if (s.includes("arch")) return "arch";
  if (s.includes("fedora")) return "fedora";
  if (
    s.includes("rocky") ||
    s.includes("alma") ||
    s.includes("centos") ||
    s.includes("red hat") ||
    s.includes("rhel")
  ) {
    return "rhel";
  }
  if (s.includes("darwin") || s.includes("macos") || s.includes("mac os")) {
    return "macos";
  }
  if (s.includes("windows") || s.includes("mingw") || s.includes("cygwin")) {
    return "windows";
  }
  if (s.includes("linux")) return "linux";
  return null;
}

export function detectCloudBadgeFromHint(
  cloudHint: string | null | undefined,
): DetectedCloudBadge | null {
  if (!cloudHint) return null;
  const s = cloudHint.toLowerCase();
  if (s.includes("__docker__")) return "docker";
  if (s.includes("amazon") || s.includes("ec2")) return "aws";
  if (s.includes("google")) return "gcp";
  if (s.includes("microsoft") || s.includes("azure")) return "azure";
  if (s.includes("digitalocean")) return "digitalocean";
  if (s.includes("hetzner")) return "hetzner";
  if (s.includes("proxmox") || s.includes("qemu")) return "proxmox";
  return null;
}

export type HostBadgeCarrier = {
  osBadge?: HostOsBadge;
  cloudBadge?: HostCloudBadge;
  detectedOs?: DetectedOsBadge;
  detectedCloud?: DetectedCloudBadge;
};

export function resolveHostOsBadge(
  host: HostBadgeCarrier | null | undefined,
): DetectedOsBadge | null {
  if (!host) return null;
  if (host.osBadge && host.osBadge !== "auto") return host.osBadge;
  return host.detectedOs ?? null;
}

export function resolveHostCloudBadge(
  host: HostBadgeCarrier | null | undefined,
): DetectedCloudBadge | null {
  if (!host) return null;
  if (host.cloudBadge === "none") return null;
  if (host.cloudBadge && host.cloudBadge !== "auto") return host.cloudBadge;
  return host.detectedCloud ?? null;
}

export function badgeSearchKeywords(host: HostBadgeCarrier): string {
  const os = resolveHostOsBadge(host);
  const cloud = resolveHostCloudBadge(host);
  const parts: string[] = [];
  if (os) {
    parts.push(os, OS_BADGE_META[os].label, OS_BADGE_META[os].shortLabel);
  }
  if (cloud) {
    parts.push(
      cloud,
      CLOUD_BADGE_META[cloud].label,
      CLOUD_BADGE_META[cloud].shortLabel,
    );
  }
  return parts.join(" ").toLowerCase();
}
