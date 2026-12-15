"use client";
import { Suspense } from "react";
import { GrantDetailPage } from "@/features/grants/GrantDetailPage";
export default function Page() { return <Suspense fallback={null}><GrantDetailPage /></Suspense>; }
