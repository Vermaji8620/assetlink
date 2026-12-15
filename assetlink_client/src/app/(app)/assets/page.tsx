"use client";
import { Suspense } from "react";
import { AssetRegisterPage } from "@/features/assets/AssetRegisterPage";
export default function Page() { return <Suspense fallback={null}><AssetRegisterPage /></Suspense>; }
