"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { AssetFormPage } from "@/features/assets/AssetFormPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><AssetFormPage /></Suspense>; }
