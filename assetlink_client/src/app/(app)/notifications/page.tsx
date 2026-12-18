"use client";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
export default function Page() { return <Suspense fallback={<PageSkeleton />}><NotificationsPage /></Suspense>; }
