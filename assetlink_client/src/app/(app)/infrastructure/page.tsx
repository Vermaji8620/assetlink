"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { InfrastructurePage } from "@/features/infrastructure/InfrastructurePage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><InfrastructurePage /></Suspense>; }
