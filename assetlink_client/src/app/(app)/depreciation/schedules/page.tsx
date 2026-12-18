"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { SchedulesPage } from "@/features/depreciation/SchedulesPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><SchedulesPage /></Suspense>; }
