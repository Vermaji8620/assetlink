"use client";
import { Suspense } from "react";
import { InfrastructurePage } from "@/features/infrastructure/InfrastructurePage";
export default function Page() { return <Suspense fallback={null}><InfrastructurePage /></Suspense>; }
