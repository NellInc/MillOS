import { expect, it } from 'vitest';
import { consoleHeadset } from './consoleHeadset';
import { createWorkerGesture, sampleConsoleGesture } from './workerPose';

it.each([-1, 1])(
  'gallery wing %s: inward boom, one indexed fitting, bounded head envelope',
  (wing) => {
    const headset = consoleHeadset(wing === 1 ? 'feminine' : 'masculine');
    const { position, color } = headset.attributes;
    expect(headset.index!.count / 3).toBeLessThan(3000);
    expect(position.count).toBe(color.count);
    headset.computeBoundingBox();
    expect(headset.boundingBox!.max.y).toBeLessThan(0.28);
    let mic = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) > 0.15) {
        expect(position.getX(i) * wing).toBeLessThan(-0.015);
        expect(position.getY(i)).toBeLessThan(0.05);
        mic++;
      }
    }
    expect(mic).toBeGreaterThan(12);
    headset.dispose();
  }
);

it.each([-1, 1])(
  'gallery wing %s: distinct key strokes, glance up, turn to colleague and floor',
  (wing) => {
    const g = createWorkerGesture();
    const sample = (t: number) =>
      sampleConsoleGesture((t - (wing > 0 ? 0 : 4.1)) / (wing > 0 ? 1 : 0.87), wing, g);
    expect(sample(4).lookPitch).toBeLessThan(-0.2);
    expect(sample(5).lookYaw * wing).toBeLessThan(-0.5);
    expect(sample(5).greetingLift).toBeGreaterThan(0.4);
    expect(sample(10).twist * wing).toBeGreaterThan(0.2);
    expect(sample(10).workStroke).toBe(0);
    expect(sample(7).workStroke).toBe(1);
    expect(g.toolX).not.toBeCloseTo(g.toolY, 3);
  }
);
