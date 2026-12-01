import {
  IconBrandAlpineJs,
  IconBrandApple,
  IconBrandAws,
  IconBrandAzure,
  IconBrandDebian,
  IconBrandDocker,
  IconBrandGoogle,
  IconBrandRedhat,
  IconBrandUbuntu,
  IconBrandWindows,
  IconCloud,
  IconCpu,
  IconServer,
  IconTerminal2,
} from "@tabler/icons-react";
import {
  CLOUD_BADGE_META,
  OS_BADGE_META,
  resolveHostCloudBadge,
  resolveHostOsBadge,
  type DetectedCloudBadge,
  type DetectedOsBadge,
  type HostBadgeCarrier,
} from "@/inventory/badges";
import { cn } from "@/lib/utils";

type HostOsIconProps = {
  host?: HostBadgeCarrier | null;
  os?: DetectedOsBadge | null;
  size?: number;
  stroke?: number;
  className?: string;
};

export function HostOsIcon({
  host,
  os: explicitOs,
  size = 20,
  stroke = 1.75,
  className,
}: HostOsIconProps) {
  const os = explicitOs ?? resolveHostOsBadge(host);
  const props = { size, stroke, className, "aria-hidden": true as const };

  switch (os) {
    case "ubuntu":
      return <IconBrandUbuntu {...props} className={cn("text-orange-400", className)} />;
    case "debian":
      return <IconBrandDebian {...props} className={cn("text-rose-400", className)} />;
    case "alpine":
      return <IconBrandAlpineJs {...props} className={cn("text-sky-400", className)} />;
    case "rhel":
    case "fedora":
      return <IconBrandRedhat {...props} className={cn("text-red-400", className)} />;
    case "macos":
      return <IconBrandApple {...props} className={cn("text-ink", className)} />;
    case "windows":
      return <IconBrandWindows {...props} className={cn("text-sky-400", className)} />;
    case "arch":
    case "linux":
      return <IconTerminal2 {...props} className={cn("text-amber-400", className)} />;
    default:
      return <IconServer {...props} />;
  }
}

type HostCloudPillProps = {
  host?: HostBadgeCarrier | null;
  cloud?: DetectedCloudBadge | null;
  className?: string;
};

function CloudMiniIcon({ cloud }: { cloud: DetectedCloudBadge }) {
  const props = { size: 11, stroke: 1.85, "aria-hidden": true as const };
  switch (cloud) {
    case "aws":
      return <IconBrandAws {...props} />;
    case "gcp":
      return <IconBrandGoogle {...props} />;
    case "azure":
      return <IconBrandAzure {...props} />;
    case "docker":
      return <IconBrandDocker {...props} />;
    case "baremetal":
      return <IconCpu {...props} />;
    default:
      return <IconCloud {...props} />;
  }
}

export function HostCloudPill({
  host,
  cloud: explicitCloud,
  className,
}: HostCloudPillProps) {
  const cloud = explicitCloud ?? resolveHostCloudBadge(host);
  if (!cloud) return null;
  const meta = CLOUD_BADGE_META[cloud];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[0.65rem] leading-tight font-semibold tracking-tight",
        meta.pillClass,
        className,
      )}
      title={meta.label}
    >
      <CloudMiniIcon cloud={cloud} />
      <span>{meta.shortLabel}</span>
    </span>
  );
}

export function HostOsPill({
  host,
  os: explicitOs,
  className,
}: {
  host?: HostBadgeCarrier | null;
  os?: DetectedOsBadge | null;
  className?: string;
}) {
  const os = explicitOs ?? resolveHostOsBadge(host);
  if (!os) return null;
  const meta = OS_BADGE_META[os];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[0.65rem] leading-tight font-semibold tracking-tight",
        meta.pillClass,
        className,
      )}
      title={meta.label}
    >
      <HostOsIcon os={os} size={11} stroke={1.9} />
      <span>{meta.shortLabel}</span>
    </span>
  );
}
