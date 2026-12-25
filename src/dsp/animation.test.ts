import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceProgress,
  clamp01,
  computeHistogramSampleCount,
  computePaddedBounds,
  progressToCount,
  slicePrefix,
  visibleWindowIndices,
} from './animation';

test('clamp01 clamps out-of-range and non-finite values', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0.42), 0.42);
  assert.equal(clamp01(1.8), 1);
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01(Number.POSITIVE_INFINITY), 0);
});

test('advanceProgress respects duration, speed multipliers, and completion', () => {
  const slow = advanceProgress(0, 1, 10, 'slow');
  const normal = advanceProgress(0, 1, 10, 'normal');
  const fast = advanceProgress(0, 1, 10, 'fast');

  assert.ok(slow.progress < normal.progress);
  assert.ok(normal.progress < fast.progress);
  assert.equal(normal.progress, 0.1);
  assert.equal(normal.completed, false);

  const done = advanceProgress(0.95, 2, 10, 'normal');
  assert.equal(done.progress, 1);
  assert.equal(done.completed, true);
});

test('progressToCount maps [0,1] cleanly to [minCount, total]', () => {
  assert.equal(progressToCount(0, 200, 1), 1);
  assert.equal(progressToCount(0.5, 201, 1), 101);
  assert.equal(progressToCount(1, 200, 1), 200);
  assert.equal(progressToCount(0, 41, 1), 1);
  assert.equal(progressToCount(1, 41, 1), 41);
  assert.equal(progressToCount(0.5, 0, 1), 0);
  assert.equal(progressToCount(0, 10, 5), 5);
});

test('slicePrefix returns exact non-mutating prefix slice', () => {
  const src = [10, 20, 30, 40];
  assert.deepEqual(slicePrefix(src, 0), []);
  assert.deepEqual(slicePrefix(src, 2), [10, 20]);
  assert.deepEqual(slicePrefix(src, 99), [10, 20, 30, 40]);
  assert.equal(src.length, 4);
});

test('computeHistogramSampleCount sweeps logarithmically 100 -> 1,000 -> 10,000', () => {
  assert.equal(computeHistogramSampleCount(0, 10000, 100), 100);
  assert.equal(computeHistogramSampleCount(0.5, 10000, 100), 1000);
  assert.equal(computeHistogramSampleCount(1, 10000, 100), 10000);
  const early = computeHistogramSampleCount(0.25, 10000, 100);
  const late = computeHistogramSampleCount(0.75, 10000, 100);
  assert.ok(early > 100 && early < 1000);
  assert.ok(late > 1000 && late < 10000);
});

test('computePaddedBounds locks stable bounds and respects includeZero', () => {
  const [lo, hi] = computePaddedBounds(
    [
      [1, 3, 2],
      [2, 5, 4],
    ],
    { padTop: 0.1, padBottom: 0.1, includeZero: true }
  );
  assert.equal(lo, 0);
  assert.ok(hi > 5);

  const [symLo, symHi] = computePaddedBounds([[-2, 2]], { padTop: 0.1, padBottom: 0.1 });
  assert.equal(symLo, -2.4);
  assert.equal(symHi, 2.4);

  const [constLo, constHi] = computePaddedBounds([[3, 3]]);
  assert.ok(constLo < 3 && constHi > 3);
});

test('visibleWindowIndices includes boundary neighbors for smooth zoomed rendering', () => {
  const x = [0, 10, 20, 30, 40, 50];
  assert.deepEqual(visibleWindowIndices(x, 15, 35), [1, 5]);
  assert.deepEqual(visibleWindowIndices(x, 0, 50), [0, 6]);
  assert.deepEqual(visibleWindowIndices([], 0, 10), [0, 0]);
});
