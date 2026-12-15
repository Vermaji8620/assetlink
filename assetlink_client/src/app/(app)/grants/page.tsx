"use client";
import { Suspense } from "react";
import { GrantsPage } from "@/features/grants/GrantsPage";
export default function Page() { return <Suspense fallback={null}><GrantsPage /></Suspense>; }
