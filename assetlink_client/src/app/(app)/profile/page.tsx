"use client";
import { Suspense } from "react";
import { ProfilePage } from "@/features/settings/ProfilePage";
export default function Page() { return <Suspense fallback={null}><ProfilePage /></Suspense>; }
