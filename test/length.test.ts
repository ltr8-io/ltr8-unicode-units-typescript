import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  codePointIndex,
  codePointLength,
  isLongerThanCodePoints,
  isLongerThanUtf8Bytes,
  isShorterThanCodePoints,
  isShorterThanUtf8Bytes,
  utf16Index,
  utf8Index,
  utf8Length,
} from '../src/index.js';
import { hasMergedOctets } from '../src/sequences.js';
import { encodeUtf8 } from '../src/utf8.js';
import { texts } from './helpers.js';

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;
const pointsOf = (text: string): number => Array.from(text).length;

describe('codePointLength and utf8Length', () => {
  it('count as the host iterator and encoder do', () => {
    for (const text of texts(400, 1)) {
      expect(codePointLength(text)).toBe(pointsOf(text));
      expect(utf8Length(text)).toBe(bytesOf(text));
      expect(utf8Length(text)).toBe(encodeUtf8(text).length);
    }
  });

  it('count a range as the text of it alone, a pair cut by an end being unpaired', () => {
    for (const text of texts(60, 2)) {
      for (let from = 0; from <= text.length; from++) {
        for (let to = from; to <= text.length; to++) {
          const part = text.slice(from, to);
          expect(codePointLength(text, from, to)).toBe(pointsOf(part));
          expect(utf8Length(text, from, to)).toBe(bytesOf(part));
        }
      }
    }
  });

  it('count an unpaired surrogate three bytes and one code point', () => {
    expect(utf8Length('\uD800')).toBe(3);
    expect(codePointLength('\uD800')).toBe(1);
    expect(utf8Length('\u{1F600}')).toBe(4);
    expect(utf8Length('\u{1F600}', 0, 1)).toBe(3);
    expect(codePointLength('\u{1F600}', 1, 2)).toBe(1);
  });

  it('refuse a range that is not one of the text, and a text that is not a string', () => {
    expect(() => utf8Length('abc', 2, 1)).toThrow(RangeError);
    expect(() => utf8Length('abc', 0, 4)).toThrow(RangeError);
    expect(() => codePointLength('abc', -1)).toThrow(RangeError);
    expect(() => codePointLength('abc', 0.5)).toThrow(RangeError);
    expect(() => utf8Length(undefined as unknown as string)).toThrow(TypeError);
  });
});

describe('the bounded checks', () => {
  it('answer as the length compared, at every limit from 0 to past the longest', () => {
    for (const text of texts(150, 3)) {
      const bytes = bytesOf(text);
      const points = pointsOf(text);
      for (let limit = 0; limit <= 3 * text.length + 2; limit++) {
        const what = `${String(limit)} of ${JSON.stringify(text)}`;
        expect(isLongerThanUtf8Bytes(text, limit), what).toBe(bytes > limit);
        expect(isShorterThanUtf8Bytes(text, limit), what).toBe(bytes < limit);
        expect(isLongerThanCodePoints(text, limit), what).toBe(points > limit);
        expect(isShorterThanCodePoints(text, limit), what).toBe(points < limit);
      }
    }
  });

  it('answer of a range as of the text of it alone', () => {
    for (const text of texts(20, 4)) {
      for (let from = 0; from <= text.length; from++) {
        for (let to = from; to <= text.length; to++) {
          const bytes = bytesOf(text.slice(from, to));
          const points = pointsOf(text.slice(from, to));
          for (let limit = 0; limit <= 3 * (to - from) + 1; limit++) {
            expect(isLongerThanUtf8Bytes(text, from, to, limit)).toBe(bytes > limit);
            expect(isShorterThanUtf8Bytes(text, from, to, limit)).toBe(bytes < limit);
            expect(isLongerThanCodePoints(text, from, to, limit)).toBe(points > limit);
            expect(isShorterThanCodePoints(text, from, to, limit)).toBe(points < limit);
          }
        }
      }
    }
  });

  it('answer a long text far from its limit', () => {
    const text = '\u{1F600}'.repeat(1_000_000);
    expect(isLongerThanUtf8Bytes(text, 10)).toBe(true);
    expect(isLongerThanUtf8Bytes(text, 10_000_000)).toBe(false);
    expect(isShorterThanCodePoints(text, 2_000_001)).toBe(true);
    expect(isLongerThanCodePoints(text, 999_999)).toBe(true);
  });

  it('refuse a limit that is not a safe integer, and arguments of another count', () => {
    for (const limit of [1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => isLongerThanUtf8Bytes('a', limit)).toThrow(RangeError);
      expect(() => isShorterThanCodePoints('a', 0, 1, limit)).toThrow(RangeError);
    }
    const loose = isLongerThanUtf8Bytes as unknown as (...args: unknown[]) => boolean;
    expect(() => loose('a', 0, 1)).toThrow(RangeError);
    expect(() => loose('a')).toThrow(RangeError);
    expect(() => isLongerThanUtf8Bytes('abc', 2, 1, 5)).toThrow(RangeError);
  });
});

describe('limits below zero', () => {
  it('are answered: every text is longer, and none shorter', () => {
    const octets = new TextEncoder().encode('a\u00E9\u{1F600}');
    for (const limit of [-1, -2, -(2 ** 31), -(2 ** 53 - 1)]) {
      for (const text of ['', 'a\u00E9\u{1F600}', '\uD800']) {
        expect(isLongerThanCodePoints(text, limit)).toBe(true);
        expect(isLongerThanUtf8Bytes(text, limit)).toBe(true);
        expect(isShorterThanCodePoints(text, limit)).toBe(false);
        expect(isShorterThanUtf8Bytes(text, limit)).toBe(false);
      }
      expect(isLongerThanCodePoints(octets, limit)).toBe(true);
      expect(isShorterThanCodePoints(octets, 0, 0, limit)).toBe(false);
    }
    expect(isShorterThanCodePoints('', 0)).toBe(false);
    expect(isShorterThanUtf8Bytes('', 0)).toBe(false);
  });
});

describe('codePointIndex, utf16Index and utf8Index', () => {
  it('convert an index each way, of a string and of its UTF-8', () => {
    for (const text of texts(200, 6)) {
      const points = Array.from(text);
      const octets = encodeUtf8(text);
      let units = 0;
      let bytes = 0;
      for (let n = 0; n <= points.length; n++) {
        expect(utf16Index(text, n)).toBe(units);
        expect(codePointIndex(text, units)).toBe(n);
        expect(utf8Index(octets, n)).toBe(bytes);
        expect(codePointIndex(octets, bytes)).toBe(n);
        const point = points[n] ?? '';
        for (let k = 1; k < point.length; k++) expect(codePointIndex(text, units + k)).toBe(n);
        const width = bytesOf(point);
        for (let k = 1; k < width; k++) expect(codePointIndex(octets, bytes + k)).toBe(n);
        units += point.length;
        bytes += width;
      }
      expect(() => utf16Index(text, points.length + 1)).toThrow(RangeError);
      expect(() => utf8Index(octets, points.length + 1)).toThrow(RangeError);
      expect(() => codePointIndex(text, text.length + 1)).toThrow(RangeError);
      expect(() => codePointIndex(octets, octets.length + 1)).toThrow(RangeError);
    }
  });

  it('answer an index inside a character with its start, and a fault first with 0', () => {
    expect(codePointIndex('a\u{1F600}b', 2)).toBe(1);
    expect(codePointIndex('\u{1F600}', 1)).toBe(0);
    expect(codePointIndex('\uDC00a', 1)).toBe(1);
    expect(codePointIndex(Uint8Array.of(0x80, 0x41), 0)).toBe(0);
    expect(codePointIndex(Uint8Array.of(0xe2, 0x82, 0x41), 1)).toBe(0);
    expect(codePointIndex(Uint8Array.of(0xe2, 0x82, 0x41), 2)).toBe(1);
    expect(utf8Index(Uint8Array.of(0xe2, 0x82, 0x41), 1)).toBe(2);
    expect(codePointIndex(Uint8Array.of(0xed, 0xa0, 0x80), 2)).toBe(2);
  });

  it('count a range from its start, and index the whole text', () => {
    const text = 'x\u{1F600}y\u{1F600}z';
    expect(utf16Index(text, 1, text.length, 1)).toBe(3);
    expect(codePointIndex(text, 1, text.length, 4)).toBe(2);
    expect(codePointIndex(text, 1, 4, 2)).toBe(0);
    expect(() => codePointIndex(text, 1, text.length, 0)).toThrow(RangeError);
    expect(() => utf16Index(text, -1)).toThrow(RangeError);
    expect(() => utf16Index(text, 0.5)).toThrow(RangeError);
  });

  it('judge a sequence within the range, where it runs past the range', () => {
    // E2 82 AC is the euro sign; cut at 2, E2 82 is one subpart, cut from 1, 82 and AC are two.
    const octets = Uint8Array.of(0xe2, 0x82, 0xac, 0x41);
    expect(codePointLength(octets, 0, 2)).toBe(1);
    expect(codePointIndex(octets, 0, 2, 1)).toBe(0);
    expect(codePointIndex(octets, 0, 2, 2)).toBe(1);
    expect(utf8Index(octets, 0, 2, 1)).toBe(2);
    expect(codePointLength(octets, 1, 3)).toBe(2);
    expect(codePointIndex(octets, 1, 3, 2)).toBe(1);
    expect(codePointIndex(octets, 1, 3, 3)).toBe(2);
    expect(utf8Index(octets, 1, 3, 1)).toBe(2);
    // A pair cut by the range's end is a lone surrogate, one code point of one unit.
    const text = 'a\u{1F600}';
    expect(codePointIndex(text, 0, 2, 2)).toBe(2);
    expect(utf16Index(text, 0, 2, 2)).toBe(2);
  });

  it('answer 0, never -0', () => {
    expect(Object.is(codePointIndex('abc', -0), 0)).toBe(true);
    expect(Object.is(codePointIndex(Uint8Array.of(0x41), -0), 0)).toBe(true);
    expect(Object.is(utf16Index('abc', -0), 0)).toBe(true);
    expect(Object.is(utf8Index(Uint8Array.of(0x41), -0), 0)).toBe(true);
    expect(Object.is(codePointIndex('abc', -0, 3, 0), 0)).toBe(true);
  });

  it('say in a refusal which index, of what, and the bounds it is outside', () => {
    const message = (ask: () => unknown): string => {
      try {
        ask();
      } catch (caught) {
        expect(caught).toBeInstanceOf(RangeError);
        return (caught as Error).message;
      }
      return '';
    };
    expect(message(() => codePointIndex('abc', 4))).toBe('the UTF-16 index 4 is outside 0 to 3');
    expect(message(() => codePointIndex('abc', 1.5))).toBe(
      'the UTF-16 index 1.5 is outside 0 to 3',
    );
    expect(message(() => codePointIndex(Uint8Array.of(0x41, 0x42), 3))).toBe(
      'the octet index 3 is outside 0 to 2',
    );
    expect(message(() => utf16Index('abc', 4))).toBe(
      'the code-point index 4 is past the 3 code points from 0 to 3',
    );
    expect(message(() => utf8Index(Uint8Array.of(0x41), 2))).toBe(
      'the code-point index 2 is past the code points of the bytes from 0 to 1',
    );
    expect(message(() => codePointLength('abc', 2, 1))).toBe('[2, 1) is not a range');
    expect(message(() => codePointLength('abc', 0, 4))).toBe(
      '[0, 4) is out of bounds for length 3',
    );
    expect(message(() => isLongerThanUtf8Bytes('a', 1.5))).toBe(
      'a limit must be a safe integer, not 1.5',
    );
  });
});

/**
 * A bound reads no more than its answer needs: each counts the reads of a text a million long,
 * whose answer is known after a few. A string is read by `charCodeAt`, counted on the prototype;
 * bytes by their index, counted through a proxy given to the loop itself, as a proxy is no
 * `Uint8Array` the library would take.
 */
describe('a bound reads no more than its answer needs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The answer, and whether it was had in a few reads, four at most. */
  const readsOf = (ask: () => boolean): [boolean, boolean] => {
    const read = vi.spyOn(String.prototype, 'charCodeAt');
    const answer = ask();
    const count = read.mock.calls.length;
    read.mockRestore();
    return [answer, count <= 4];
  };

  it('in UTF-8 bytes of a string', () => {
    const wide = '\u20AC'.repeat(1_000_000);
    const narrow = 'a'.repeat(1_000_000);
    expect(readsOf(() => isLongerThanUtf8Bytes(wide, 1_000_001))).toEqual([true, true]);
    expect(readsOf(() => isShorterThanUtf8Bytes(wide, 1_000_002))).toEqual([false, true]);
    expect(readsOf(() => isLongerThanUtf8Bytes(narrow, 2_999_998))).toEqual([false, true]);
  });

  it('in code points of a string', () => {
    const pairs = '\u{1F600}'.repeat(1_000_000);
    expect(readsOf(() => isLongerThanCodePoints(pairs, 1_999_999))).toEqual([false, true]);
    expect(readsOf(() => isShorterThanCodePoints(pairs, 2_000_000))).toEqual([true, true]);
    expect(readsOf(() => isLongerThanCodePoints('a'.repeat(2_000_000), 1))).toEqual([true, true]);
  });

  it('in code points of bytes', () => {
    const octets = new TextEncoder().encode('\u20AC'.repeat(1_000_000));
    let reads = 0;
    const counted = new Proxy(octets, {
      get(target, key) {
        if (typeof key === 'string' && /^\d+$/u.test(key)) reads++;
        return Reflect.get(target, key) as unknown;
      },
    });
    // Two merged octets wanted: the first sequence holds them.
    expect(hasMergedOctets(counted, 0, octets.length, 2)).toBe(true);
    expect(reads).toBeLessThan(8);
    reads = 0;
    expect(hasMergedOctets(counted, 0, octets.length, 3_000_000)).toBe(false);
    expect(reads).toBe(0);
  });
});
