/*
 * The scans every public module reads through, and the checks of their arguments. Nothing here
 * is exported from the library, and no public module calls another's public function: each
 * reads through these alone, as the Java's classes read through its package-private Sequences.
 */

/** Whether `unit` is a high (leading) surrogate: U+D800 to U+DBFF. */
export function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

/** Whether `unit` is a low (trailing) surrogate: U+DC00 to U+DFFF. */
export function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/** Whether `value`, a UTF-16 code unit or a code point, is a surrogate: U+D800 to U+DFFF. */
export function isSurrogate(value: number): boolean {
  return value >= 0xd800 && value <= 0xdfff;
}

/** The code point of a surrogate pair already known to be one. */
export function pair(high: number, low: number): number {
  return (high - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
}

/** Whether a surrogate pair starts at `index` and ends before `to`. */
export function isPairAt(text: string, index: number, to: number): boolean {
  return (
    index + 1 < to &&
    isHighSurrogate(text.charCodeAt(index)) &&
    isLowSurrogate(text.charCodeAt(index + 1))
  );
}

/**
 * Whether `value` is a `Uint8Array`, judged as the sibling libraries judge one. A typed array made
 * in another realm, as an iframe or a `vm` context, is none, its prototype being that realm's.
 */
export function isOctets(value: unknown): value is Uint8Array {
  return ArrayBuffer.isView(value) && value instanceof Uint8Array;
}

/**
 * The length of a string or of bytes, the end of a range where none is given. Refuses anything
 * else with the library's own error, before a property of it is read.
 */
export function textLength(text: unknown): number {
  if (typeof text === 'string' || isOctets(text)) return text.length;
  throw new TypeError('text must be a string or a Uint8Array');
}

/** The length of a string, refusing anything else as {@link textLength} does. */
export function stringLength(text: unknown): number {
  if (typeof text === 'string') return text.length;
  throw new TypeError('text must be a string');
}

/** The length of bytes, refusing anything else as {@link textLength} does. */
export function octetsLength(octets: unknown): number {
  if (isOctets(octets)) return octets.length;
  throw new TypeError('octets must be a Uint8Array');
}

/**
 * Refuses a range that is not one of `text`: `from` and `to` must be integers with
 * `0 <= from <= to <= text.length`. Refuses a text that is neither a string nor a `Uint8Array`.
 */
export function checkRange(text: string | Uint8Array, from: number, to: number): void {
  textLength(text);
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from <= to)) {
    throw new RangeError(`[${String(from)}, ${String(to)}) is not a range`);
  }
  if (to > text.length) {
    throw new RangeError(
      `[${String(from)}, ${String(to)}) is out of bounds for length ${String(text.length)}`,
    );
  }
}

/** Refuses a text that is not a string, and a range that is not one of it. */
export function checkString(text: string, from: number, to: number): void {
  stringLength(text);
  checkRange(text, from, to);
}

/** Refuses bytes that are not a `Uint8Array`, and a range that is not one of them. */
export function checkOctets(octets: Uint8Array, from: number, to: number): void {
  octetsLength(octets);
  checkRange(octets, from, to);
}

/** Refuses a value that is not a code point: an integer from 0 to U+10FFFF. */
export function checkCodePoint(codePoint: number): void {
  if (!(Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff)) {
    throw new RangeError(`${String(codePoint)} is not a code point`);
  }
}

/**
 * The range and the limit of a bounded check's arguments, `(limit)` or `(from, to, limit)`,
 * checked. A limit is any safe integer, a negative one included.
 */
export function rangeAndLimit(
  text: string | Uint8Array,
  args: readonly number[],
): readonly [number, number, number] {
  if (args.length !== 1 && args.length !== 3) {
    throw new RangeError('expected a limit, or from, to and a limit');
  }
  const [from, to, limit] =
    args.length === 1 ? [0, textLength(text), args[0] ?? Number.NaN] : [args[0], args[1], args[2]];
  checkRange(text, from ?? Number.NaN, to ?? Number.NaN);
  if (!(limit !== undefined && Number.isSafeInteger(limit))) {
    throw new RangeError(`a limit must be a safe integer, not ${String(limit)}`);
  }
  return [from ?? 0, to ?? 0, limit];
}

/**
 * The range and the index of a conversion's arguments, `(index)` or `(from, to, index)`, the
 * range checked. The index is the conversion's to check, against what it counts.
 */
export function rangeAndIndex(
  text: string | Uint8Array,
  args: readonly number[],
): readonly [number, number, number] {
  if (args.length !== 1 && args.length !== 3) {
    throw new RangeError('expected an index, or from, to and an index');
  }
  const [from, to, index] =
    args.length === 1 ? [0, textLength(text), args[0]] : [args[0], args[1], args[2]];
  checkRange(text, from ?? Number.NaN, to ?? Number.NaN);
  // Adding 0 writes -0 as 0, so that no conversion answers -0.
  return [(from ?? 0) + 0, (to ?? 0) + 0, (index ?? Number.NaN) + 0];
}

/*
 * Strings. A text of `n` UTF-16 units holds `ceil(n / 2)` to `n` code points and `n` to `3n`
 * UTF-8 bytes, so a bounded scan settles from `n` alone where it can, and otherwise reads only
 * until the units left can no longer change the answer.
 */

/** The code points of a checked range: its units less its surrogate pairs. */
export function codePointCount(text: string, from: number, to: number): number {
  let length = to - from;
  for (let i = from; i + 1 < to; i++) {
    if (isPairAt(text, i, to)) {
      length--;
      i++;
    }
  }
  return length;
}

/**
 * Refuses an index that is not an integer from `least` to `most`: below the start or past the
 * end of what it counts, the one refusal of a conversion between units.
 */
export function checkIndex(index: number, least: number, most: number, unit: string): void {
  if (!(Number.isInteger(index) && index >= least && index <= most)) {
    throw new RangeError(
      `the ${unit} index ${String(index)} is outside ${String(least)} to ${String(most)}`,
    );
  }
}

/**
 * The index at which the code point `count` code points after `from` starts in a checked range,
 * `to` where that is its end, or -1 where the range holds fewer.
 */
export function unitOfCodePoint(text: string, from: number, to: number, count: number): number {
  let i = from;
  for (let n = 0; n < count; n++) {
    if (i >= to) return -1;
    i += isPairAt(text, i, to) ? 2 : 1;
  }
  return i;
}

/**
 * The code points of a checked range from `from` to the start of the one that the index `index`,
 * from `from` to `to`, falls in: between a pair's halves, the pair's.
 */
export function codePointOfUnit(text: string, from: number, to: number, index: number): number {
  const start = index > from && isPairAt(text, index - 1, to) ? index - 1 : index;
  return codePointCount(text, from, start);
}

/**
 * Whether a checked range holds at least `wanted` surrogate pairs. The loop ends where the units
 * left could not hold the pairs still wanted.
 */
export function hasPairs(text: string, from: number, to: number, wanted: number): boolean {
  let still = wanted;
  for (let i = from; still > 0 && 2 * still <= to - i; i++) {
    if (isPairAt(text, i, to)) {
      still--;
      i++;
    }
  }
  return still <= 0;
}

/** The UTF-8 bytes of a checked range; an unpaired surrogate counts 3, as U+FFFD. */
export function utf8Count(text: string, from: number, to: number): number {
  let length = to - from;
  for (let i = from; i < to; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0x800) {
      length += 2;
      if (isPairAt(text, i, to)) i++;
    } else if (unit >= 0x80) {
      length++;
    }
  }
  return length;
}

/**
 * Whether the UTF-8 of a checked range holds at least `wanted` more bytes than the range has
 * units. A unit from U+0080 to U+07FF is one more, any other above U+007F two more, and a pair
 * two more than its two units. The loop ends where the units left could not make up what is
 * still wanted.
 */
export function hasWideUnits(text: string, from: number, to: number, wanted: number): boolean {
  let still = wanted;
  for (let i = from; still > 0 && still <= 2 * (to - i); i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0x800) {
      still -= 2;
      if (isPairAt(text, i, to)) i++;
    } else if (unit >= 0x80) {
      still--;
    }
  }
  return still <= 0;
}

/** The index of the first unpaired surrogate of a checked range, or -1 where there is none. */
export function loneSurrogateAt(text: string, from: number, to: number): number {
  for (let i = from; i < to; i++) {
    const unit = text.charCodeAt(i);
    if (isPairAt(text, i, to)) {
      i++;
    } else if (isSurrogate(unit)) {
      return i;
    }
  }
  return -1;
}

/*
 * UTF-8 bytes. A sequence is judged by its first byte, then each byte after it against the range
 * the Unicode Standard allows in its place (section 3.9, Table 3-7). Of `n` bytes, the text holds
 * `ceil(n / 4)` to `n` code points.
 */

/**
 * A refused sequence packed as a negative number: its reason (0 `INVALID_START`, 1
 * `INVALID_CONTINUATION`, 2 `TRUNCATED`) and its length, the maximal subpart's.
 */
function refused(reason: number, length: number): number {
  return -1 - ((reason << 3) | length);
}

/** The reason, 0 to 2, of a refused sequence {@link sequenceAt} packed. */
export function refusedReason(sequence: number): number {
  return (-1 - sequence) >> 3;
}

/** The length in bytes of a sequence {@link sequenceAt} packed, well formed or refused. */
export function sequenceLength(sequence: number): number {
  return (sequence < 0 ? -1 - sequence : sequence) & 7;
}

/**
 * The sequence starting at `index`, read no further than `to`: its code point shifted left by
 * three bits with its length below them where it is well formed, or a negative number from
 * {@link refused}. A number rather than an object, so a long text is read without allocating.
 */
export function sequenceAt(octets: Uint8Array, index: number, to: number): number {
  const lead = octets[index] ?? 0;
  if (lead < 0x80) return (lead << 3) | 1;
  if (lead < 0xc2 || lead >= 0xf5) return refused(0, 1);
  const length = lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
  if (index + 1 >= to) return refused(2, 1);
  const second = octets[index + 1] ?? 0;
  if ((second & 0xc0) !== 0x80) return refused(1, 1);
  if (
    (lead === 0xe0 && second < 0xa0) ||
    (lead === 0xed && second > 0x9f) ||
    (lead === 0xf0 && second < 0x90) ||
    (lead === 0xf4 && second > 0x8f)
  ) {
    return refused(1, 1);
  }
  let codePoint = ((lead & (0xff >> (length + 1))) << 6) | (second & 0x3f);
  for (let k = 2; k < length; k++) {
    if (index + k >= to) return refused(2, k);
    const next = octets[index + k] ?? 0;
    if ((next & 0xc0) !== 0x80) return refused(1, k);
    codePoint = (codePoint << 6) | (next & 0x3f);
  }
  return (codePoint << 3) | length;
}

/**
 * The sequence starting at `index`, as {@link sequenceAt} packs it, but U+FFFD where it is a
 * maximal subpart that is not UTF-8.
 */
export function replacedSequenceAt(octets: Uint8Array, index: number, to: number): number {
  const sequence = sequenceAt(octets, index, to);
  return sequence < 0 ? (0xfffd << 3) | sequenceLength(sequence) : sequence;
}

/**
 * The fewest octets a range must hold for {@link asciiEnd} to read it a word at a time: below it,
 * making the word view costs more than reading octet by octet saves.
 */
const WORDS_FROM = 64;

/**
 * The bytes of `octets` as words of four, from the first octet at a multiple of four in the
 * buffer, so that one word holds four octets; `undefined` for a range too short to gain by it.
 * The word's order of octets is the platform's, which no use of it depends on: a word is only
 * asked whether any of its four octets is 0x80 or above.
 */
function wordsOf(octets: Uint8Array, from: number, to: number): Uint32Array | undefined {
  if (to - from < WORDS_FROM) return undefined;
  const skip = (4 - (octets.byteOffset & 3)) & 3;
  if (octets.length < skip + 4) return undefined;
  return new Uint32Array(octets.buffer, octets.byteOffset + skip, (octets.length - skip) >>> 2);
}

/**
 * The index of the first octet at `index` or after it, before `to`, that is 0x80 or above, or
 * `to`: the end of a run of ASCII. With `words` it reads four octets at once where they are
 * aligned, which is what makes a long run of ASCII fast.
 */
function asciiEnd(
  octets: Uint8Array,
  words: Uint32Array | undefined,
  index: number,
  to: number,
): number {
  let i = index;
  if (words !== undefined) {
    const skip = (4 - (octets.byteOffset & 3)) & 3;
    while (i < to && ((i - skip) & 3) !== 0) {
      if ((octets[i] ?? 0) >= 0x80) return i;
      i++;
    }
    if (i >= skip) {
      let w = (i - skip) >>> 2;
      // Sixteen octets a step while they are all ASCII, then four, then one.
      for (; i + 16 <= to; w += 4, i += 16) {
        const any =
          (words[w] ?? 0) | (words[w + 1] ?? 0) | (words[w + 2] ?? 0) | (words[w + 3] ?? 0);
        if ((any & 0x80808080) !== 0) break;
      }
      for (; i + 4 <= to; w++, i += 4) {
        if (((words[w] ?? 0) & 0x80808080) !== 0) break;
      }
    }
  }
  while (i < to && (octets[i] ?? 0) < 0x80) i++;
  return i;
}

/** The index of the first sequence of a checked range that is not UTF-8, or -1. */
export function firstRefusedAt(octets: Uint8Array, from: number, to: number): number {
  const words = wordsOf(octets, from, to);
  for (let i = from; i < to;) {
    if ((octets[i] ?? 0) < 0x80) {
      i = asciiEnd(octets, words, i + 1, to);
      continue;
    }
    const sequence = sequenceAt(octets, i, to);
    if (sequence < 0) return i;
    i += sequence & 7;
  }
  return -1;
}

/**
 * The code points, or with `units` the UTF-16 code units, of the text that a checked range of
 * bytes encodes, each maximal subpart that is not UTF-8 counting as one U+FFFD.
 */
export function decodedCount(octets: Uint8Array, from: number, to: number, units: boolean): number {
  const words = wordsOf(octets, from, to);
  let length = 0;
  for (let i = from; i < to;) {
    if ((octets[i] ?? 0) < 0x80) {
      const end = asciiEnd(octets, words, i + 1, to);
      length += end - i;
      i = end;
      continue;
    }
    const sequence = sequenceAt(octets, i, to);
    length += units && sequence >= 0 && (sequence & 7) === 4 ? 2 : 1;
    i += sequenceLength(sequence);
  }
  return length;
}

/** The length of the sequence, or of the maximal subpart that is not UTF-8, at `index`. */
function stepAt(octets: Uint8Array, index: number, to: number): number {
  return (octets[index] ?? 0) < 0x80 ? 1 : sequenceLength(sequenceAt(octets, index, to));
}

/**
 * The index of the first byte of the code point `count` code points after `from` in a checked
 * range of bytes, each maximal subpart that is not UTF-8 counting one, `to` where that is its end,
 * or -1 where the range holds fewer.
 */
export function octetOfCodePoint(
  octets: Uint8Array,
  from: number,
  to: number,
  count: number,
): number {
  let i = from;
  for (let n = 0; n < count; n++) {
    if (i >= to) return -1;
    i += stepAt(octets, i, to);
  }
  return i;
}

/**
 * The code points of a checked range of bytes from `from` to the start of the sequence, or the
 * maximal subpart that is not UTF-8, that the index `index`, from `from` to `to`, falls in.
 */
export function codePointOfOctet(
  octets: Uint8Array,
  from: number,
  to: number,
  index: number,
): number {
  let n = 0;
  for (let i = from; i < to; n++) {
    i += stepAt(octets, i, to);
    if (index < i) return n;
  }
  return n;
}

/**
 * Whether a checked range of bytes holds at least `wanted` more bytes than code points, each
 * maximal subpart that is not UTF-8 counting as one code point. A sequence or subpart of `L`
 * bytes is `L - 1` more, and at most three of any four bytes can be, so the loop ends where the
 * bytes left could not make up what is still wanted.
 */
export function hasMergedOctets(
  octets: Uint8Array,
  from: number,
  to: number,
  wanted: number,
): boolean {
  let still = wanted;
  for (let i = from; still > 0 && still <= Math.floor((3 * (to - i)) / 4);) {
    if ((octets[i] ?? 0) < 0x80) {
      i++;
      continue;
    }
    const length = sequenceLength(sequenceAt(octets, i, to));
    still -= length - 1;
    i += length;
  }
  return still <= 0;
}

/** `U+XXXX`, at least four upper-case hexadecimal digits, or the value as written. */
export function hex(value: number): string {
  return Number.isInteger(value) && value >= 0
    ? `U+${value.toString(16).toUpperCase().padStart(4, '0')}`
    : String(value);
}
