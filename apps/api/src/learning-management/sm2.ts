import type { LearningReviewQuality } from '@jkp/contracts';

export type ReviewState = { ease: number; streak: number; interval: number };
const initialReview: ReviewState = { ease: 250, streak: 0, interval: 0 };
const maximumInterval = 36_500;

// SuperMemo SM-2. Store the ease factor in hundredths to round intervals consistently.
// https://super-memory.org/english/ol/sm2.htm
export function nextReview(quality: LearningReviewQuality, previous: ReviewState = initialReview): ReviewState {
  const streak = quality < 3 ? 0 : previous.streak + 1;
  const interval = streak < 2 ? 1 : streak === 2 ? 6 : Math.ceil(previous.interval * previous.ease / 100);
  const difference = 5 - quality;
  const ease = Math.max(130, previous.ease + 10 - difference * (8 + difference * 2));
  return { ease, streak, interval: Math.min(interval, maximumInterval) };
}
