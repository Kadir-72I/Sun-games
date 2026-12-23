export function computeBackoffMs(attempt: number, baseMs = 900, maxMs = 10_000): number {
  const safeAttempt = Math.max(0, Math.min(12, attempt));
  const raw = Math.min(maxMs, baseMs * Math.pow(1.6, safeAttempt));
  const jitter = 0.85 + Math.random() * 0.3;
  return Math.round(raw * jitter);
}

export interface PositionedEntity {
  id: string;
  x: number;
  y: number;
}

interface SnapshotSample<T extends PositionedEntity> {
  ts: number;
  byId: Map<string, T>;
}

/**
 * Lightweight 2-snapshot linear interpolator for smooth 60 FPS remote entity motion.
 * Automatically snaps when an entity jumps farther than `snapDistance` (e.g. vent, teleport, respawn).
 */
export class SnapshotInterpolator<T extends PositionedEntity> {
  private prev: SnapshotSample<T> | null = null;
  private curr: SnapshotSample<T> | null = null;
  private readonly interpDelayMs: number;
  private readonly snapDistance: number;

  constructor(interpDelayMs = 65, snapDistance = 240) {
    this.interpDelayMs = interpDelayMs;
    this.snapDistance = snapDistance;
  }

  push(entities: T[], nowMs = performance.now()): void {
    const byId = new Map<string, T>();
    for (const e of entities) {
      byId.set(e.id, { ...e });
    }
    this.prev = this.curr;
    this.curr = { ts: nowMs, byId };
  }

  reset(): void {
    this.prev = null;
    this.curr = null;
  }

  sample(nowMs = performance.now()): T[] {
    if (!this.curr) return [];
    if (!this.prev || this.curr.ts <= this.prev.ts) {
      return Array.from(this.curr.byId.values());
    }
    const renderTs = nowMs - this.interpDelayMs;
    const span = this.curr.ts - this.prev.ts;
    const alpha = Math.max(0, Math.min(1.2, (renderTs - this.prev.ts) / span));

    const out: T[] = [];
    for (const [id, currItem] of this.curr.byId.entries()) {
      const prevItem = this.prev.byId.get(id);
      if (!prevItem) {
        out.push(currItem);
        continue;
      }
      const dist = Math.hypot(currItem.x - prevItem.x, currItem.y - prevItem.y);
      if (dist > this.snapDistance) {
        out.push(currItem);
        continue;
      }
      out.push({
        ...currItem,
        x: prevItem.x + (currItem.x - prevItem.x) * alpha,
        y: prevItem.y + (currItem.y - prevItem.y) * alpha,
      });
    }
    return out;
  }
}
