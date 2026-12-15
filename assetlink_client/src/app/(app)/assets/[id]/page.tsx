"use client";
import { Suspense } from "react";
import { AssetDetailsPage } from "@/features/assets/AssetDetailsPage";
export default function Page() { return <Suspense fallback={null}><AssetDetailsPage /></Suspense>; }
