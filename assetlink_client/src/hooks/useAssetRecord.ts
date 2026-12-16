"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/context/AppStore";
import { AccountApiError, accountApi } from "@/services/accountApi";
import type { Asset } from "@/types";

export function useAssetRecord(id: string) {
  const { data, org, state } = useApp();
  const cached = data.assets.find((asset) => asset.id === id);
  const [remote, setRemote] = useState<{ id: string; orgId: string; asset?: Asset; error?: string }>();
  const needsRead = !!state.live && !cached;
  const result = remote?.id === id && remote?.orgId === org.id ? remote : undefined;
  useEffect(() => {
    if (!needsRead) return;
    const controller = new AbortController();
    const orgId = org.id;
    void accountApi<Asset>("/assets/" + encodeURIComponent(id), undefined, "GET", orgId, controller.signal)
      .then((asset) => { if (!controller.signal.aborted) setRemote({ id, orgId, asset }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AccountApiError && error.status === 404) setRemote({ id, orgId });
        else setRemote({ id, orgId, error: error instanceof Error ? error.message : "Could not load the asset." });
      });
    return () => controller.abort();
  }, [id, org.id, needsRead]);
  return { asset: cached ?? result?.asset, loading: needsRead && !result, error: needsRead ? result?.error : undefined };
}
