import {
  checkCodePoint,
  checkIndex,
  checkRange,
  codePointCount,
  codePointOfOctet,
  codePointOfUnit,
  decodedCount,
  hasMergedOctets,
  hasPairs,
  hex,
  isHighSurrogate,
  isLowSurrogate,
  isSurrogate,
  pair,
  rangeAndIndex,
  rangeAndLimit,
  stringLength,
  textLength,
} from './sequences.js';

/**
 * The greatest code point, U+10FFFF.
 *
 * @internal Not exported from the library: no question every port answers alike.
 */
export const MAX_CODE_POINT = 0x10ffff;

/**
 * Whether `value` is a Unicode scalar value: an integer from U+0000 to U+10FFFF that is not a
 * surrogate. These are exactly the code points UTF-8 can encode.
 *
 * @internal Not exported from the library: no question every port answers alike.
 */
export function isScalarValue(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_CODE_POINT && !isSurrogate(value);
}

/**
 * The code point that a surrogate pair encodes.
 *
 * @throws RangeError if `high` is not a high surrogate or `low` not a low one
 *
 * @internal Not exported from the library: no question every port answers alike.
 */
export function codePointOfPair(high: number, low: number): number {
  if (!isHighSurrogate(high) || !isLowSurrogate(low)) {
    throw new RangeError(
      `${hex(high)} and ${hex(low)} are not a high surrogate followed by a low one`,
    );
  }
  return pair(high, low);
}

/**
 * The number of UTF-16 code units `codePoint` takes: 2 above U+FFFF, otherwise 1.
 *
 * @throws RangeError if `codePoint` is not an integer from 0 to U+10FFFF
 *
 * @internal Not exported from the library: no question every port answers alike.
 */
export function utf16LengthOf(codePoint: number): 1 | 2 {
  checkCodePoint(codePoint);
  return codePoint > 0xffff ? 2 : 1;
}

/**
 * The number of UTF-8 bytes `codePoint` takes, 1 to 4. A surrogate, which UTF-8 cannot encode,
 * counts 3: the length of the U+FFFD an encoder writes in its place.
 *
 * @throws RangeError if `codePoint` is not an integer from 0 to U+10FFFF
 *
 * @internal Not exported from the library: no question every port answers alike.
 */
export function utf8LengthOf(codePoint: number): 1 | 2 | 3 | 4 {
  checkCodePoint(codePoint);
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  return codePoint < 0x10000 ? 3 : 4;
}

/**
 * The number of code points in `text`, or in `text` from `from` to `to`.
 *
 * - Of a string, a surrogate pair counts one, and so does an unpaired surrogate: this is
 *   `[...text].length`, without building the array.
 * - Of a `Uint8Array`, read as UTF-8, each well-formed sequence counts one, and so does each
 *   maximal subpart that is not UTF-8: the code points of the text a replacing decoder such as
 *   `TextDecoder` makes, which writes one U+FFFD for each. A byte order mark counts one.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 * @throws RangeError if `from` and `to` are not a range of the text
 */
export function codePointLength(
  text: string | Uint8Array,
  from = 0,
  to: number = textLength(text),
): number {
  checkRange(text, from, to);
  return typeof text === 'string'
    ? codePointCount(text, from, to)
    : decodedCount(text, from, to, false);
}

/**
 * Whether `text`, or `text` from `from` to `to`, holds more than `max` code points, counted as
 * {@link codePointLength} counts them.
 *
 * - Of a string of `n` UTF-16 units, which holds `ceil(n / 2)` to `n` code points, it reads
 *   nothing where `n <= max` or `n > 2 * max`.
 * - Of a `Uint8Array` of `n` bytes read as UTF-8, which holds `ceil(n / 4)` to `n` code points,
 *   it reads nothing where `n <= max` or `n > 4 * max`.
 *
 * Between those, it reads only until the answer is settled. A `max` below zero is answered as
 * arithmetic answers it: every text is longer.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 * @throws RangeError if `max` is not a safe integer, or `from` and `to` are not a range of the
 *   text
 */
export function isLongerThanCodePoints(text: string | Uint8Array, max: number): boolean;
export function isLongerThanCodePoints(
  text: string | Uint8Array,
  from: number,
  to: number,
  max: number,
): boolean;
export function isLongerThanCodePoints(
  text: string | Uint8Array,
  ...args: readonly number[]
): boolean {
  const [from, to, max] = rangeAndLimit(text, args);
  const wanted = to - from - max;
  return typeof text === 'string'
    ? !hasPairs(text, from, to, wanted)
    : !hasMergedOctets(text, from, to, wanted);
}

/**
 * Whether `text`, or `text` from `from` to `to`, holds fewer than `min` code points, counted as
 * {@link codePointLength} counts them. It reads the text no further than
 * {@link isLongerThanCodePoints} does. A `min` of zero or below is answered as arithmetic
 * answers it: no text is shorter.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 * @throws RangeError if `min` is not a safe integer, or `from` and `to` are not a range of the
 *   text
 */
export function isShorterThanCodePoints(text: string | Uint8Array, min: number): boolean;
export function isShorterThanCodePoints(
  text: string | Uint8Array,
  from: number,
  to: number,
  min: number,
): boolean;
export function isShorterThanCodePoints(
  text: string | Uint8Array,
  ...args: readonly number[]
): boolean {
  const [from, to, min] = rangeAndLimit(text, args);
  const wanted = to - from - min + 1;
  return typeof text === 'string'
    ? hasPairs(text, from, to, wanted)
    : hasMergedOctets(text, from, to, wanted);
}

/**
 * The code-point index of the character that the index `index` of `text`, or of its range from
 * `from` to `to`, falls in: of a string, an index in UTF-16 code units; of bytes, an index of a
 * byte of their UTF-8. `index` is into the whole text, from `from` to `to`, `to` answering the
 * range's number of code points; the answer counts from `from`. It is the position a person is
 * told, for an index a string or bytes take.
 *
 * An index inside a character answers that character's index: between the halves of a surrogate
 * pair, the pair's; at a byte after the first of a sequence, the sequence's. So an index stated
 * where a fault is found is worded as the character it falls in, and never refused. A lone
 * surrogate is a code point of its own, and so is each maximal subpart of bytes that is not
 * UTF-8, as {@link codePointLength} counts them.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 * @throws RangeError if `index` is not an integer from `from` to `to`, or `from` and `to` are not
 *   a range of the text
 */
export function codePointIndex(text: string | Uint8Array, index: number): number;
export function codePointIndex(
  text: string | Uint8Array,
  from: number,
  to: number,
  index: number,
): number;
export function codePointIndex(text: string | Uint8Array, ...args: readonly number[]): number {
  const [from, to, index] = rangeAndIndex(text, args);
  if (typeof text === 'string') {
    checkIndex(index, from, to, 'UTF-16');
    return codePointOfUnit(text, from, to, index);
  }
  checkIndex(index, from, to, 'octet');
  return codePointOfOctet(text, from, to, index);
}

/**
 * The code point at `index`, a UTF-16 index: a high surrogate and the low surrogate after it,
 * where that low surrogate is before `to`, are one code point, and a surrogate that pairs with
 * none is answered as itself. A step reads from the index given: at a pair's low half it answers
 * that half, as Java's `Character.codePointAt` does, and is not the rounding of
 * {@link codePointIndex}. Unlike `String.prototype.codePointAt`, the pair is judged within the
 * range, and an index outside it throws rather than answering `undefined`.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `index` is not an integer from 0 to before `to`, or `to` is past the end
 *   of the text
 */
export function codePointAt(text: string, index: number, to: number = stringLength(text)): number {
  checkStep(text, index, to);
  if (index === to) {
    throw new RangeError(`the UTF-16 index ${String(index)} is not before ${String(to)}`);
  }
  const unit = text.charCodeAt(index);
  if (isHighSurrogate(unit) && index + 1 < to) {
    const next = text.charCodeAt(index + 1);
    if (isLowSurrogate(next)) return pair(unit, next);
  }
  return unit;
}

/**
 * The code point that ends just before `index`, a UTF-16 index: a low surrogate and the high
 * surrogate before it, where that high surrogate is at or after `from`, are one code point, and
 * a surrogate that pairs with none is answered as itself. At a pair's low half it answers the
 * high half, as Java's `Character.codePointBefore` does. The range, where one is given, is the
 * side it reads towards and comes before the index, as a bound's and a conversion's does:
 * `codePointBefore(text, from, index)`.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `index` is not an integer after `from` and at most the end of the text,
 *   or `from` is below 0
 */
export function codePointBefore(text: string, ...args: StepBack): number {
  const [from, index] = startAndIndex(args);
  checkStep(text, from, index);
  if (index === from) {
    throw new RangeError(`the UTF-16 index ${String(index)} is not after ${String(from)}`);
  }
  const unit = text.charCodeAt(index - 1);
  if (isLowSurrogate(unit) && index - 2 >= from) {
    const previous = text.charCodeAt(index - 2);
    if (isHighSurrogate(previous)) return pair(previous, unit);
  }
  return unit;
}

/**
 * The UTF-16 index just after the code point at `index`: `index + 2` where a surrogate pair
 * starts there and ends before `to`, and `index + 1` otherwise, at a pair's low half among them.
 * A loop over a text's code points steps by it.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError as {@link codePointAt} does
 */
export function nextCodePointIndex(
  text: string,
  index: number,
  to: number = stringLength(text),
): number {
  return index + (codePointAt(text, index, to) > 0xffff ? 2 : 1);
}

/**
 * The UTF-16 index where the code point ending just before `index` starts: `index - 2` where a
 * surrogate pair ends there and starts at or after `from`, and `index - 1` otherwise, at a pair's
 * low half among them. A loop over a text's code points from its end steps by it. The range,
 * where one is given, comes before the index: `previousCodePointIndex(text, from, index)`.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError as {@link codePointBefore} does
 */
export function previousCodePointIndex(text: string, ...args: StepBack): number {
  const [from, index] = startAndIndex(args);
  return index - (codePointBefore(text, from, index) > 0xffff ? 2 : 1);
}

/** A backward step's arguments: an index, or the range's start and then the index. */
type StepBack = readonly [index: number] | readonly [from: number, index: number];

/** The start and the index of a backward step's arguments, a caller outside the type checker's. */
function startAndIndex(args: readonly number[]): readonly [number, number] {
  if (args.length !== 1 && args.length !== 2) {
    throw new RangeError('expected an index, or from and an index');
  }
  return args.length === 1
    ? [0, args[0] ?? Number.NaN]
    : [args[0] ?? Number.NaN, args[1] ?? Number.NaN];
}

/** Refuses what a step cannot read: a text that is no string, and a range that is none of it. */
function checkStep(text: string, from: number, to: number): void {
  stringLength(text);
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from <= to)) {
    throw new RangeError(`the UTF-16 index ${String(from)} or ${String(to)} is outside the text`);
  }
  if (to > text.length) {
    throw new RangeError(
      `the UTF-16 index ${String(to)} is past the end of the text, ${String(text.length)}`,
    );
  }
}
