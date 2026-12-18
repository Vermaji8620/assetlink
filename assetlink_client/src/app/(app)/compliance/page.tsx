"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { CompliancePage } from "@/features/compliance/CompliancePage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><CompliancePage /></Suspense>; }
