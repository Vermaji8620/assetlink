"use client";
import { Suspense } from "react";
import { CompliancePage } from "@/features/compliance/CompliancePage";
export default function Page() { return <Suspense fallback={null}><CompliancePage /></Suspense>; }
