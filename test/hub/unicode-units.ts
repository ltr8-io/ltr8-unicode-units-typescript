import {
  checkUtf8,
  codePointAt,
  codePointBefore,
  codePointIndex,
  codePointLength,
  codePointName,
  decodeUtf8,
  escape,
  isLongerThanCodePoints,
  isLongerThanUtf8Bytes,
  isShorterThanCodePoints,
  isShorterThanUtf8Bytes,
  isValidUtf8,
  loneSurrogateIndex,
  nextCodePointIndex,
  previousCodePointIndex,
  quote,
  utf16Index,
  utf16Length,
  utf8Index,
  utf8Length,
  utf8Refusal,
  Utf8SyntaxError,
} from '../../src/index.js';
import * as PACKAGE from '../../src/index.js';
import {
  type Adapter,
  type Counts,
  type FormatAdapter,
  type HubCase,
  type Json,
  type Listing,
  type Options,
  type PackageExports,
  type PortRefusal,
  describeThrown,
  jsonDiffers,
  outcomeOf,
  recorded,
  refusalFigures,
  type ReadEntry,
  type Text,
} from './suite.js';

/**
 * ltr8-unicode-units' adapter for the shared reader of `suite.ts`. The library is functions over
 * a text and a range, and no format: each format of the hub's README is answered by an object the
 * adapter makes of a case's option, the limit, the index or the code point the question is asked
 * of, whose members are named for the package's functions they call, each through
 * {@link recorded}. A member takes what the reader gives a read, the text and a range, and puts
 * the option where the function takes it: last, after the range, as `(text, from, to, max)`.
 *
 * Every format that reads octets is asked again by an object of its own, by the library's own
 * scan, with no `TextDecoder` on the host; a string is passed through it as it is. The octets are
 * also given in a `Buffer` and in a view of a `SharedArrayBuffer`, as the host's other forms of
 * octets (`octetForms`), by each object.
 */

type Member = (...args: unknown[]) => unknown;

const NO_OPTION: Listing = {
  options: [],
  reasons: {},
  constraints: [],
  writes: false,
  writesValue: false,
};
const OUT_OF_RANGE = { OUT_OF_RANGE: false };

/** A format that answers whether: a bound, of the option that is its limit. */
function whether(option: string): Listing {
  return { ...NO_OPTION, options: [option], answersWhether: true };
}

/** A format that answers of an option, refused `OUT_OF_RANGE` where the option is no answer. */
function ofOption(option: string): Listing {
  return { ...NO_OPTION, options: [option], reasons: OUT_OF_RANGE };
}

/**
 * Characters about a range. A lone high surrogate before it and a lone low one after it, which a
 * read that took its range for the whole string would pair with a case's own halves; a character
 * beyond U+FFFF, which a read from the string's start counts as one code point of two units; and
 * ASCII outside them, so that a range's octets begin and end at characters.
 */
const AROUND = { before: 'x\u{1F600}\uD800', after: '\uDC00-0' } as const;

/**
 * Octets about a range: a continuation octet that begins no sequence before it, and one after it
 * that would continue a sequence the range ends inside. A read of the larger octets from their
 * start refuses what the range accepts, and one to their end accepts what it refuses.
 */
const AROUND_OCTETS = { before: Uint8Array.of(0x78, 0x80), after: Uint8Array.of(0xbf, 0x2d) };

/** The integer option a case sets, which every case of the format sets. */
function option(options: Options | undefined, name: string): number {
  const value = options?.[name];
  if (typeof value !== 'number') throw new TypeError(`the case sets no integer ${name}`);
  return value;
}

/** The library's refusal in what a read threw: a `Utf8SyntaxError`, or an index's `RangeError`. */
function refusalOf(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof Utf8SyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...refusalFigures(thrown) };
  }
  // The hub's docs/surface.md reads a `RangeError` of an index or a code point as `OUT_OF_RANGE`.
  if (thrown instanceof RangeError) {
    return { kind: 'syntax', name: 'OUT_OF_RANGE', ...refusalFigures(thrown) };
  }
  return undefined;
}

/**
 * The fields of a refusal `utf8Refusal` answers as data, and no other: the reader holds a thrown
 * refusal's own fields to `refusalFields`, and the adapter holds one answered as data to these.
 */
const ANSWERED_FIELDS = ['index', 'length', 'reason'];

/**
 * A refusal `utf8Refusal` answers, as data, with the figures it holds; none where it holds a field
 * beside its reason, its index and its length, which may hold something of the input.
 */
function answeredRefusal(answer: object): PortRefusal | undefined {
  const fields = Reflect.ownKeys(answer).map(String).sort();
  if (fields.join() !== ANSWERED_FIELDS.join()) return undefined;
  const reason: unknown = Reflect.get(answer, 'reason');
  return {
    kind: 'syntax',
    name: typeof reason === 'string' ? reason : String(reason),
    ...refusalFigures(answer),
  };
}

/** The length of the maximal subpart a raising read's refusal holds, or 0 where it reads. */
export function subpartOf(read: () => unknown): number {
  try {
    read();
    return 0;
  } catch (thrown) {
    if (thrown instanceof Utf8SyntaxError) return thrown.length;
    throw thrown;
  }
}

/** The object of a format: its members, named for the functions they call, frozen. */
function members(of: Readonly<Record<string, Member>>): object {
  return Object.freeze({ ...of });
}

/** `fn` of a text whole, or of its range, `(text)` or `(text, from, to)`. */
function plain(fn: (text: never, from?: number, to?: number) => unknown): Member {
  const call = fn as (...args: unknown[]) => unknown;
  return (text, from, to) =>
    from === undefined ? recorded(call, text) : recorded(call, text, from, to);
}

/** `fn` of a text and the option last, `(text, last)` or `(text, from, to, last)`. */
function withLast(fn: (...args: never) => unknown, last: () => number): Member {
  const call = fn as (...args: unknown[]) => unknown;
  return (text, from, to) =>
    from === undefined ? recorded(call, text, last()) : recorded(call, text, from, to, last());
}

/**
 * `fn` of a text and an index of its own unit, which a range's start moves (the README's
 * Indexes): `(text, index)` or `(text, from, to, from + index)`.
 */
function unitIndexed(fn: (...args: never) => number, index: () => number): Member {
  const call = fn as (...args: unknown[]) => number;
  return (text, from, to) =>
    from === undefined
      ? recorded(call, text, index())
      : recorded(call, text, from, to, (from as number) + index());
}

/**
 * `fn` of a text and a code-point index, which counts from a range's start, answering an index of
 * the text's own unit, which the range's start is taken from.
 */
function unitAnswered(fn: (...args: never) => number, codePoint: () => number): Member {
  const call = fn as (...args: unknown[]) => number;
  return (text, from, to) =>
    from === undefined
      ? recorded(call, text, codePoint())
      : recorded(call, text, from, to, codePoint()) - (from as number);
}

/** A read of every case, the library refusing as it throws. */
function read(name: string, more: Omit<ReadEntry, 'name' | 'kind'> = {}): ReadEntry {
  return { name, kind: 'raising', ...more };
}

/** A format of `listing`, its object made of its option by `make`, asking `reads`. */
function format(
  factory: string,
  listing: Listing,
  reads: readonly ReadEntry[],
  make: (options: Options | undefined) => Readonly<Record<string, Member>>,
  more: Partial<FormatAdapter> = {},
): FormatAdapter {
  return {
    listing,
    factory,
    factoryExported: false,
    callerRefusals: false,
    make: (options, caller) => {
      if (caller) throw new TypeError(`${factory} takes no caller's refusal`);
      return members(make(options));
    },
    // No case of the suite is refused for its options, and the library takes none: a negative
    // limit or index is answered. Making throws only the adapter's TypeError, where a case sets
    // no integer the format asks.
    optionsRefusal: TypeError,
    // Each member calls the export it is named for.
    reads: reads.map((entry) => ({ ...entry, exported: entry.exported ?? entry.name })),
    refusal: refusalOf,
    around: AROUND,
    aroundOctets: AROUND_OCTETS,
    ...more,
  };
}

const TEXT_ALONE = { readsOctets: false } as const;
const OCTETS_ALONE = { readsStrings: false } as const;

/** A code-points bound, of a text and of octets, or a UTF-8 bound, of a text alone. */
function bound(
  factory: string,
  name: string,
  fn: (...args: never) => boolean,
  limit: 'max' | 'min',
  more: Partial<FormatAdapter> = {},
): FormatAdapter {
  return format(
    factory,
    whether(limit),
    [{ name, kind: 'whether' }],
    (options) => ({ [name]: withLast(fn, () => option(options, limit)) }),
    more,
  );
}

/** Whether a step's case is asked of a range: where its index is within the case's text. */
function withinText(c: HubCase): boolean {
  const index = c.options?.index;
  return typeof index === 'number' && index >= 0 && index <= (c.input?.length ?? 0);
}

/**
 * A step forward, `(text, index)`, or of the text from a range's start, `(text, index, to)`, the
 * reader giving that text and the range's end alone: its index and its answer count from there.
 */
function forward(fn: (...args: never) => number, index: () => number): Member {
  const call = fn as (...args: unknown[]) => number;
  return (text, to) =>
    to === undefined ? recorded(call, text, index()) : recorded(call, text, index(), to);
}

/**
 * A step back, `(text, index)`, or of the text to a range's end, `(text, from, from + index)`, the
 * reader giving that text and the range's start alone; an index it answers is taken from there.
 */
function backward(
  fn: (...args: never) => number,
  index: () => number,
  answersIndex: boolean,
): Member {
  const call = fn as (...args: unknown[]) => number;
  return (text, from) => {
    if (from === undefined) return recorded(call, text, index());
    const start = from as number;
    const answer = recorded(call, text, start, start + index());
    return answersIndex ? answer - start : answer;
  };
}

/** A step, by the end of a range it takes; its cases asked of a range where the README says. */
function step(
  factory: string,
  name: string,
  fn: (...args: never) => number,
  takes: 'from' | 'to',
  answersIndex: boolean,
): FormatAdapter {
  return format(
    factory,
    ofOption('index'),
    [read(name, { takes })],
    (options) => {
      const index = () => option(options, 'index');
      return { [name]: takes === 'to' ? forward(fn, index) : backward(fn, index, answersIndex) };
    },
    { ...TEXT_ALONE, rangedCase: withinText },
  );
}

/**
 * The differences of a case of `code-point-name` from what `name` answers of its code point: the
 * name accepted, or `OUT_OF_RANGE` at no index, refused by a `RangeError` that holds no field.
 */
export function nameDifferences(name: (codePoint: number) => string): (c: HubCase) => string[] {
  return (c) => {
    const at = `code-point-name.${name.name}(${JSON.stringify(c.options?.code_point ?? null)})`;
    const outcome = outcomeOf(() => recorded(name, option(c.options, 'code_point')));
    if (c.refused === undefined) {
      if ('thrown' in outcome) return [`${at} threw ${describeThrown(outcome.thrown)}`];
      const differs = jsonDiffers(outcome.value, c.accepted ?? '');
      return differs === undefined ? [] : [`${at} answered ${differs}`];
    }
    if ('value' in outcome) {
      return [`${at} answered ${JSON.stringify(outcome.value)}, expected a refusal`];
    }
    const thrown = outcome.thrown;
    const stated = c.refused.reason === 'OUT_OF_RANGE' && c.refused.index === undefined;
    if (!(thrown instanceof RangeError) || !stated) {
      return [
        `${at} refused with ${describeThrown(thrown)}, expected ${JSON.stringify(c.refused)}`,
      ];
    }
    // A RangeError of the library holds no field of its own, as refusalFields states.
    const fields = Reflect.ownKeys(thrown).filter((key) => key !== 'stack' && key !== 'message');
    return fields.length === 0 ? [] : [`${at}'s refusal holds ${fields.map(String).join(', ')}`];
  };
}

/** The library's refusal of UTF-8 octets, answered as data. */
const UTF8_REFUSAL: ReadEntry = { name: 'utf8Refusal', kind: 'refusal', refusal: answeredRefusal };

const FORMATS: Readonly<Record<string, FormatAdapter>> = {
  'code-points': format('code-points', NO_OPTION, [read('codePointLength')], () => ({
    codePointLength: plain(codePointLength),
  })),
  'utf16-units': format(
    'utf16-units',
    NO_OPTION,
    [read('utf16Length')],
    () => ({ utf16Length: plain(utf16Length) }),
    OCTETS_ALONE,
  ),
  'utf8-octets': format(
    'utf8-octets',
    NO_OPTION,
    [read('utf8Length')],
    () => ({ utf8Length: plain(utf8Length) }),
    TEXT_ALONE,
  ),
  'code-points-more-than': bound(
    'code-points-more-than',
    'isLongerThanCodePoints',
    isLongerThanCodePoints,
    'max',
  ),
  'code-points-fewer-than': bound(
    'code-points-fewer-than',
    'isShorterThanCodePoints',
    isShorterThanCodePoints,
    'min',
  ),
  'utf8-octets-more-than': bound(
    'utf8-octets-more-than',
    'isLongerThanUtf8Bytes',
    isLongerThanUtf8Bytes,
    'max',
    TEXT_ALONE,
  ),
  'utf8-octets-fewer-than': bound(
    'utf8-octets-fewer-than',
    'isShorterThanUtf8Bytes',
    isShorterThanUtf8Bytes,
    'min',
    TEXT_ALONE,
  ),
  'first-lone-surrogate': format(
    'first-lone-surrogate',
    NO_OPTION,
    [
      read('loneSurrogateIndex', {
        // -1 is none, and any other answer an index of the text, as the case states one.
        answer: (answer, index) => (answer === -1 ? {} : { index: index(answer as number) }),
      }),
    ],
    () => ({ loneSurrogateIndex: plain(loneSurrogateIndex) }),
    TEXT_ALONE,
  ),
  'utf8-text': format(
    'utf8-text',
    {
      ...NO_OPTION,
      reasons: { INVALID_START: true, INVALID_CONTINUATION: true, TRUNCATED: true },
    },
    [
      read('decodeUtf8'),
      // A check answers nothing of octets it accepts, and makes no text.
      read('checkUtf8', { answer: (answer) => answer === undefined, expected: () => true }),
      { name: 'isValidUtf8', kind: 'whether' },
      UTF8_REFUSAL,
    ],
    () => ({
      decodeUtf8: plain(decodeUtf8),
      checkUtf8: plain(checkUtf8),
      isValidUtf8: plain(isValidUtf8),
      utf8Refusal: plain(utf8Refusal),
    }),
    OCTETS_ALONE,
  ),
  // The length of a refusal's maximal subpart, from each of the library's refusals: raised by a
  // decode and by a check, and answered as data.
  'utf8-maximal-subpart': format(
    'utf8-maximal-subpart',
    NO_OPTION,
    [read('decodeUtf8'), read('checkUtf8'), read('utf8Refusal')],
    () => {
      const decode = plain(decodeUtf8);
      const check = plain(checkUtf8);
      const refusal = plain(utf8Refusal);
      return {
        decodeUtf8: (...args) => subpartOf(() => decode(...args)),
        checkUtf8: (...args) => subpartOf(() => check(...args)),
        utf8Refusal: (...args) => {
          const answer = refusal(...args);
          return answer === undefined ? 0 : (Reflect.get(answer as object, 'length') as unknown);
        },
      };
    },
    OCTETS_ALONE,
  ),
  quotation: format('quotation', NO_OPTION, [read('quote')], () => ({ quote: plain(quote) })),
  escape: format('escape', NO_OPTION, [read('escape')], () => ({ escape: plain(escape) })),
  'utf16-index-of-code-point': format(
    'utf16-index-of-code-point',
    ofOption('index'),
    [read('utf16Index')],
    (options) => ({ utf16Index: unitAnswered(utf16Index, () => option(options, 'index')) }),
    TEXT_ALONE,
  ),
  'code-point-index-of-utf16': format(
    'code-point-index-of-utf16',
    ofOption('index'),
    [read('codePointIndex')],
    (options) => ({ codePointIndex: unitIndexed(codePointIndex, () => option(options, 'index')) }),
    TEXT_ALONE,
  ),
  'octet-index-of-code-point': format(
    'octet-index-of-code-point',
    ofOption('index'),
    [read('utf8Index')],
    (options) => ({ utf8Index: unitAnswered(utf8Index, () => option(options, 'index')) }),
    OCTETS_ALONE,
  ),
  'code-point-index-of-octet': format(
    'code-point-index-of-octet',
    ofOption('index'),
    [read('codePointIndex')],
    (options) => ({ codePointIndex: unitIndexed(codePointIndex, () => option(options, 'index')) }),
    OCTETS_ALONE,
  ),
  // It reads no text: each case's subject is the empty text, which nothing reads. The adapter's
  // `more` asks the package the name of the case's code point.
  'code-point-name': format(
    'code-point-name',
    { ...ofOption('code_point'), readsText: false },
    [],
    () => ({}),
    { ...TEXT_ALONE, more: nameDifferences(codePointName), moreRequired: () => ['codePointName'] },
  ),
  'code-point-at': step('code-point-at', 'codePointAt', codePointAt, 'to', false),
  'next-code-point-index': step(
    'next-code-point-index',
    'nextCodePointIndex',
    nextCodePointIndex,
    'to',
    true,
  ),
  'code-point-before': step('code-point-before', 'codePointBefore', codePointBefore, 'from', false),
  'previous-code-point-index': step(
    'previous-code-point-index',
    'previousCodePointIndex',
    previousCodePointIndex,
    'from',
    true,
  ),
};

// ── the other ways octets are read ─────────────────────────────────────────────────────────

/** Calls `run` on a host with no `TextDecoder`, so that a decode reads by the library's scan. */
export function withoutDecoder<T>(run: () => T): T {
  const held = Object.getOwnPropertyDescriptor(globalThis, 'TextDecoder');
  Object.defineProperty(globalThis, 'TextDecoder', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    return run();
  } finally {
    if (held === undefined) Reflect.deleteProperty(globalThis, 'TextDecoder');
    else Object.defineProperty(globalThis, 'TextDecoder', held);
  }
}

/**
 * Octets copied into memory made by `make`, with the buffer they are a view of: a view keeps its
 * offset and the octets about it, and a range its larger array.
 */
function copiedInto(
  make: (length: number) => ArrayBufferLike,
  view: (buffer: ArrayBufferLike, offset: number, length: number) => Uint8Array,
): (octets: Uint8Array) => Uint8Array {
  return (octets) => {
    const buffer = make(octets.buffer.byteLength);
    // The whole of the buffer the octets are a view of, so that the octets about them come too.
    new Uint8Array(buffer).set(new Uint8Array(octets.buffer, 0, octets.buffer.byteLength));
    return view(buffer, octets.byteOffset, octets.length);
  };
}

/** Octets in a Node `Buffer`, a `Uint8Array` of its own class. */
export const inBuffer = copiedInto(
  (length) => new ArrayBuffer(length),
  (buffer, offset, length) => Buffer.from(buffer as ArrayBuffer, offset, length),
);

/** Octets in a view of a `SharedArrayBuffer`. */
export const inSharedMemory = copiedInto(
  (length) => new SharedArrayBuffer(length),
  (buffer, offset, length) => new Uint8Array(buffer, offset, length),
);

/**
 * `fa` asked another way, as a further object of its format: each member of each object it makes
 * given its octets as `convert` makes them, a string as it is, and called inside `around`.
 */
export function asked(
  fa: FormatAdapter,
  factory: string,
  convert: (octets: Uint8Array) => Uint8Array,
  around: <T>(run: () => T) => T = (run) => run(),
): FormatAdapter {
  const { also: _also, ...one } = fa;
  return {
    ...one,
    factory,
    make: (options, caller) => {
      const made = fa.make(options, caller);
      const out: Record<string, Member> = {};
      for (const name of Object.keys(made)) {
        const member = Reflect.get(made, name) as Member;
        out[name] = (text, ...rest) =>
          around(() => member(text instanceof Uint8Array ? convert(text) : text, ...rest));
      }
      return Object.freeze(out);
    },
  };
}

/**
 * A view of `octets` among the octets about a range, which are no UTF-8, so that a read of a
 * `Buffer` or of shared memory past the view is seen as a read of a view of a `Uint8Array` is.
 */
export function amongOctets(octets: Uint8Array): Uint8Array {
  const { before, after } = AROUND_OCTETS;
  const among = Uint8Array.from([...before, ...octets, ...after]);
  return among.subarray(before.length, before.length + octets.length);
}

/**
 * The host's other forms of octets, each asked of every read of octets as a `Uint8Array` is, at
 * the offset the octets stand at in their buffer.
 */
const OCTET_FORMS = [
  { name: 'a Buffer', make: (octets: Uint8Array) => inBuffer(amongOctets(octets)) },
  {
    name: 'a view of shared memory',
    make: (octets: Uint8Array) => inSharedMemory(amongOctets(octets)),
  },
];

/**
 * `fa` with the host's other forms of octets, and the object that answers its format beside it by
 * the scan alone, where it reads octets.
 */
function others(fa: FormatAdapter): FormatAdapter {
  if (fa.readsOctets === false) return fa;
  const forms = { ...fa, octetForms: OCTET_FORMS };
  return {
    ...forms,
    also: [asked(forms, 'by the scan alone', (octets) => octets, withoutDecoder)],
  };
}

// ── what the README says each format reads ─────────────────────────────────────────────

/** The words of the README's `Reads` column, and what a format of each reads. */
const READS: Readonly<Record<string, { strings: boolean; octets: boolean; text: boolean }>> = {
  'a text, and octets': { strings: true, octets: true, text: true },
  'a text alone': { strings: true, octets: false, text: true },
  'octets alone': { strings: false, octets: true, text: true },
  'no text: the option alone': { strings: false, octets: false, text: false },
};

/**
 * Where the adapter's formats read otherwise than the `Reads` column of the README's table of
 * the formats says, and each format the table and the adapter do not both name. The column is
 * this hub's own section, which the shared reader does not read.
 */
export function readsFaults(
  readme: string,
  formats: Readonly<Record<string, FormatAdapter>>,
): string[] {
  const lines = readme.split('\n');
  const start = lines.indexOf('## The formats');
  if (start < 0) return ['the README has no section The formats'];
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  const rows = lines
    .slice(start + 1, end < 0 ? undefined : end)
    .filter((line) => line.startsWith('| `'))
    .map((line) => line.split('|').map((cell) => cell.trim()));
  const out: string[] = [];
  const tabled = new Set<string>();
  for (const cells of rows) {
    const name = (cells[1] ?? '').replace(/^`|`$/gu, '');
    const words = cells[3] ?? '';
    if (tabled.has(name)) out.push(`the README's table of the formats names ${name} twice`);
    tabled.add(name);
    const fa = formats[name];
    if (fa === undefined) {
      out.push(`the README's table of the formats names ${name}, which the adapter has not`);
      continue;
    }
    const reads = READS[words];
    if (reads === undefined) {
      out.push(`the README says ${name} reads "${words}", which the adapter does not read`);
      continue;
    }
    const held = {
      strings: fa.readsStrings !== false && fa.listing.readsText !== false,
      octets: fa.readsOctets !== false && fa.listing.readsText !== false,
      text: fa.listing.readsText !== false,
    };
    if (
      held.strings !== reads.strings ||
      held.octets !== reads.octets ||
      held.text !== reads.text
    ) {
      out.push(
        `the README says ${name} reads ${words}, and the adapter reads ` +
          `${held.text ? '' : 'no text: '}strings ${String(held.strings)}, ` +
          `octets ${String(held.octets)}`,
      );
    }
  }
  for (const name of Object.keys(formats)) {
    if (!tabled.has(name)) out.push(`the README's table of the formats does not name ${name}`);
  }
  return out;
}

// ── the suite ───────────────────────────────────────────────────────────────────────────────

/** The formats of the four steps, whose index counts UTF-16 units. */
const STEPS = [
  'code-point-at',
  'code-point-before',
  'next-code-point-index',
  'previous-code-point-index',
];

/**
 * How many times over the suite each entry point is asked, of each form of the text, and each
 * function of the package through `recorded`: of the four objects of each format that reads
 * octets together.
 */
const ASKED: Readonly<Record<string, number>> = {
  checkUtf8: 25160,
  'checkUtf8(UTF-8)': 1416,
  'checkUtf8(a Buffer)': 5032,
  'checkUtf8(a range of UTF-8)': 1416,
  'checkUtf8(a range of octets)': 3616,
  'checkUtf8(a view of UTF-8)': 1416,
  'checkUtf8(a view of octets)': 3616,
  'checkUtf8(a view of shared memory)': 5032,
  'checkUtf8(octets)': 3616,
  codePointAt: 740,
  'codePointAt(a range of a string)': 352,
  'codePointAt(string)': 388,
  codePointBefore: 740,
  'codePointBefore(a range of a string)': 352,
  'codePointBefore(string)': 388,
  codePointIndex: 4888,
  'codePointIndex(UTF-8)': 454,
  'codePointIndex(a Buffer)': 866,
  'codePointIndex(a range of UTF-8)': 454,
  'codePointIndex(a range of a string)': 279,
  'codePointIndex(a range of octets)': 412,
  'codePointIndex(a view of UTF-8)': 454,
  'codePointIndex(a view of octets)': 412,
  'codePointIndex(a view of shared memory)': 866,
  'codePointIndex(octets)': 412,
  'codePointIndex(string)': 279,
  codePointLength: 15102,
  'codePointLength(UTF-8)': 786,
  'codePointLength(a Buffer)': 2594,
  'codePointLength(a range of UTF-8)': 786,
  'codePointLength(a range of a string)': 1066,
  'codePointLength(a range of octets)': 1808,
  'codePointLength(a view of UTF-8)': 786,
  'codePointLength(a view of octets)': 1808,
  'codePointLength(a view of shared memory)': 2594,
  'codePointLength(octets)': 1808,
  'codePointLength(string)': 1066,
  codePointName: 33,
  decodeUtf8: 25160,
  'decodeUtf8(UTF-8)': 1416,
  'decodeUtf8(a Buffer)': 5032,
  'decodeUtf8(a range of UTF-8)': 1416,
  'decodeUtf8(a range of octets)': 3616,
  'decodeUtf8(a view of UTF-8)': 1416,
  'decodeUtf8(a view of octets)': 3616,
  'decodeUtf8(a view of shared memory)': 5032,
  'decodeUtf8(octets)': 3616,
  escape: 3280,
  'escape(UTF-8)': 378,
  'escape(a Buffer)': 468,
  'escape(a range of UTF-8)': 378,
  'escape(a range of a string)': 470,
  'escape(a range of octets)': 90,
  'escape(a view of UTF-8)': 378,
  'escape(a view of octets)': 90,
  'escape(a view of shared memory)': 468,
  'escape(octets)': 90,
  'escape(string)': 470,
  isLongerThanCodePoints: 8444,
  'isLongerThanCodePoints(UTF-8)': 748,
  'isLongerThanCodePoints(a Buffer)': 1216,
  'isLongerThanCodePoints(a range of UTF-8)': 748,
  'isLongerThanCodePoints(a range of a string)': 1182,
  'isLongerThanCodePoints(a range of octets)': 468,
  'isLongerThanCodePoints(a view of UTF-8)': 748,
  'isLongerThanCodePoints(a view of octets)': 468,
  'isLongerThanCodePoints(a view of shared memory)': 1216,
  'isLongerThanCodePoints(octets)': 468,
  'isLongerThanCodePoints(string)': 1182,
  isLongerThanUtf8Bytes: 868,
  'isLongerThanUtf8Bytes(a range of a string)': 434,
  'isLongerThanUtf8Bytes(string)': 434,
  isShorterThanCodePoints: 8444,
  'isShorterThanCodePoints(UTF-8)': 748,
  'isShorterThanCodePoints(a Buffer)': 1216,
  'isShorterThanCodePoints(a range of UTF-8)': 748,
  'isShorterThanCodePoints(a range of a string)': 1182,
  'isShorterThanCodePoints(a range of octets)': 468,
  'isShorterThanCodePoints(a view of UTF-8)': 748,
  'isShorterThanCodePoints(a view of octets)': 468,
  'isShorterThanCodePoints(a view of shared memory)': 1216,
  'isShorterThanCodePoints(octets)': 468,
  'isShorterThanCodePoints(string)': 1182,
  isShorterThanUtf8Bytes: 868,
  'isShorterThanUtf8Bytes(a range of a string)': 434,
  'isShorterThanUtf8Bytes(string)': 434,
  isValidUtf8: 13220,
  'isValidUtf8(UTF-8)': 836,
  'isValidUtf8(a Buffer)': 2644,
  'isValidUtf8(a range of UTF-8)': 836,
  'isValidUtf8(a range of octets)': 1808,
  'isValidUtf8(a view of UTF-8)': 836,
  'isValidUtf8(a view of octets)': 1808,
  'isValidUtf8(a view of shared memory)': 2644,
  'isValidUtf8(octets)': 1808,
  loneSurrogateIndex: 486,
  'loneSurrogateIndex(a range of a string)': 243,
  'loneSurrogateIndex(string)': 243,
  nextCodePointIndex: 740,
  'nextCodePointIndex(a range of a string)': 352,
  'nextCodePointIndex(string)': 388,
  previousCodePointIndex: 740,
  'previousCodePointIndex(a range of a string)': 352,
  'previousCodePointIndex(string)': 388,
  quote: 3546,
  'quote(UTF-8)': 408,
  'quote(a Buffer)': 502,
  'quote(a range of UTF-8)': 408,
  'quote(a range of a string)': 518,
  'quote(a range of octets)': 94,
  'quote(a view of UTF-8)': 408,
  'quote(a view of octets)': 94,
  'quote(a view of shared memory)': 502,
  'quote(octets)': 94,
  'quote(string)': 518,
  utf16Index: 490,
  'utf16Index(a range of a string)': 245,
  'utf16Index(string)': 245,
  utf16Length: 12980,
  'utf16Length(UTF-8)': 788,
  'utf16Length(a Buffer)': 2596,
  'utf16Length(a range of UTF-8)': 788,
  'utf16Length(a range of octets)': 1808,
  'utf16Length(a view of UTF-8)': 788,
  'utf16Length(a view of octets)': 1808,
  'utf16Length(a view of shared memory)': 2596,
  'utf16Length(octets)': 1808,
  utf8Index: 2720,
  'utf8Index(UTF-8)': 230,
  'utf8Index(a Buffer)': 544,
  'utf8Index(a range of UTF-8)': 230,
  'utf8Index(a range of octets)': 314,
  'utf8Index(a view of UTF-8)': 230,
  'utf8Index(a view of octets)': 314,
  'utf8Index(a view of shared memory)': 544,
  'utf8Index(octets)': 314,
  utf8Length: 246,
  'utf8Length(a range of a string)': 123,
  'utf8Length(string)': 123,
  utf8Refusal: 25160,
  'utf8Refusal(UTF-8)': 1416,
  'utf8Refusal(a Buffer)': 5032,
  'utf8Refusal(a range of UTF-8)': 1416,
  'utf8Refusal(a range of octets)': 3616,
  'utf8Refusal(a view of UTF-8)': 1416,
  'utf8Refusal(a view of octets)': 3616,
  'utf8Refusal(a view of shared memory)': 5032,
  'utf8Refusal(octets)': 3616,
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 11535, skipped: {}, asked: ASKED };

/** The package's exports the reader does not ask, each with why. */
const EXPORTS: PackageExports = {
  index: PACKAGE,
  setAside: {
    Utf8SyntaxError:
      "the class of the library's refusal of UTF-8, which the adapter's refusal reads; " +
      'its making from a refusal, its message among it, is asked by test/utf8.test.ts and ' +
      'test/no-input.test.ts',
  },
};

/** The adapter of ltr8-unicode-units. */
export function unitsAdapter(
  formats: Readonly<Record<string, FormatAdapter>> = FORMATS,
  counts: Counts = COUNTS,
): Adapter {
  return {
    hub: 'ltr8-unicode-units',
    exports: EXPORTS,
    formats: Object.fromEntries(Object.entries(formats).map(([n, fa]) => [n, others(fa)])),
    // The hub's own three, as its README states what marks each. This port lacks none of them.
    own: {
      utf16_steps: (c: HubCase) => STEPS.includes(c.format),
      first_lone_surrogate: (c: HubCase) => c.format === 'first-lone-surrogate',
      negative_options: (c: HubCase) =>
        Object.values(c.options ?? {}).some(
          (value: Json) => typeof value === 'number' && value < 0,
        ),
    },
    counts,
    // The commit of the hub these figures are of, which scripts/fetch-references.sh fetches.
    pin: '840fa68a3876f561dbb7db505e28df72819f2d79',
    // A Utf8SyntaxError's class name and reason, and its index and the length of its maximal
    // subpart. A RangeError of an index holds no field of its own.
    refusalFields: { name: 'name', reason: 'name', index: 'figure', length: 'figure' },
  };
}

export { FORMATS, type Member, type Text };
