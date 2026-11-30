import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import { Toaster } from "@/components/ui/sonner";
import "../index.css";

export const metadata: Metadata = {
  title: "foxinal",
  icons: {
    icon: "/foxinal.svg",
  },
};

const themeInitScript = `(() => {
  const stored = localStorage.getItem("foxinal-theme");
  const theme =
    stored === "light" || stored === "dark" || stored === "system"
      ? stored
      : "system";
  document.documentElement.dataset.theme = theme;
  const prefersDark = window.matchMedia(
    "(prefers-color-scheme: dark)",
  ).matches;
  const isDark =
    theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <main id="root" className="h-full">
          {children}
        </main>
        <Toaster />
      </body>
    </html>
  );
}
