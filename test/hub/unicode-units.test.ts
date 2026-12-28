import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { codePointName, Utf8SyntaxError } from '../../src/index.js';
import {
  capabilityFaults,
  describeHubSuite,
  describeReaderProofs,
  type Hub,
  hubCases,
  type HubCase,
  judgeCase,
  marksOf,
  openHub,
  plantedAdapter,
  withMember,
} from './suite.js';
import {
  asked,
  COUNTS,
  FORMATS,
  inBuffer,
  inSharedMemory,
  nameDifferences,
  readsFaults,
  subpartOf,
  type Member,
  unitsAdapter,
  withoutDecoder,
} from './unicode-units.js';

/**
 * ltr8-unicode-units' stated cases, judged by the shared reader through this port's adapter; the
 * reader's proofs over them; and the answers of this library planted wrong, each failing a case.
 */

describeHubSuite(unitsAdapter());
describeHubSuite(unitsAdapter(FORMATS, { ...COUNTS, run: COUNTS.run - 1 }), true);
// The port declares no capability lacking, as the hub's docs/differences.md states.
describeReaderProofs(unitsAdapter(), []);

const SUITE = hubCases('ltr8-unicode-units');
const OPENED = 'directory' in SUITE ? openHub(unitsAdapter(), SUITE.directory) : undefined;
const HUB: Hub | undefined = OPENED === undefined || 'faults' in OPENED ? undefined : OPENED;
const ALL: readonly HubCase[] = HUB?.suite.files.flatMap((file) => file.cases) ?? [];

/** The first case of the suite that `fits`, which the reader passes as the library answers. */
function first(fits: (c: HubCase) => boolean): HubCase {
  const found = ALL.find(fits);
  if (found === undefined || HUB === undefined) throw new Error('the suite holds no such case');
  expect(judgeCase(HUB, found), found.id).toEqual([]);
  return found;
}

/** What the reader finds in `c` where `member` of its format answers as `planted`. */
function planted(c: HubCase, member: string, plant: (original: Member) => Member): string[] {
  if (HUB === undefined) return [];
  const adapter = plantedAdapter(HUB.adapter, c.format, (made) =>
    withMember(made, member, (original) => plant(original)),
  );
  return judgeCase({ ...HUB, adapter }, c);
}

/**
 * A member that answers as the library does, but throws `thrown` where the library throws, given
 * the start of the range it was asked of: an index is into what it was given.
 */
function throwing(thrown: (from: number) => unknown): (original: Member) => Member {
  return (original) =>
    (...args) => {
      try {
        return original(...args);
      } catch {
        throw thrown(Number(args[1] ?? 0));
      }
    };
}

/** `fn` under the name of the package's `codePointName`, as the reader records it. */
function asName(fn: (codePoint: number) => string): (codePoint: number) => string {
  return { codePointName: (codePoint: number) => fn(codePoint) }.codePointName;
}

const refusedAt = (reason: string) => (c: HubCase) =>
  c.format === 'utf8-text' && c.refused?.reason === reason && (c.refused.index ?? 0) > 0;

describe.skipIf(HUB === undefined)('the reader of ltr8-unicode-units, given a wrong answer', () => {
  it('fails a refusal of UTF-8 of another reason, or at another index, raised or as data', () => {
    const c = first(refusedAt('INVALID_CONTINUATION'));
    const index = c.refused?.index ?? 0;
    const refusal =
      (reason: 'INVALID_START' | 'INVALID_CONTINUATION', at: number) => (from: number) =>
        new Utf8SyntaxError({ reason, index: from + at, length: 1 });
    for (const member of ['decodeUtf8', 'checkUtf8']) {
      expect(planted(c, member, throwing(refusal('INVALID_CONTINUATION', index)))).toEqual([]);
      expect(planted(c, member, throwing(refusal('INVALID_START', index)))).not.toEqual([]);
      expect(planted(c, member, throwing(refusal('INVALID_CONTINUATION', index + 1)))).not.toEqual(
        [],
      );
    }
    const data =
      (reason: string, at: number) =>
      (original: Member): Member =>
      (...args) =>
        original(...args) === undefined
          ? undefined
          : Object.freeze({ reason, index: at + Number(args[1] ?? 0), length: 1 });
    expect(planted(c, 'utf8Refusal', data('INVALID_CONTINUATION', index))).toEqual([]);
    expect(planted(c, 'utf8Refusal', data('TRUNCATED', index))).not.toEqual([]);
    expect(planted(c, 'utf8Refusal', data('INVALID_CONTINUATION', index - 1))).not.toEqual([]);
    const counted =
      (original: Member): Member =>
      (...args) => {
        const answer = original(...args);
        return answer === undefined
          ? undefined
          : Object.freeze({ ...(answer as object), count: 7 });
      };
    expect(planted(c, 'utf8Refusal', counted)).not.toEqual([]);
    // A field beside the reason, the index and the length may hold the input.
    const holding =
      (original: Member): Member =>
      (...args) => {
        const answer = original(...args);
        return answer === undefined
          ? undefined
          : Object.freeze({ ...(answer as object), text: 'planted' });
      };
    expect(planted(c, 'utf8Refusal', holding)).not.toEqual([]);
  });

  it('fails a check that answers a value of octets it accepts', () => {
    const c = first((o) => o.format === 'utf8-text' && o.accepted !== undefined);
    const answering =
      (original: Member): Member =>
      (...args) =>
        original(...args) ?? true;
    expect(planted(c, 'checkUtf8', answering)).not.toEqual([]);
  });

  it('fails an index moved by one onto a character, in every form of the octets', () => {
    const c = first(
      (o) =>
        refusedAt('INVALID_START')(o) &&
        (o.octets ?? Uint8Array.of(0x80)).subarray(0, o.refused?.index).every((n) => n < 0x80),
    );
    const index = c.refused?.index ?? 0;
    for (const at of [index - 1, index + 1]) {
      const moved = throwing(
        (from) => new Utf8SyntaxError({ reason: 'INVALID_START', index: from + at, length: 1 }),
      );
      expect(planted(c, 'decodeUtf8', moved).some((d) => d.includes('the index'))).toBe(true);
    }
  });

  it('fails a refusal of UTF-8 that holds a count, or a refusal of an index that holds one', () => {
    const c = first(refusedAt('TRUNCATED'));
    const counted =
      (original: Member): Member =>
      (...args) => {
        try {
          return original(...args);
        } catch (thrown) {
          throw Object.create(thrown as object, { count: { value: 7, enumerable: true } });
        }
      };
    expect(planted(c, 'decodeUtf8', counted)).not.toEqual([]);
    const index = first((o) => o.format === 'utf16-index-of-code-point' && o.refused !== undefined);
    expect(
      planted(
        index,
        'utf16Index',
        throwing(() => Object.assign(new RangeError('planted'), { index: 0 })),
      ),
    ).not.toEqual([]);
  });

  it('fails a refusal raised by a read that answers data, or answered by one that raises', () => {
    const c = first(refusedAt('TRUNCATED'));
    const asData =
      (original: Member): Member =>
      (...args) => {
        try {
          return original(...args);
        } catch (thrown) {
          const { reason, index, length } = thrown as Utf8SyntaxError;
          return Object.freeze({ reason, index, length });
        }
      };
    expect(planted(c, 'decodeUtf8', asData)).not.toEqual([]);
    expect(planted(c, 'checkUtf8', asData)).not.toEqual([]);
    const raised =
      (original: Member): Member =>
      (...args) => {
        const answer = original(...args);
        if (answer !== undefined) throw new Utf8SyntaxError(answer as never);
        return answer;
      };
    expect(planted(c, 'utf8Refusal', raised)).not.toEqual([]);
    const unfrozen =
      (original: Member): Member =>
      (...args) => {
        const answer = original(...args);
        return answer === undefined ? undefined : { ...(answer as object) };
      };
    expect(planted(c, 'utf8Refusal', unfrozen)).not.toEqual([]);
  });

  it("fails a maximal subpart's other length, from each of the library's refusals", () => {
    const c = first((o) => o.format === 'utf8-maximal-subpart' && o.accepted === 2);
    const d = first((o) => o.format === 'utf8-maximal-subpart' && o.accepted === 0);
    const plus =
      (original: Member): Member =>
      (...args) =>
        Number(original(...args)) + 1;
    for (const member of ['decodeUtf8', 'checkUtf8', 'utf8Refusal']) {
      expect(planted(c, member, plus), member).not.toEqual([]);
      expect(planted(d, member, plus), member).not.toEqual([]);
    }
    // An error of another class, though it holds a length, is no refusal of UTF-8.
    const other = () => {
      throw Object.assign(new RangeError('planted'), { length: 2 });
    };
    expect(() => subpartOf(other)).toThrow('planted');
    const refused = () => {
      throw new Utf8SyntaxError({ reason: 'TRUNCATED', index: 0, length: 2 });
    };
    expect([subpartOf(refused), subpartOf(() => 'read')]).toEqual([2, 0]);
  });

  it('fails a name of a code point refused otherwise, or named where it is refused', () => {
    const refused = first((o) => o.format === 'code-point-name' && o.refused !== undefined);
    const named = (fn: (codePoint: number) => string) => nameDifferences(asName(fn))(refused);
    expect(named(codePointName)).toEqual([]);
    for (const thrown of [
      () => new TypeError('planted'),
      () => Object.assign(new RangeError('planted'), { index: 0 }),
      () => Object.assign(new RangeError('planted'), { codePoint: 7 }),
    ]) {
      expect(
        named(() => {
          throw thrown();
        }),
      ).not.toEqual([]);
    }
    expect(named(() => 'NAMED')).not.toEqual([]);
  });

  it('fails a count, a bound, a code point, an index and a name answered wrongly', () => {
    const plus =
      (original: Member): Member =>
      (...args) =>
        Number(original(...args)) + 1;
    const cases: readonly (readonly [string, string])[] = [
      ['code-points', 'codePointLength'],
      ['utf16-units', 'utf16Length'],
      ['utf8-octets', 'utf8Length'],
      ['utf16-index-of-code-point', 'utf16Index'],
      ['code-point-index-of-utf16', 'codePointIndex'],
      ['octet-index-of-code-point', 'utf8Index'],
      ['code-point-index-of-octet', 'codePointIndex'],
      ['code-point-at', 'codePointAt'],
      ['code-point-before', 'codePointBefore'],
      ['next-code-point-index', 'nextCodePointIndex'],
      ['previous-code-point-index', 'previousCodePointIndex'],
    ];
    for (const [format, member] of cases) {
      const c = first((o) => o.format === format && o.refused === undefined);
      expect(planted(c, member, plus), format).not.toEqual([]);
    }
    const bound = first((o) => o.format === 'code-points-more-than');
    expect(
      planted(
        bound,
        'isLongerThanCodePoints',
        (m) =>
          (...a) =>
            !m(...a),
      ),
    ).not.toEqual([]);
    const name = first((o) => o.format === 'code-point-name' && o.refused === undefined);
    const named = (c: HubCase, fn: (codePoint: number) => string) => nameDifferences(asName(fn))(c);
    expect(named(name, codePointName)).toEqual([]);
    expect(named(name, (n) => `${codePointName(n)}0`)).not.toEqual([]);
    const quotation = first((o) => o.format === 'quotation');
    expect(
      planted(
        quotation,
        'quote',
        (m) =>
          (...a) =>
            `${String(m(...a))} `,
      ),
    ).not.toEqual([]);
  });

  it('fails a lone surrogate found elsewhere, none found, and one found where none is', () => {
    const c = first(
      (o) =>
        o.format === 'first-lone-surrogate' &&
        o.accepted !== undefined &&
        JSON.stringify(o.accepted) !== '{}',
    );
    expect(
      planted(
        c,
        'loneSurrogateIndex',
        (m) =>
          (...a) =>
            Number(m(...a)) + 1,
      ),
    ).not.toEqual([]);
    expect(planted(c, 'loneSurrogateIndex', () => () => -1)).not.toEqual([]);
    const none = first(
      (o) => o.format === 'first-lone-surrogate' && JSON.stringify(o.accepted) === '{}',
    );
    expect(planted(none, 'loneSurrogateIndex', () => () => 0)).not.toEqual([]);
  });

  it('fails an index out of range answered, and refused with another error', () => {
    const c = first((o) => o.format === 'code-point-at' && o.refused !== undefined);
    expect(planted(c, 'codePointAt', () => () => 0x61)).not.toEqual([]);
    expect(
      planted(
        c,
        'codePointAt',
        throwing(() => new TypeError('planted')),
      ),
    ).not.toEqual([]);
  });
});

describe.skipIf(HUB === undefined)('the further objects of a format that reads octets', () => {
  it('ask the library with no TextDecoder, and restore it', () => {
    const before = globalThis.TextDecoder;
    expect(withoutDecoder(() => typeof globalThis.TextDecoder)).toBe('undefined');
    expect(globalThis.TextDecoder).toBe(before);
    expect(() =>
      withoutDecoder(() => {
        throw new Error('planted');
      }),
    ).toThrow('planted');
    expect(globalThis.TextDecoder).toBe(before);
  });

  it('give a Buffer and a view of shared memory, of the same octets at the same place', () => {
    const larger = Uint8Array.of(1, 2, 3, 4, 5);
    const view = larger.subarray(1, 4);
    for (const made of [inBuffer(view), inSharedMemory(view)]) {
      expect([made.byteOffset, [...made], [...new Uint8Array(made.buffer)]]).toEqual([
        1,
        [2, 3, 4],
        [1, 2, 3, 4, 5],
      ]);
    }
    expect(Buffer.isBuffer(inBuffer(view))).toBe(true);
    expect(inSharedMemory(view).buffer).toBeInstanceOf(SharedArrayBuffer);
  });

  it('are made for each format that reads octets: the scan alone, a Buffer, shared memory', () => {
    const seen: { kind: string; decoder: boolean }[] = [];
    const looking = Object.fromEntries(
      Object.entries(FORMATS).map(([name, fa]) => [
        name,
        {
          ...fa,
          make: () => ({
            look: (text: unknown) => {
              seen.push({
                kind: typeof text,
                decoder: typeof globalThis.TextDecoder === 'function',
              });
            },
          }),
        },
      ]),
    );
    const adapter = unitsAdapter(looking);
    for (const [name, fa] of Object.entries(adapter.formats)) {
      const octets = FORMATS[name]?.readsOctets !== false;
      const others = fa.also ?? [];
      expect(
        others.map((o) => o.factory),
        name,
      ).toEqual(octets ? ['by the scan alone'] : []);
      for (const each of [fa, ...others]) {
        expect(
          (each.octetForms ?? []).map((form) => form.name),
          name,
        ).toEqual(octets ? ['a Buffer', 'a view of shared memory'] : []);
      }
      const [buffer, shared] = (fa.octetForms ?? []).map((form) => form.make(Uint8Array.of(2, 3)));
      if (octets) {
        expect(Buffer.isBuffer(buffer), name).toBe(true);
        expect((shared as Uint8Array).buffer, name).toBeInstanceOf(SharedArrayBuffer);
        // Each a view of the two octets among the octets about a range, which are no UTF-8.
        for (const made of [buffer, shared] as Uint8Array[]) {
          const whole = [...new Uint8Array(made.buffer)];
          expect([made.byteOffset, [...made], whole], name).toEqual([
            2,
            [2, 3],
            [0x78, 0x80, 2, 3, 0xbf, 0x2d],
          ]);
        }
      }
      seen.length = 0;
      for (const o of others) {
        const look = Reflect.get(o.make(undefined, false), 'look') as Member;
        look(Uint8Array.of(0x61));
        look('a');
      }
      expect(seen, name).toEqual(
        octets
          ? [
              { kind: 'object', decoder: false },
              { kind: 'string', decoder: false },
            ]
          : [],
      );
    }
  });

  it('each fail a case where its octets are not the case’s', () => {
    if (HUB === undefined) return;
    const c = first((o) => o.format === 'code-points' && o.octets !== undefined);
    const fa = FORMATS['code-points'];
    if (fa === undefined) throw new Error('the adapter has no format code-points');
    const wrong = (octets: Uint8Array) => octets.subarray(1);
    for (const around of [undefined, withoutDecoder]) {
      const other = asked(fa, 'planted', wrong, around);
      const hub: Hub = {
        ...HUB,
        adapter: {
          ...HUB.adapter,
          formats: { ...HUB.adapter.formats, 'code-points': { ...fa, also: [other] } },
        },
      };
      expect(judgeCase(hub, c)).not.toEqual([]);
    }
  });
});

const directories: string[] = [];
afterAll(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true });
});

/** The faults the reader finds in the hub's suite with its README's text made `edit` of it. */
function readmeFaults(edit: (text: string) => string): readonly string[] {
  if (!('directory' in SUITE)) return [];
  const root = mkdtempSync(join(tmpdir(), 'ltr8-units-'));
  directories.push(root);
  const cases = join(root, 'conformance', 'cases');
  mkdirSync(cases, { recursive: true });
  for (const name of readdirSync(SUITE.directory))
    copyFileSync(join(SUITE.directory, name), join(cases, name));
  writeFileSync(
    join(cases, 'README.md'),
    edit(readFileSync(join(SUITE.directory, 'README.md'), 'utf8')),
  );
  const opened = openHub(unitsAdapter(), cases);
  if ('faults' in opened) return opened.faults.map((f) => f.fault);
  const marked = new Map<string, number>();
  for (const c of opened.suite.files.flatMap((file) => file.cases)) {
    for (const mark of marksOf(opened, opened.adapter, c).all)
      marked.set(mark, (marked.get(mark) ?? 0) + 1);
  }
  return capabilityFaults(opened.readme.capabilities, marked).map((f) => f.fault);
}

/** The README's section under `heading`, to the next heading. */
function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}\n`);
  const end = text.indexOf('\n## ', start + 1);
  return text.slice(start + 1, end + 1);
}

describe.skipIf(HUB === undefined)("the README's table of the formats", () => {
  const readme = () =>
    'directory' in SUITE ? readFileSync(join(SUITE.directory, 'README.md'), 'utf8') : '';
  const formats = unitsAdapter().formats;
  const row =
    '| `utf16-units` | How many UTF-16 units are in the text octets decode to | octets alone |';

  it('says each format reads what the adapter asks it of', () => {
    expect(readsFaults(readme(), formats)).toEqual([]);
  });

  it('faults a format read otherwise, unnamed, named twice, or in other words', () => {
    const text = readme();
    expect(text).toContain(row);
    for (const edit of [
      row.replace('octets alone', 'a text, and octets'),
      row.replace('octets alone', 'a text alone'),
      row.replace('octets alone', 'octets only'),
      '',
      `${row}\n${row}`,
      `${row}\n| \`utf32-units\` | How many UTF-32 units | a text alone |`,
    ]) {
      expect(readsFaults(text.replace(row, edit), formats), edit).not.toEqual([]);
    }
    const name = formats['code-point-name'];
    const units = formats['utf16-units'];
    if (name === undefined || units === undefined) throw new Error('the adapter lacks a format');
    for (const changed of [
      { 'utf16-units': { ...units, readsStrings: true } },
      { 'utf16-units': { ...units, readsOctets: false } },
      { 'code-point-name': { ...name, listing: { ...name.listing, readsText: true } } },
    ]) {
      expect(readsFaults(text, { ...formats, ...changed })).not.toEqual([]);
    }
  });
});

describe.skipIf(HUB === undefined)("the hub's README, planted", () => {
  const SECTIONS = [
    'The limits',
    "The writer's reasons",
    "The writer's options",
    'The capabilities',
  ];

  it('is read as it is', () => {
    expect(readmeFaults((text) => text)).toEqual([]);
  });

  it.each(SECTIONS)('faults the section %s absent, and given twice', (heading) => {
    expect(readmeFaults((text) => text.replace(section(text, heading), ''))).not.toEqual([]);
    expect(
      readmeFaults((text) =>
        text.replace(section(text, heading), section(text, heading).repeat(2)),
      ),
    ).not.toEqual([]);
  });

  it('faults a row of the capabilities added, taken away, or given twice of another figure', () => {
    const row = '| `negative_options` | 229 |';
    const line = (text: string) => text.split('\n').find((l) => l.startsWith(row)) ?? '';
    expect(
      readmeFaults((text) => text.replace(line(text), `${line(text)}\n| \`ascii\` | 3 | x |`)),
    ).not.toEqual([]);
    expect(readmeFaults((text) => text.replace(`${line(text)}\n`, ''))).not.toEqual([]);
    // The last row of a name is read, as the hub's checker reads it: a second row of the same
    // figure is no fault of either.
    const again = (text: string) => line(text).replace('229', '228');
    expect(
      readmeFaults((text) => text.replace(line(text), `${line(text)}\n${again(text)}`)),
    ).not.toEqual([]);
    expect(readmeFaults((text) => text.replace(row, '| `negative_options` | 228 |'))).not.toEqual(
      [],
    );
  });

  it('faults the line of the version given twice, and of another version', () => {
    const version = 'The cases are written to version 3 of the case format.';
    expect(readmeFaults((text) => text.replace(version, `${version}\n\n${version}`))).not.toEqual(
      [],
    );
    expect(readmeFaults((text) => text.replace(version, version.replace('3', '2')))).not.toEqual(
      [],
    );
    expect(readmeFaults((text) => text.replace(version, ''))).not.toEqual([]);
  });
});
