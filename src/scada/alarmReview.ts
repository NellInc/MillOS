import type { Alarm } from './types';

export const alarmLoad = (minute: number, tenMinutes: number) => ({
  minute,
  tenMinutes,
  burst: minute >= 10,
  flood: tenMinutes > 10,
});

type Source = Pick<Alarm, 'id' | 'tagId' | 'type'> & { count: number };

// The archive coalesces re-entries and may outlive the connection. Keep a
// separate session tally and only the last ten minutes of entry times.
export class Annunciations {
  private readonly totals = new Map<string, Source>();
  private recent: { id: string; at: number }[] = [];
  private first = 0;

  record({ id, tagId, type }: Alarm, at: number) {
    const source = this.totals.get(id);
    if (source) source.count++;
    else this.totals.set(id, { id, tagId, type, count: 1 });

    while (this.first < this.recent.length && this.recent[this.first].at <= at - 600_000)
      this.first++;
    if (this.first > 256 && this.first * 2 >= this.recent.length) {
      this.recent = this.recent.slice(this.first);
      this.first = 0;
    }
    this.recent.push({ id, at });
  }

  review(active: ReadonlyMap<string, Alarm>, now: number) {
    let minute = 0;
    let tenMinutes = 0;
    const perMinute = new Map<string, number>();
    for (let i = this.first; i < this.recent.length; i++) {
      const { id, at } = this.recent[i];
      if (at <= now - 600_000 || at > now) continue;
      tenMinutes++;
      if (at > now - 60_000) {
        minute++;
        perMinute.set(id, (perMinute.get(id) ?? 0) + 1);
      }
    }
    let sessionTotal = 0;
    const sources = Array.from(this.totals.values(), (source) => {
      sessionTotal += source.count;
      const alarm = active.get(source.id);
      const standingSince =
        alarm &&
        (alarm.disposition ?? 'IN_SERVICE') === 'IN_SERVICE' &&
        (alarm.state === 'ACKED' || alarm.state === 'UNACK')
          ? (alarm.lastOccurrenceAt ?? alarm.timestamp)
          : null;
      const recent = perMinute.get(source.id) ?? 0;
      return { ...source, minute: recent, chatter: recent >= 3, standingSince };
    }).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
    return { ...alarmLoad(minute, tenMinutes), sessionTotal, sources, now };
  }
}

export type AlarmReview = ReturnType<Annunciations['review']>;
