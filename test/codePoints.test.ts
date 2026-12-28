import { describe, expect, it } from 'vitest';
import { codePointOfPair, isScalarValue, utf16LengthOf, utf8LengthOf } from '../src/codePoints.js';
import {
  codePointAt,
  codePointBefore,
  codePointIndex,
  loneSurrogateIndex,
  nextCodePointIndex,
  previousCodePointIndex,
} from '../src/index.js';
import { isHighSurrogate, isLowSurrogate, isSurrogate } from '../src/sequences.js';
import { isLoneSurrogateAt } from '../src/utf16.js';
import { walk, WalkFault } from './hub/suite.js';

type Step = (text: string, index: number) => number;

/**
 * The code points of `text` from its start, each its start and end, by `next`: the walk ends
 * whatever `next` answers.
 */
function forwardsOf(text: string, next: Step) {
  return walk(0, text.length, (at) => ({ start: at, end: next(text, at) }));
}

/**
 * The code points of `text` from its end, by `previous`, each as its start and end: the walk is
 * of the distances from the end, so that it ends as {@link forwardsOf} does.
 */
function backwardsOf(text: string, previous: Step) {
  const end = text.length;
  return walk(0, end, (back) => ({ start: back, end: end - previous(text, end - back) })).map(
    (p) => ({ start: end - p.end, end: end - p.start }),
  );
}

describe('surrogates and scalar values', () => {
  it('names each half by its range', () => {
    expect([0xd7ff, 0xd800, 0xdbff, 0xdc00].map(isHighSurrogate)).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect([0xdbff, 0xdc00, 0xdfff, 0xe000].map(isLowSurrogate)).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect([0xd7ff, 0xd800, 0xdfff, 0xe000].map(isSurrogate)).toEqual([false, true, true, false]);
  });

  it('holds a scalar value to an integer of U+0000 to U+10FFFF and no surrogate', () => {
    expect([0, 0x41, 0xd7ff, 0xe000, 0x10ffff].every(isScalarValue)).toBe(true);
    expect([-1, 0xd800, 0xdfff, 0x110000, 1.5, Number.NaN].some(isScalarValue)).toBe(false);
  });

  it('makes a code point of a pair, and refuses what is not one', () => {
    expect(codePointOfPair(0xd83d, 0xde00)).toBe(0x1f600);
    expect(codePointOfPair(0xdbff, 0xdfff)).toBe(0x10ffff);
    expect(() => codePointOfPair(0x41, 0x42)).toThrow(RangeError);
    expect(() => codePointOfPair(0xdc00, 0xd800)).toThrow(RangeError);
  });

  it('counts the units and the bytes of a code point, and refuses what is not one', () => {
    expect([0x41, 0xffff, 0x10000].map(utf16LengthOf)).toEqual([1, 1, 2]);
    expect([0x7f, 0x80, 0x7ff, 0x800, 0xd800, 0xffff, 0x10000].map(utf8LengthOf)).toEqual([
      1, 2, 2, 3, 3, 3, 4,
    ]);
    for (const bad of [-1, 0x110000, 1.5]) {
      expect(() => utf16LengthOf(bad)).toThrow(RangeError);
      expect(() => utf8LengthOf(bad)).toThrow(RangeError);
    }
  });
});

describe('an unpaired surrogate', () => {
  const TEXT = 'a\u{1F600}\uD800b\uDC00\uDBFF';

  it('is found where it is no half of a pair', () => {
    const at = Array.from({ length: TEXT.length }, (_, i) => i);
    expect(at.filter((i) => isLoneSurrogateAt(TEXT, i))).toEqual([3, 5, 6]);
    expect(isLoneSurrogateAt(TEXT, 99)).toBe(false);
    expect(loneSurrogateIndex(TEXT)).toBe(3);
    expect(loneSurrogateIndex(TEXT, 4)).toBe(5);
    expect(loneSurrogateIndex(TEXT, 0, 3)).toBe(-1);
    expect(loneSurrogateIndex(TEXT, 0, 2)).toBe(1);
    expect(loneSurrogateIndex('\u{1F600}', 1)).toBe(1);
    expect(loneSurrogateIndex('')).toBe(-1);
    expect(() => loneSurrogateIndex(TEXT, 0, 99)).toThrow(RangeError);
  });
});

describe('reading and stepping by code points', () => {
  const TEXT = 'a\u{1F600}\uDC00\uD800';

  it('reads the code point at an index, a pair only within the range', () => {
    expect([0, 1, 2, 3, 4].map((i) => codePointAt(TEXT, i))).toEqual([
      0x61, 0x1f600, 0xde00, 0xdc00, 0xd800,
    ]);
    expect(codePointAt(TEXT, 1, 2)).toBe(0xd83d);
    expect(() => codePointAt(TEXT, 5)).toThrow(RangeError);
    expect(() => codePointAt(TEXT, 1, 1)).toThrow(RangeError);
  });

  it('reads the code point before an index, a pair only within the range', () => {
    expect([1, 2, 3, 4, 5].map((i) => codePointBefore(TEXT, i))).toEqual([
      0x61, 0xd83d, 0x1f600, 0xdc00, 0xd800,
    ]);
    expect(codePointBefore(TEXT, 2, 3)).toBe(0xde00);
    expect(() => codePointBefore(TEXT, 0)).toThrow(RangeError);
    expect(() => codePointBefore(TEXT, 6)).toThrow(RangeError);
  });

  it('steps over a pair whole, and over an unpaired surrogate as one', () => {
    expect([0, 1, 2, 3, 4].map((i) => nextCodePointIndex(TEXT, i))).toEqual([1, 3, 3, 4, 5]);
    expect([1, 2, 3, 4, 5].map((i) => previousCodePointIndex(TEXT, i))).toEqual([0, 1, 1, 3, 4]);
    expect(nextCodePointIndex(TEXT, 1, 2)).toBe(2);
    expect(previousCodePointIndex(TEXT, 2, 3)).toBe(2);
    expect(() => previousCodePointIndex('ab', 0)).toThrow(RangeError);
    expect(() => nextCodePointIndex('ab', 2)).toThrow(RangeError);
  });

  it("takes a backward step's range before its index, as a bound and a conversion do", () => {
    // From 2, the low half at 2 has no high half within the range; the index 3 is after it.
    expect(codePointBefore(TEXT, 2, 3)).toBe(0xde00);
    expect(codePointBefore(TEXT, 1, 3)).toBe(0x1f600);
    expect(previousCodePointIndex(TEXT, 1, 3)).toBe(1);
    // An index at the range's start reads nothing.
    expect(() => codePointBefore(TEXT, 3, 3)).toThrow(RangeError);
    expect(() => previousCodePointIndex(TEXT, 4, 3)).toThrow(RangeError);
    const loose = codePointBefore as unknown as (text: string, ...args: number[]) => number;
    const looseIndex = previousCodePointIndex as unknown as (
      text: string,
      ...args: number[]
    ) => number;
    for (const step of [loose, looseIndex]) {
      expect(() => step(TEXT)).toThrow(RangeError);
    }
  });

  it('reads from the index given, where the index conversion rounds to the start', () => {
    // Between the halves of U+1F600, at 2: the conversion answers its start, a step the half.
    expect(codePointIndex(TEXT, 2)).toBe(1);
    expect(codePointAt(TEXT, 2)).toBe(0xde00);
    expect(nextCodePointIndex(TEXT, 2)).toBe(3);
    expect(codePointBefore(TEXT, 2)).toBe(0xd83d);
    expect(previousCodePointIndex(TEXT, 2)).toBe(1);
  });

  it('walks every code point forwards and back, a lone surrogate one', () => {
    const forwards = forwardsOf(TEXT, nextCodePointIndex).map((p) => codePointAt(TEXT, p.start));
    const backwards = backwardsOf(TEXT, previousCodePointIndex).map((p) =>
      codePointBefore(TEXT, p.end),
    );
    expect(forwards).toEqual([0x61, 0x1f600, 0xdc00, 0xd800]);
    expect(backwards).toEqual([...forwards].reverse());
  });

  it('ends a walk whose step answers an index that would keep it going', () => {
    // A step that stays, steps back, or steps past the end is the library's fault, and ends it.
    for (const next of [(_t: string, i: number) => i, (_t: string, i: number) => i - 1]) {
      expect(() => forwardsOf(TEXT, next)).toThrow(WalkFault);
      expect(() => backwardsOf(TEXT, (_t, i) => TEXT.length - next(TEXT, TEXT.length - i))).toThrow(
        WalkFault,
      );
    }
    expect(() => forwardsOf(TEXT, () => TEXT.length + 1)).toThrow(WalkFault);
    expect(() => backwardsOf(TEXT, () => -1)).toThrow(WalkFault);
  });

  it('refuses an index it cannot read from, saying which', () => {
    const message = (ask: () => unknown): string => {
      try {
        ask();
      } catch (caught) {
        expect(caught).toBeInstanceOf(RangeError);
        return (caught as Error).message;
      }
      return '';
    };
    expect(message(() => codePointAt('ab', 2))).toBe('the UTF-16 index 2 is not before 2');
    expect(message(() => codePointAt('ab', -1))).toBe(
      'the UTF-16 index -1 or 2 is outside the text',
    );
    expect(message(() => codePointBefore('ab', 0))).toBe('the UTF-16 index 0 is not after 0');
    expect(message(() => codePointBefore('ab', 3))).toBe(
      'the UTF-16 index 3 is past the end of the text, 2',
    );
    expect(message(() => nextCodePointIndex('ab', 1.5))).toBe(
      'the UTF-16 index 1.5 or 2 is outside the text',
    );
    expect(() => codePointAt(Uint8Array.of(0x61) as unknown as string, 0)).toThrow(
      new TypeError('text must be a string'),
    );
  });
});
