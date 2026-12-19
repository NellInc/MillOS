// @vitest-environment node
import { expect, it } from 'vitest';
import { createWorkerGesture, sampleConsoleGesture } from './workerPose';
import type { WorkerMotionState } from './workerTypes';

type Watch = NonNullable<WorkerMotionState['consoleWatch']>;

it.each(['stop', 'alarm', 'incident', 'service', 'handover'])(
  'exchanges one %s report and a separate reply, then returns to silence',
  (event) => {
    const left = createWorkerGesture();
    const right = createWorkerGesture();
    let leftPeak = 0;
    let rightPeak = 0;
    let overlap = 0;
    let late = 0;
    for (let frame = 0; frame < 900; frame++) {
      const age = frame / 60;
      const watch: Watch = { state: event === 'stop' ? 'stop' : 'ordinary', age };
      if (event === 'alarm') {
        watch.alarm = { id: 'test', wing: 1, upper: true };
        watch.alarmAge = age;
      }
      if (event === 'incident') watch.reporter = -1;
      if (event === 'service') {
        watch.service = 'verification';
        watch.serviceAge = age;
      }
      if (event === 'handover') {
        watch.handoverMinute = age / 2;
        watch.handoverLead = 1;
      }
      sampleConsoleGesture(age, -1, left, watch);
      sampleConsoleGesture(age, 1, right, watch);
      leftPeak = Math.max(leftPeak, left.articulation);
      rightPeak = Math.max(rightPeak, right.articulation);
      overlap += left.articulation * right.articulation;
      if (age > 9) late += Math.abs(left.articulation) + Math.abs(right.articulation);
    }
    expect(leftPeak).toBeGreaterThan(0.4);
    expect(rightPeak).toBeGreaterThan(0.4);
    expect(overlap).toBe(0);
    expect(late).toBe(0);
  }
);

it('clears a reporting pose immediately when the line is waiting for restart', () => {
  const pose = createWorkerGesture();
  sampleConsoleGesture(1, 1, pose, { state: 'stop', age: 1 });
  expect(pose.articulation).toBeGreaterThan(0);
  sampleConsoleGesture(1, 1, pose, { state: 'waiting', age: 0 });
  expect(pose.articulation).toBe(0);
  expect(pose.workStroke).toBe(0);
});
