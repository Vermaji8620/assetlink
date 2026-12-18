"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><DashboardPage /></Suspense>; }
