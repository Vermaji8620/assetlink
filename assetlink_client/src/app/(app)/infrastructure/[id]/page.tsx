"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { InfrastructureDetailPage } from "@/features/infrastructure/InfrastructureDetailPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><InfrastructureDetailPage /></Suspense>; }
