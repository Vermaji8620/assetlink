"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { ProfilePage } from "@/features/settings/ProfilePage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><ProfilePage /></Suspense>; }
