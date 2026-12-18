"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { UsersPage } from "@/features/users/UsersPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><UsersPage /></Suspense>; }
