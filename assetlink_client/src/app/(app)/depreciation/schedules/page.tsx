"use client";
import { Suspense } from "react";
import { SchedulesPage } from "@/features/depreciation/SchedulesPage";
export default function Page() { return <Suspense fallback={null}><SchedulesPage /></Suspense>; }
