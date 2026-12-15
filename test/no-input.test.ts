import { describe, expect, it } from 'vitest';
import {
  checkUtf8,
  codePointAt,
  codePointBefore,
  codePointIndex,
  codePointLength,
  codePointName,
  decodeUtf8,
  isLongerThanCodePoints,
  isLongerThanUtf8Bytes,
  isShorterThanCodePoints,
  isShorterThanUtf8Bytes,
  isValidUtf8,
  loneSurrogateIndex,
  nextCodePointIndex,
  previousCodePointIndex,
  utf16Index,
  utf16Length,
  utf8Index,
  utf8Length,
  utf8Refusal,
  Utf8SyntaxError,
} from '../src/index.js';
import { random } from './helpers.js';

/**
 * A refusal holds nothing of the input: no character, no byte, no quotation, no field of the text
 * and no cause. What it says is its reason, its index and a length or a count, and a caller that
 * would show the input has it.
 */

/** Bytes of ASCII letters and digits with bytes of any value among them, so that most are refused. */
function octetRuns(count: number, seed: number): Uint8Array[] {
  const next = random(seed);
  const out: Uint8Array[] = [];
  for (let n = 0; n < count; n++) {
    const octets: number[] = [];
    const length = 1 + Math.floor(next() * 12);
    for (let k = 0; k < length; k++) {
      octets.push(next() < 0.5 ? 0x30 + Math.floor(next() * 42) : Math.floor(next() * 256));
    }
    out.push(Uint8Array.from(octets));
  }
  return out;
}

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
  }
  throw new Error('nothing thrown');
}

describe('a refusal of bytes that are not UTF-8', () => {
  it('says its reason, index and length, and nothing else of the bytes', () => {
    let refused = 0;
    for (const octets of octetRuns(5000, 21)) {
      const refusal = utf8Refusal(octets);
      if (refusal === undefined) continue;
      refused++;
      expect(Object.keys(refusal).sort()).toEqual(['index', 'length', 'reason']);
      const alone = { reason: refusal.reason, index: refusal.index, length: refusal.length };
      const reads = [
        () => decodeUtf8(octets),
        () => {
          checkUtf8(octets);
        },
      ];
      for (const read of reads) {
        const error = thrown(read);
        expect(error).toBeInstanceOf(Utf8SyntaxError);
        expect(Object.keys(error).sort()).toEqual(['index', 'length', 'name', 'reason']);
        expect('cause' in error).toBe(false);
        expect(error.message).toBe(new Utf8SyntaxError(alone).message);
      }
    }
    expect(refused).toBeGreaterThan(1000);
  });

  it('says the same of every byte that is refused for the same reason, index and length', () => {
    const messages = new Set<string>();
    for (let octet = 0x80; octet <= 0xff; octet++) {
      if (octet >= 0xc2 && octet <= 0xf4) continue;
      messages.add(thrown(() => decodeUtf8(Uint8Array.of(0x41, octet))).message);
    }
    expect([...messages]).toEqual(['not UTF-8: the byte at index 1 begins no sequence']);
  });

  it('builds its message from the refusal alone', () => {
    expect(new Utf8SyntaxError({ reason: 'INVALID_START', index: 7, length: 1 }).message).toBe(
      'not UTF-8: the byte at index 7 begins no sequence',
    );
    expect(
      new Utf8SyntaxError({ reason: 'INVALID_CONTINUATION', index: 3, length: 2 }).message,
    ).toBe('not UTF-8: the sequence of 2 bytes at index 3 is not continued at index 5');
    expect(new Utf8SyntaxError({ reason: 'TRUNCATED', index: 0, length: 1 }).message).toBe(
      'not UTF-8: the bytes end inside the sequence of a byte at index 0',
    );
  });
});

describe('an error of a call that cannot be answered', () => {
  const SECRET = 'Zq7Wv3KxPm9';
  const PIECES = Array.from({ length: SECRET.length - 2 }, (_, i) => SECRET.slice(i, i + 3));
  const OCTETS = new TextEncoder().encode(SECRET);

  const calls: readonly (readonly [string, () => unknown])[] = [
    ['codePointAt', () => codePointAt(SECRET, 99)],
    ['codePointBefore', () => codePointBefore(SECRET, 0)],
    ['codePointIndex', () => codePointIndex(SECRET, 99)],
    ['codePointLength', () => codePointLength(SECRET, 0, 99)],
    ['codePointName', () => codePointName(-1)],
    ['nextCodePointIndex', () => nextCodePointIndex(SECRET, 99)],
    ['previousCodePointIndex', () => previousCodePointIndex(SECRET, 0)],
    ['isLongerThanCodePoints', () => isLongerThanCodePoints(SECRET, 0.5)],
    ['isShorterThanCodePoints', () => isShorterThanCodePoints(SECRET, 9, 2, 1)],
    ['isLongerThanUtf8Bytes', () => isLongerThanUtf8Bytes(SECRET, Number.NaN)],
    ['isShorterThanUtf8Bytes', () => isShorterThanUtf8Bytes(SECRET, 0, 99, 1)],
    ['loneSurrogateIndex', () => loneSurrogateIndex(SECRET, 5, 2)],
    ['utf16Index', () => utf16Index(SECRET, 99)],
    ['utf16Index in a range', () => utf16Index(SECRET, 0, 99, 1)],
    ['utf16Length of bytes', () => utf16Length(OCTETS, 0, 99)],
    ['utf8Index', () => utf8Index(OCTETS, 0, 99, 1)],
    ['utf8Length', () => utf8Length(SECRET, -1, 2)],
    ['utf8Refusal', () => utf8Refusal(OCTETS, 0, 99)],
    ['isValidUtf8', () => isValidUtf8(OCTETS, 4, 2)],
    ['decodeUtf8', () => decodeUtf8(OCTETS, 0, 99)],
  ];

  it.each(calls)('of %s names its arguments, and nothing of the text', (_name, call) => {
    const error = thrown(call);
    expect(error).toBeInstanceOf(RangeError);
    expect('cause' in error).toBe(false);
    for (const said of [error.message, ...Object.values(error).map(String)]) {
      for (const piece of PIECES) expect(said).not.toContain(piece);
    }
  });
});
