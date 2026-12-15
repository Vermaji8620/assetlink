"use client";
import { Suspense } from "react";
import { AssetEditPage } from "@/features/assets/AssetFormPage";
export default function Page() { return <Suspense fallback={null}><AssetEditPage /></Suspense>; }
