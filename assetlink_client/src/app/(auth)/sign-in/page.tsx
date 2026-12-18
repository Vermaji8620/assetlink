"use client";
import { Suspense } from "react";
import { AuthPageSkeleton } from "@/components/ui/PageSkeleton";
import { SignInPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={<AuthPageSkeleton />}><SignInPage /></Suspense>; }
