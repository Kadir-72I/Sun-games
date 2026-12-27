export interface SpatialEntity {
  x: number;
  y: number;
  radius?: number;
}

const KEY_OFFSET = 32768;

/**
 * Lightweight, allocation-free 2D Spatial Hash Grid.
 * Bucket arrays are pooled and cleared in-place via `.length = 0` each frame
 * so steady-state rebuilds and radius queries perform zero heap allocations.
 */
export class SpatialGrid2D<T extends SpatialEntity> {
  readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, T[]>();
  private readonly activeBuckets: T[][] = [];
  private maxRadius = 0;
  private _size = 0;

  constructor(cellSize = 112) {
    this.cellSize = Math.max(16, cellSize);
    this.invCellSize = 1 / this.cellSize;
  }

  get size(): number {
    return this._size;
  }

  /**
   * Clears all active buckets in-place without deallocating arrays or the Map.
   */
  clear(): void {
    const active = this.activeBuckets;
    for (let i = 0; i < active.length; i++) {
      active[i].length = 0;
    }
    active.length = 0;
    this.maxRadius = 0;
    this._size = 0;
  }

  insert(item: T, radius?: number): void {
    const x = item.x;
    const y = item.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const r = radius !== undefined ? radius : (item.radius ?? 0);
    if (r > this.maxRadius) this.maxRadius = r;

    const cx = Math.floor(x * this.invCellSize);
    const cy = Math.floor(y * this.invCellSize);
    const key = ((cx + KEY_OFFSET) << 16) | ((cy + KEY_OFFSET) & 0xffff);

    let bucket = this.cells.get(key);
    if (bucket === undefined) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    if (bucket.length === 0) {
      this.activeBuckets.push(bucket);
    }
    bucket.push(item);
    this._size++;
  }

  rebuild(items: readonly T[]): void {
    this.clear();
    for (let i = 0; i < items.length; i++) {
      this.insert(items[i]);
    }
  }

  /**
   * Invokes `cb` for every entity whose circle (x, y, item.radius ?? 0) overlaps
   * the query circle (x, y, radius). Return `false` from `cb` to stop early.
   * Re-entrancy safe and performs zero allocations.
   */
  forEachInRadius(
    x: number,
    y: number,
    radius: number,
    cb: (item: T) => boolean | void,
  ): void {
    if (this._size === 0 || !Number.isFinite(x) || !Number.isFinite(y) || radius < 0) return;

    const searchR = radius + this.maxRadius;
    const minCx = Math.floor((x - searchR) * this.invCellSize);
    const maxCx = Math.floor((x + searchR) * this.invCellSize);
    const minCy = Math.floor((y - searchR) * this.invCellSize);
    const maxCy = Math.floor((y + searchR) * this.invCellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      const cxBits = (cx + KEY_OFFSET) << 16;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(cxBits | ((cy + KEY_OFFSET) & 0xffff));
        if (bucket === undefined || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dy = item.y - y;
          const sumR = radius + (item.radius ?? 0);
          if (dx * dx + dy * dy <= sumR * sumR) {
            if (cb(item) === false) return;
          }
        }
      }
    }
  }

  /**
   * Invokes `cb` for every entity whose bounding circle overlaps the given AABB.
   * Return `false` from `cb` to stop early.
   */
  forEachInRect(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    cb: (item: T) => boolean | void,
  ): void {
    if (this._size === 0) return;
    const pad = this.maxRadius;
    const minCx = Math.floor((minX - pad) * this.invCellSize);
    const maxCx = Math.floor((maxX + pad) * this.invCellSize);
    const minCy = Math.floor((minY - pad) * this.invCellSize);
    const maxCy = Math.floor((maxY + pad) * this.invCellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      const cxBits = (cx + KEY_OFFSET) << 16;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(cxBits | ((cy + KEY_OFFSET) & 0xffff));
        if (bucket === undefined || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const r = item.radius ?? 0;
          if (
            item.x + r >= minX &&
            item.x - r <= maxX &&
            item.y + r >= minY &&
            item.y - r <= maxY
          ) {
            if (cb(item) === false) return;
          }
        }
      }
    }
  }

  /**
   * Returns all entities overlapping the query circle.
   * Pass a reusable `out` array for zero-allocation hot-loop queries.
   */
  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    if (this._size === 0 || !Number.isFinite(x) || !Number.isFinite(y) || radius < 0) return out;

    const searchR = radius + this.maxRadius;
    const minCx = Math.floor((x - searchR) * this.invCellSize);
    const maxCx = Math.floor((x + searchR) * this.invCellSize);
    const minCy = Math.floor((y - searchR) * this.invCellSize);
    const maxCy = Math.floor((y + searchR) * this.invCellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      const cxBits = (cx + KEY_OFFSET) << 16;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(cxBits | ((cy + KEY_OFFSET) & 0xffff));
        if (bucket === undefined || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dy = item.y - y;
          const sumR = radius + (item.radius ?? 0);
          if (dx * dx + dy * dy <= sumR * sumR) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  /**
   * Returns all entities overlapping the query AABB.
   * Pass a reusable `out` array for zero-allocation hot-loop queries.
   */
  queryRect(minX: number, minY: number, maxX: number, maxY: number, out: T[] = []): T[] {
    out.length = 0;
    if (this._size === 0) return out;

    const pad = this.maxRadius;
    const minCx = Math.floor((minX - pad) * this.invCellSize);
    const maxCx = Math.floor((maxX + pad) * this.invCellSize);
    const minCy = Math.floor((minY - pad) * this.invCellSize);
    const maxCy = Math.floor((maxY + pad) * this.invCellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      const cxBits = (cx + KEY_OFFSET) << 16;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(cxBits | ((cy + KEY_OFFSET) & 0xffff));
        if (bucket === undefined || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const r = item.radius ?? 0;
          if (
            item.x + r >= minX &&
            item.x - r <= maxX &&
            item.y + r >= minY &&
            item.y - r <= maxY
          ) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}
