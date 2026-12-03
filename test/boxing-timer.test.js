import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../boxing-timer/core.js', import.meta.url), 'utf8');
// Same realm as the test, so deepEqual compares plain arrays/objects.
vm.runInThisContext(src);
const C = globalThis.BoxingCore;

test('timeline: prep, then work/rest per round, no rest after the very last round', () => {
  const blocks = [
    { mode: 'bag', rounds: 2, work: 180, rest: 60, callEvery: 0, calls: [] },
    { mode: 'func', rounds: 1, work: 60, rest: 30, calls: ['Бёрпи'] }
  ];
  const segs = C.buildTimeline(blocks, 10);
  assert.deepEqual(segs.map((s) => s.type), ['prep', 'work', 'rest', 'work', 'rest', 'work']);
  assert.equal(segs.at(-1).isLast, true);
  assert.equal(segs[4].nextBlock, true);
  assert.equal(segs[4].nextMode, 'func');
  assert.equal(segs[5].task, 'Бёрпи');
  assert.equal(C.totalSeconds(segs), 10 + 180 + 60 + 180 + 60 + 60);
});

test('timeline: order of blocks follows the user order', () => {
  const segs = C.buildTimeline([C.defaultBlock('func'), C.defaultBlock('bag')], 0);
  const modes = segs.filter((s) => s.type === 'work').map((s) => s.mode);
  assert.equal(modes[0], 'func');
  assert.equal(modes.at(-1), 'bag');
});

test('timeline: pairs tasks rotate per round', () => {
  const segs = C.buildTimeline([{ mode: 'pairs', rounds: 3, work: 60, rest: 0, calls: ['A', 'B'] }], 0);
  assert.deepEqual(segs.map((s) => s.task), ['A', 'B', 'A']);
});

test('timeline: blocks with zero rounds or zero work are skipped', () => {
  const segs = C.buildTimeline([{ mode: 'bag', rounds: 0, work: 60 }, { mode: 'bag', rounds: 1, work: 0 }], 5);
  assert.equal(segs.filter((s) => s.type === 'work').length, 0);
});

test('events: ten-second call fires once when crossing 10s in a work round', () => {
  const seg = { type: 'work', duration: 180, callEvery: 0, calls: [] };
  assert.deepEqual(C.segmentEvents(seg, 10.2, 9.9).map((e) => e.type), ['ten']);
  assert.deepEqual(C.segmentEvents(seg, 9.9, 9.7), []);
  assert.deepEqual(C.segmentEvents(seg, 11, 10.5), []);
});

test('events: no ten-second call for very short rounds', () => {
  const seg = { type: 'work', duration: 20, callEvery: 0, calls: [] };
  assert.deepEqual(C.segmentEvents(seg, 10.1, 9.9), []);
});

test('events: rest gives get-ready at 10s and beeps at 3,2,1', () => {
  const seg = { type: 'rest', duration: 60 };
  assert.deepEqual(C.segmentEvents(seg, 10.1, 9.9).map((e) => e.type), ['restTen']);
  assert.deepEqual(C.segmentEvents(seg, 3.05, 2.95).map((e) => e.n), [3]);
  assert.deepEqual(C.segmentEvents(seg, 1.05, 0).map((e) => e.n), [1]);
});

test('events: bag combo calls every N seconds, silent in the last 12 seconds', () => {
  const seg = { type: 'work', duration: 30, callEvery: 8, calls: ['x'] };
  let prev = 30, calls = 0;
  for (let r = 29.9; r >= 0; r -= 0.1) {
    calls += C.segmentEvents(seg, prev, r).filter((e) => e.type === 'call').length;
    prev = r;
  }
  // Calls at elapsed 8 and 16; elapsed 24 leaves 6s (< 12) and is skipped.
  assert.equal(calls, 2);
});

test('formatTime', () => {
  assert.equal(C.formatTime(180), '3:00');
  assert.equal(C.formatTime(9.2), '0:10');
  assert.equal(C.formatTime(0), '0:00');
  assert.equal(C.formatTime(-3), '0:00');
});
