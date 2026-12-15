"use client";
import { Suspense } from "react";
import { DepreciationPage } from "@/features/depreciation/DepreciationPage";
export default function Page() { return <Suspense fallback={null}><DepreciationPage /></Suspense>; }
