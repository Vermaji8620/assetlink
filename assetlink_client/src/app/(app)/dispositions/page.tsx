"use client";
import { Suspense } from "react";
import { DispositionsPage } from "@/features/dispositions/DispositionsPage";
export default function Page() { return <Suspense fallback={null}><DispositionsPage /></Suspense>; }
