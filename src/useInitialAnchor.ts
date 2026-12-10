import { useEffect } from "react";

export function useInitialAnchor() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    let active = true;
    // On a direct link the browser receives the fragment before React renders it.
    void document.fonts.ready.then(() => {
      if (active && window.location.hash === hash)
        document.getElementById(hash.slice(1))?.scrollIntoView();
    });
    return () => {
      active = false;
    };
  }, []);
}
