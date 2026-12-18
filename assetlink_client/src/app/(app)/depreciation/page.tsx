"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { DepreciationPage } from "@/features/depreciation/DepreciationPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><DepreciationPage /></Suspense>; }
