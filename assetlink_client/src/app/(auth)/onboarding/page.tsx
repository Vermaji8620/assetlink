"use client";
import { Suspense } from "react";
import { AuthPageSkeleton } from "@/components/ui/PageSkeleton";
import { OnboardingPage } from "@/features/onboarding/OnboardingPage";
export default function Page() { return <Suspense fallback={<AuthPageSkeleton />}><OnboardingPage /></Suspense>; }
