export type FlightDestination = 'mars' | 'solar' | 'archive' | 'certificates' | 'generic';

export function routeFlight(path: string): { destination: FlightDestination; label: string; parts: string[] } {
  if (path === '/') return { destination: 'mars', label: 'MARS / SURFACE OPERATIONS', parts: ['scene', 'lander'] };
  if (path.startsWith('/team/')) return { destination: 'solar', label: 'SOL SYSTEM / CREW', parts: ['space', 'content'] };
  if (path === '/achievements') return { destination: 'archive', label: 'ORBITAL ARCHIVE', parts: ['archive'] };
  if (path === '/certificates') return { destination: 'certificates', label: 'CREDENTIAL REGISTRY', parts: ['registry'] };
  if (path === '/join') return { destination: 'generic', label: 'UMRT / MISSION NETWORK', parts: ['model'] };
  return { destination: 'generic', label: 'UMRT / MISSION NETWORK', parts: [] };
}

export function flightReady(parts: readonly string[], reports: Readonly<Record<string, boolean>>, documentReady: boolean) {
  return documentReady && parts.every((part) => reports[part] === true);
}
