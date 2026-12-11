import { useEffect, useState } from 'react';

/**
 * Subscribes to a CSS media query. Used to mount only the globe that is actually
 * on screen: each <EarthGlobe> owns a WebGL context and full texture set, and
 * having both the desktop and mobile globes mounted at once doubles GPU memory
 * (enough to crash mobile browsers).
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}
