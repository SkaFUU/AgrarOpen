import { describe, it, expect } from 'vitest';
import { changedChunks } from './snapshot';

describe('changedChunks', () => {
  const a = () => new Uint8Array(10).fill(1);
  it('ohne früheren Stand: alle Stücke', () => expect(changedChunks(null, a(), 4)).toEqual([0, 1, 2]));
  it('gleicher Stand: keine', () => expect(changedChunks(a(), a(), 4)).toEqual([]));
  it('nur das geänderte Stück', () => { const b = a(); b[5] = 9; expect(changedChunks(a(), b, 4)).toEqual([1]); });
  it('letztes, kurzes Stück', () => { const b = a(); b[9] = 9; expect(changedChunks(a(), b, 4)).toEqual([2]); });
  it('länger geworden: das neue Stück und das vorher kurze', () => expect(changedChunks(a(), new Uint8Array(14).fill(1), 4)).toEqual([2, 3]));
  it('kürzer geworden: Inhalt davor bleibt', () => expect(changedChunks(a(), new Uint8Array(8).fill(1), 4)).toEqual([]));
});
