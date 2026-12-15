"use client";
import { Suspense } from "react";
import { DemoAccessPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={null}><DemoAccessPage /></Suspense>; }
