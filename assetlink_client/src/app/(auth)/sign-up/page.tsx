"use client";
import { Suspense } from "react";
import { SignUpPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={null}><SignUpPage /></Suspense>; }
