"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { AssetDetailsPage } from "@/features/assets/AssetDetailsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><AssetDetailsPage /></Suspense>; }
