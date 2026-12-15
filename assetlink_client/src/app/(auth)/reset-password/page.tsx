"use client";
import { Suspense } from "react";
import { ResetPasswordPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={null}><ResetPasswordPage /></Suspense>; }
