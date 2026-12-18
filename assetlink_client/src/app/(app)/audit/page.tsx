"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { AuditPage } from "@/features/audit/AuditPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><AuditPage /></Suspense>; }
