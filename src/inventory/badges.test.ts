import { describe, expect, it } from "vitest";
import {
  badgeSearchKeywords,
  detectCloudBadgeFromHint,
  detectOsBadgeFromLabel,
  resolveHostCloudBadge,
  resolveHostOsBadge,
} from "./badges";

describe("distro and cloud badge detection", () => {
  it("detects Linux distros, macOS, and Windows from OS labels", () => {
    expect(detectOsBadgeFromLabel("Ubuntu 24.04.1 LTS")).toBe("ubuntu");
    expect(detectOsBadgeFromLabel("Debian GNU/Linux 12 (bookworm)")).toBe("debian");
    expect(detectOsBadgeFromLabel("Alpine Linux v3.20")).toBe("alpine");
    expect(detectOsBadgeFromLabel("Rocky Linux 9.4 (Blue Onyx)")).toBe("rhel");
    expect(detectOsBadgeFromLabel("Darwin 24.1.0")).toBe("macos");
    expect(detectOsBadgeFromLabel("Linux 6.8.0-generic")).toBe("linux");
    expect(detectOsBadgeFromLabel(null)).toBeNull();
  });

  it("detects cloud/virtualization providers from DMI/container hints", () => {
    expect(detectCloudBadgeFromHint("Amazon EC2\nc5.large")).toBe("aws");
    expect(detectCloudBadgeFromHint("Hetzner\nvServer")).toBe("hetzner");
    expect(detectCloudBadgeFromHint("DigitalOcean\nDroplet")).toBe("digitalocean");
    expect(detectCloudBadgeFromHint("Google\nGoogle Compute Engine")).toBe("gcp");
    expect(detectCloudBadgeFromHint("Microsoft Corporation\nVirtual Machine")).toBe(
      "azure",
    );
    expect(detectCloudBadgeFromHint("QEMU\nStandard PC")).toBe("proxmox");
    expect(detectCloudBadgeFromHint("__DOCKER__")).toBe("docker");
    expect(detectCloudBadgeFromHint(null)).toBeNull();
  });

  it("prefers explicit user overrides over auto-detected badges", () => {
    expect(
      resolveHostOsBadge({
        osBadge: "auto",
        detectedOs: "ubuntu",
      }),
    ).toBe("ubuntu");

    expect(
      resolveHostOsBadge({
        osBadge: "debian",
        detectedOs: "ubuntu",
      }),
    ).toBe("debian");

    expect(
      resolveHostCloudBadge({
        cloudBadge: "none",
        detectedCloud: "aws",
      }),
    ).toBeNull();

    expect(
      resolveHostCloudBadge({
        cloudBadge: "hetzner",
        detectedCloud: "aws",
      }),
    ).toBe("hetzner");
  });

  it("builds searchable badge keywords", () => {
    const kw = badgeSearchKeywords({
      detectedOs: "ubuntu",
      cloudBadge: "hetzner",
    });
    expect(kw).toContain("ubuntu");
    expect(kw).toContain("hetzner");
  });
});
