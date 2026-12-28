export const LOCKED_COMMIT: string;
export const HERO_SPECS: Record<string, { size: [number, number, number]; nodes: string[] }>;
export function verifyAllPhase1Assets(): Promise<{
  checkedFiles: number;
  totalVerts: number;
  changedGlbs: string[];
  errors: string[];
}>;
