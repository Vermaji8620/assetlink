"use client";
import { Suspense } from "react";
import { OnboardingPage } from "@/features/onboarding/OnboardingPage";
export default function Page() { return <Suspense fallback={null}><OnboardingPage /></Suspense>; }
