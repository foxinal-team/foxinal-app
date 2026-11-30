"use client";

import dynamic from "next/dynamic";

const FoxinalApp = dynamic(
  () => import("@/app/_components/foxinal-app").then((m) => m.FoxinalApp),
  { ssr: false },
);

export default function HomePage() {
  return <FoxinalApp />;
}
