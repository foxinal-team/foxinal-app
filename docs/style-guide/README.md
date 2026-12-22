# Foxinal Frontend Style Guide

Aligned with [`next-style-guide`](https://github.com/alidanial7/next-style-guide) and adapted for **Next.js 16 Static Export (`output: "export"`) + Tauri v2**.

## Key Conventions

1. **App Router (Static Export)**:
   - `src/app/layout.tsx` owns `<html>`, `<body>`, `<main id="root">`, global fonts, theme-init script, and `<Toaster />`.
   - `src/app/page.tsx` is a thin client entry loading `FoxinalApp` with `dynamic(..., { ssr: false })`.
   - Never nest `<main>` inside components.

2. **Folder-per-Component (`<name>/index.tsx`)**:
   - Shared components live in `src/components/<kebab-name>/index.tsx` with named exports (`export function ComponentName()`).
   - Private subcomponents live in `<parent>/_components/<child-name>/index.tsx`.
   - Route/app-shell-only components live in `src/app/_components/<name>/index.tsx`.
   - shadcn/Radix primitives remain flat in `src/components/ui/*`.

3. **Reuse Before Redesign**:
   - Always check `src/components/ui/` and `src/components/` before creating new UI primitives or cards.
   - Extend existing components with props/variants rather than duplicating markup.
   - Form fields use `Field` / `FieldGroup` from `src/components/ui/field.tsx`; validation errors render under the control.

4. **Client-Side Tauri Safety**:
   - Interactive components declare `"use client";`.
   - Any code imported during static prerendering must guard `typeof window === "undefined"` / `typeof document === "undefined"`.
