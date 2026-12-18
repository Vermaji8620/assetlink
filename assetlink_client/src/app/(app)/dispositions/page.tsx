"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { DispositionsPage } from "@/features/dispositions/DispositionsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><DispositionsPage /></Suspense>; }
