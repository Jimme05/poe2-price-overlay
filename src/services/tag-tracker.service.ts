import type { FloatingPriceTag } from '../models/overlay.model';

interface TrackedTagEntry {
  tag: FloatingPriceTag;
  missedFrames: number;
}

export class TagTrackerService {
  private readonly tracked = new Map<string, TrackedTagEntry>();
  private readonly maxMissedFrames: number;
  private readonly maxMatchDistancePx: number;
  private nextSeq = 1;

  constructor(maxMissedFrames = 0, maxMatchDistancePx = 450) {
    this.maxMissedFrames = maxMissedFrames;
    this.maxMatchDistancePx = maxMatchDistancePx;
  }

  update(detected: FloatingPriceTag[]): FloatingPriceTag[] {
    const matchedKeys = new Set<string>();
    const nextTracked = new Map<string, TrackedTagEntry>();

    for (const incoming of detected) {
      let bestKey: string | null = null;
      let bestDist = Infinity;

      for (const [key, entry] of this.tracked.entries()) {
        if (matchedKeys.has(key)) continue;
        if (entry.tag.itemId !== incoming.itemId) continue;

        const dist = Math.hypot(
          entry.tag.x - incoming.x,
          entry.tag.y - incoming.y
        );
        if (dist <= this.maxMatchDistancePx && dist < bestDist) {
          bestDist = dist;
          bestKey = key;
        }
      }

      if (bestKey) {
        matchedKeys.add(bestKey);
        nextTracked.set(bestKey, {
          tag: { ...incoming, id: bestKey },
          missedFrames: 0,
        });
      } else {
        const stableId = `tag-${incoming.itemId}-${this.nextSeq++}`;
        nextTracked.set(stableId, {
          tag: { ...incoming, id: stableId },
          missedFrames: 0,
        });
      }
    }

    // Retain recently missed tags for grace frames to prevent VFX flicker
    for (const [key, entry] of this.tracked.entries()) {
      if (matchedKeys.has(key)) continue;
      const nextMissed = entry.missedFrames + 1;
      if (nextMissed <= this.maxMissedFrames) {
        nextTracked.set(key, {
          tag: entry.tag,
          missedFrames: nextMissed,
        });
      }
    }

    this.tracked.clear();
    for (const [key, entry] of nextTracked.entries()) {
      this.tracked.set(key, entry);
    }

    return Array.from(this.tracked.values()).map((e) => e.tag);
  }

  reset(): void {
    this.tracked.clear();
  }
}
