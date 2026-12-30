/** スコアの上限（bot の DB の INTEGER の最大値） */
export const MAX_SCORE = 2147483647;

export function isValidScore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_SCORE;
}
