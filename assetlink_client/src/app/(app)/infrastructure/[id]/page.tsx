"use client";
import { Suspense } from "react";
import { InfrastructureDetailPage } from "@/features/infrastructure/InfrastructureDetailPage";
export default function Page() { return <Suspense fallback={null}><InfrastructureDetailPage /></Suspense>; }
