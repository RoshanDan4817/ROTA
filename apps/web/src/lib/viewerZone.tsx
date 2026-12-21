'use client';

import { createContext, useContext, useEffect, useState } from 'react';

// The time zone the viewer reads times in. Defaults to the browser's zone;
// can be overridden from the top bar (saved in this browser only).

const KEY = 'rota.viewerZone';
type Ctx = { zone: string; setZone: (z: string) => void; browserZone: string };
const ZoneContext = createContext<Ctx>({ zone: 'UTC', setZone: () => {}, browserZone: 'UTC' });

export function ViewerZoneProvider({ children }: { children: React.ReactNode }) {
  const [browserZone, setBrowserZone] = useState('UTC');
  const [zone, setZoneState] = useState('UTC');

  // Read after mount so server and first client render match.
  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setBrowserZone(detected);
    setZoneState(localStorage.getItem(KEY) || detected);
  }, []);

  const setZone = (z: string) => {
    setZoneState(z);
    if (z === browserZone) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, z);
  };

  return <ZoneContext.Provider value={{ zone, setZone, browserZone }}>{children}</ZoneContext.Provider>;
}

export function useViewerZone(): Ctx {
  return useContext(ZoneContext);
}
