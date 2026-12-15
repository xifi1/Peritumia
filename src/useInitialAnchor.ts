import { useEffect } from "react";

export function useInitialAnchor() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    let active = true;
    // On a direct link the browser receives the fragment before React renders it.
    void document.fonts.ready.then(() => {
      if (!active || window.location.hash !== hash) return;
      const target = document.getElementById(hash.slice(1));
      if (!target || document.activeElement !== document.body) return;
      const heading = target.matches("h1,h2,h3")
        ? target
        : target.querySelector<HTMLElement>("h1,h2,h3");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      } else target.focus({ preventScroll: true });
      target.scrollIntoView();
    });
    return () => {
      active = false;
    };
  }, []);
}
