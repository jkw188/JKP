import type { LearningReviewQuality } from '@jkp/contracts';

export type FsrsGrade = 1 | 2 | 3 | 4;
export type ReviewState = {
  stability: number;
  difficulty: number;
  streak: number;
  interval: number;
  ease: number;
};

// Official FSRS-5 default parameters (open-spaced-repetition/fsrs4anki v5.0).
// https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm#fsrs-5
const W = [
  0.40255, 1.18385, 3.173, 15.69105,
  7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698,
  0.2315, 2.9898,
  0.51655, 0.6621,
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81;
const DESIRED_RETENTION = 0.9;
const MIN_STABILITY = 0.1;
const MAX_INTERVAL = 36_500;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function qualityToFsrsGrade(quality: LearningReviewQuality): FsrsGrade {
  if (quality < 3) return 1; // Again
  if (quality === 3) return 2; // Hard
  if (quality === 4) return 3; // Good
  return 4; // Easy
}

function initialStability(grade: FsrsGrade) {
  return Math.max(MIN_STABILITY, W[grade - 1]);
}

function initialDifficulty(grade: FsrsGrade) {
  return clamp(W[4] - Math.exp(W[5] * (grade - 1)) + 1, 1, 10);
}

function forgettingCurve(elapsedDays: number, stability: number) {
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

function nextDifficulty(difficulty: number, grade: FsrsGrade) {
  const delta = -W[6] * (grade - 3);
  const damped = difficulty + delta * ((10 - difficulty) / 9);
  return clamp(W[7] * initialDifficulty(4) + (1 - W[7]) * damped, 1, 10);
}

function shortTermStability(stability: number, grade: FsrsGrade) {
  return Math.max(MIN_STABILITY, stability * Math.exp(W[17] * (grade - 3 + W[18])));
}

function recallStability(difficulty: number, stability: number, retrievability: number, grade: FsrsGrade) {
  const hardPenalty = grade === 2 ? W[15] : 1;
  const easyBonus = grade === 4 ? W[16] : 1;
  const growth =
    Math.exp(W[8]) *
    (11 - difficulty) *
    Math.pow(stability, -W[9]) *
    (Math.exp((1 - retrievability) * W[10]) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(MIN_STABILITY, stability * (1 + growth));
}

function forgetStability(difficulty: number, stability: number, retrievability: number) {
  const forgotten =
    W[11] *
    Math.pow(difficulty, -W[12]) *
    (Math.pow(stability + 1, W[13]) - 1) *
    Math.exp((1 - retrievability) * W[14]);
  return Math.max(MIN_STABILITY, Math.min(stability, forgotten));
}

function intervalForStability(stability: number) {
  const raw = (stability / FACTOR) * (Math.pow(DESIRED_RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL);
}

// Keep a derived legacy ease value populated for backward compatibility with older reports/rows.
function difficultyToEase(difficulty: number) {
  return Math.round(clamp(130 + (10 - difficulty) * 20, 130, 310));
}

export function legacyStateToFsrs(interval: number, ease: number, streak: number): ReviewState {
  const stability = Math.max(0.4, interval);
  const difficulty = clamp(10 - (ease - 130) / 20, 1, 10);
  return { stability, difficulty, streak, interval, ease };
}

export function nextReview(
  quality: LearningReviewQuality,
  previous?: Pick<ReviewState, 'stability' | 'difficulty' | 'streak'>,
  elapsedDays = 0,
): ReviewState {
  const grade = qualityToFsrsGrade(quality);
  const streak = grade === 1 ? 0 : (previous?.streak ?? 0) + 1;

  let stability: number;
  let difficulty: number;

  if (!previous) {
    stability = initialStability(grade);
    difficulty = initialDifficulty(grade);
  } else if (elapsedDays < 1) {
    stability = shortTermStability(previous.stability, grade);
    difficulty = nextDifficulty(previous.difficulty, grade);
  } else {
    const retrievability = forgettingCurve(elapsedDays, previous.stability);
    stability = grade === 1
      ? forgetStability(previous.difficulty, previous.stability, retrievability)
      : recallStability(previous.difficulty, previous.stability, retrievability, grade);
    difficulty = nextDifficulty(previous.difficulty, grade);
  }

  return {
    stability,
    difficulty,
    streak,
    interval: intervalForStability(stability),
    ease: difficultyToEase(difficulty),
  };
}
