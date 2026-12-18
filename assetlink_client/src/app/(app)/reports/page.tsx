"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { ReportsPage } from "@/features/reports/ReportsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><ReportsPage /></Suspense>; }
