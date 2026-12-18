"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { GrantsPage } from "@/features/grants/GrantsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><GrantsPage /></Suspense>; }
