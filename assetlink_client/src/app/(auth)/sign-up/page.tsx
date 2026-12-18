"use client";
import { Suspense } from "react";
import { AuthPageSkeleton } from "@/components/ui/PageSkeleton";
import { SignUpPage } from "@/features/auth/AuthPages";
export default function Page() { return <Suspense fallback={<AuthPageSkeleton />}><SignUpPage /></Suspense>; }
