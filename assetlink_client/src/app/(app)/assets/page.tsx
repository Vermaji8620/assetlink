"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { AssetRegisterPage } from "@/features/assets/AssetRegisterPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><AssetRegisterPage /></Suspense>; }
