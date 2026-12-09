"use client";

import { useCallback, useEffect, useId, useRef } from "react";

const activeLayers: string[] = [];

function removeLayer(id: string) {
  const idx = activeLayers.lastIndexOf(id);
  if (idx !== -1) activeLayers.splice(idx, 1);
}

/**
 * Integrates an open modal or bottom drawer with browser/Android back navigation.
 * Maintains a LIFO stack so Back only closes the top-most layer, and provides
 * `dismissWithoutBack` for cases where closing triggers a route navigation or
 * opens a replacement sheet cleanly without a queued `history.back()` race.
 */
export function useBackLayer(open: boolean, onClose: () => void) {
  const layerId = useId();
  const pushedRef = useRef(false);
  const closedByPopRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dismissWithoutBack = useCallback(() => {
    if (typeof window === "undefined") return;
    removeLayer(layerId);
    pushedRef.current = false;
    closedByPopRef.current = false;
    if (window.history.state?.lifeHubLayer === layerId) {
      const nextState = { ...window.history.state };
      delete nextState.lifeHubLayer;
      window.history.replaceState(nextState, "");
    }
  }, [layerId]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (open && !pushedRef.current) {
      closedByPopRef.current = false;
      activeLayers.push(layerId);
      window.history.pushState(
        { ...(window.history.state ?? {}), lifeHubLayer: layerId },
        ""
      );
      pushedRef.current = true;
    }

    if (!open && pushedRef.current) {
      const wasPop = closedByPopRef.current;
      removeLayer(layerId);
      pushedRef.current = false;
      closedByPopRef.current = false;
      if (!wasPop && window.history.state?.lifeHubLayer === layerId) {
        window.history.back();
      }
    }
  }, [open, layerId]);

  useEffect(() => {
    if (typeof window === "undefined" || !open) return;

    function handlePopState() {
      const top = activeLayers[activeLayers.length - 1];
      if (
        pushedRef.current &&
        top === layerId &&
        window.history.state?.lifeHubLayer !== layerId
      ) {
        removeLayer(layerId);
        closedByPopRef.current = true;
        pushedRef.current = false;
        onCloseRef.current();
      }
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [open, layerId]);

  useEffect(() => {
    return () => {
      removeLayer(layerId);
      if (
        typeof window !== "undefined" &&
        pushedRef.current &&
        window.history.state?.lifeHubLayer === layerId
      ) {
        pushedRef.current = false;
        const nextState = { ...window.history.state };
        delete nextState.lifeHubLayer;
        window.history.replaceState(nextState, "");
      }
    };
  }, [layerId]);

  return { dismissWithoutBack };
}
