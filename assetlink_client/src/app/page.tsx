"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/context/AppStore";

export default function Index() {
  const { state } = useStore();
  const router = useRouter();
  useEffect(() => { router.replace(state.session ? "/dashboard" : "/sign-in"); }, [state.session, router]);
  return null;
}
