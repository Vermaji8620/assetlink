"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { SettingsPage } from "@/features/settings/SettingsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><SettingsPage /></Suspense>; }
