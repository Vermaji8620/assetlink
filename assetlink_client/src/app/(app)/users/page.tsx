"use client";
import { Suspense } from "react";
import { UsersPage } from "@/features/users/UsersPage";
export default function Page() { return <Suspense fallback={null}><UsersPage /></Suspense>; }
