export type RecommendationProgress = { seen: string[]; recent: string[]; revision: number; cycle: number }
export function hasChildScene(text: string): boolean

export function createRecommendationDeck(cards: Array<{
  key: string; words: string[]; categories: string[]; title: string; description: string
}>): {
  read(value: unknown): RecommendationProgress
  draw(history: unknown, current?: string, random?: () => number): { key: string; progress: RecommendationProgress }
  visit(history: unknown, key: string): RecommendationProgress
}
