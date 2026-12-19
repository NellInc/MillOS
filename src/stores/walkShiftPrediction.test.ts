import { expect, it } from 'vitest';
import { useRoomConsole } from '../hooks/useWalkLesson';
import { getLocale, setLocale } from '../i18n';
import { useMaterialFlowStore } from './materialFlowStore';
import {
  checkShiftReading,
  findingLine,
  predictReading,
  readingDirection,
  useWalkShift,
  watchWalkShift,
} from './walkShift';

it('locks a prediction to the chosen inspection and keeps its readings through handover', () => {
  const locale = getLocale();
  const savedRoom = useRoomConsole.getState();
  const savedShift = useWalkShift.getState();
  const release = watchWalkShift();
  try {
    setLocale('en');
    const sample = {
      tagId: 'RM101.FT001.PV',
      session: useMaterialFlowStore.getState().sessionId,
      timestamp: Date.now() - 3000,
    };
    const evidence = (kind: 'sample' | 'investigate' | 'handover') =>
      useRoomConsole.setState({ shiftEvidence: { ...sample, kind } });
    useWalkShift.setState({ stage: 'sampleMill' });
    useRoomConsole.setState({
      open: true,
      instrumentOrigin: 'room',
      floorSample: { ...sample, unit: 't/h', value: 4 },
    });
    evidence('sample');
    evidence('investigate');
    predictReading('lower');
    const take = (ms: number, value: number) =>
      checkShiftReading('mill', {
        tagId: sample.tagId,
        timestamp: sample.timestamp + ms,
        quality: 'GOOD',
        value,
      });
    take(1000, 3.25);
    predictReading('higher');
    take(1500, 2);
    expect(useWalkShift.getState().check?.after).toBeUndefined();
    useRoomConsole.setState({ instrumentOrigin: 'mill', tagIds: [sample.tagId] });
    take(1000, 1);
    expect(useWalkShift.getState().check?.after).toBeUndefined();
    take(2000, 0);
    useRoomConsole.setState({ instrumentOrigin: 'room' });
    evidence('handover');
    useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
    const { finding, stage } = useWalkShift.getState();
    expect(stage).toBe('returnBus');
    expect(finding).toEqual({
      site: 'mill',
      tagId: sample.tagId,
      unit: 't/h',
      before: 3.25,
      after: 0,
      prediction: 'lower',
    });
    expect(findingLine(finding!)).toContain('Prediction matched: Lower');
    setLocale('pt-BR');
    expect(findingLine(finding!)).toContain('3,25 → 0,00 t/h');
    expect(readingDirection(3.25, 3.254)).toBe('same');
    expect(readingDirection(3.25, 3.26)).toBe('higher');
  } finally {
    setLocale(locale);
    release();
    useRoomConsole.setState(savedRoom, true);
    useWalkShift.setState(savedShift, true);
  }
});
