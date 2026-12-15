"use client";
import { Suspense } from "react";
import { AssetFormPage } from "@/features/assets/AssetFormPage";
export default function Page() { return <Suspense fallback={null}><AssetFormPage /></Suspense>; }
