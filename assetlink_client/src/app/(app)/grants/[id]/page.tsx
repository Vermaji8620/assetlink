"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { GrantDetailPage } from "@/features/grants/GrantDetailPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><GrantDetailPage /></Suspense>; }
