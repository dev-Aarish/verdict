import { apiFetch } from "./client";

export interface TasteBreakdown {
  diversity: number;
  obscurity: number;
  range?: number;
  /** Legacy field retained for mobile compatibility (mirrors `range` on v2 scores). */
  consistency: number;
  version?: number;
}

export function getTasteScoreFn({ data }: { data: { username: string } }) {
  return apiFetch<any>(`/users/${data.username}/taste-score`);
}
