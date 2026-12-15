"use client";
import { Suspense } from "react";
import { SignInPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={null}><SignInPage /></Suspense>; }
