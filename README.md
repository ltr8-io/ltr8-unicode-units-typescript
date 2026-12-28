# @ltr8/unicode-units

`@ltr8/unicode-units` is a TypeScript library for measuring and judging text in Unicode's units:
a text's length and its bounds in code points, UTF-8 octets and UTF-16 units; UTF-8 judged and
decoded strictly, refused with a reason and a position and never replaced with U+FFFD; positions
converted between a string's index and a count of code points; and a text quoted so that a
message its caller writes can carry it safely.

It is the TypeScript port of the ltr8-unicode-units project, one library in several languages,
whose hub is [ltr8-io/ltr8-unicode-units](https://github.com/ltr8-io/ltr8-unicode-units). The
documentation of the ltr8 libraries is published at https://ltr8.io.

The current release is 1.0.0, on npm:

```sh
npm install @ltr8/unicode-units
```

## Use

```ts
import {
  codePointLength,
  isLongerThanCodePoints,
  isShorterThanUtf8Bytes,
  utf8Length,
} from '@ltr8/unicode-units';

const text = 'naïve 😀';
text.length; // 8, UTF-16 units
codePointLength(text); // 7
utf8Length(text); // 11
isLongerThanCodePoints(text, 7); // false
isShorterThanUtf8Bytes(text, 10); // false
```

A bound reads no more of the text than its answer needs, and answers from the length alone where
that settles it, so a limit of 255 is judged of a text of 50 MB as quickly as of a short one. A
limit below zero is answered, never refused: a text is always longer than it, and never shorter.

### UTF-8

```ts
import { decodeUtf8, isValidUtf8, utf8Refusal, Utf8SyntaxError } from '@ltr8/unicode-units';

decodeUtf8(Uint8Array.of(0x63, 0x61, 0x66, 0xc3, 0xa9)); // 'café'

const octets = Uint8Array.of(0x63, 0xc3, 0x28);
isValidUtf8(octets); // false
utf8Refusal(octets); // { reason: 'INVALID_CONTINUATION', index: 1, length: 1 }
try {
  decodeUtf8(octets);
} catch (error) {
  error instanceof Utf8SyntaxError; // true, with the same reason, index and length
}
```

Octets are judged by Unicode's Table 3-7. A refusal names one of three reasons, `INVALID_START`,
`INVALID_CONTINUATION` or `TRUNCATED`, the index of the first octet of the sequence refused, and
the `length` of its maximal subpart: the octets a replacing decoder would write one U+FFFD for.
A minor version may add a reason; a caller that matches every reason keeps a default case.
`utf8Refusal` answers it as frozen data and makes no error. A refusal holds nothing of the
input, no byte and no character: a `Utf8SyntaxError` is built from the refusal alone,
`new Utf8SyntaxError(refusal)`, and its message says the reason, the index and the length in
words, so that it is safe to log. A caller that would show the bytes has them. No error this
library throws holds a byte or a character of a text it was given. A byte order mark is decoded as
U+FEFF and kept; stripping it is the caller's.

Octets are counted as a replacing decoder counts them, each maximal subpart one code point:
`codePointLength(Uint8Array.of(0x63, 0xc3, 0x28))` is 3.

### Positions

A string's index counts UTF-16 units, and a person counts characters. The library converts
between the two, both ways, and between the octets of UTF-8 and code points:

```ts
import { codePointIndex, utf16Index, utf8Index } from '@ltr8/unicode-units';

const text = 'naïve 😀';
codePointIndex(text, 8); // 7, the end
codePointIndex(text, 7); // 6: inside the emoji, so the emoji's own index
utf16Index(text, 7); // 8
utf8Index(new TextEncoder().encode(text), 6); // 7, where the emoji's octets start
```

An index inside a character answers that character's start, and is never refused: the
conversion is asked while a fault is being reported, where a refusal would replace that fault with
another. An index below 0 or past the end is a `RangeError`.

### Stepping

A loop over a string's code points steps through its UTF-16 indexes, a pair whole and a lone
surrogate as one code point:

```ts
import { codePointAt, nextCodePointIndex } from '@ltr8/unicode-units';

for (let i = 0; i < text.length; i = nextCodePointIndex(text, i)) {
  const codePoint = codePointAt(text, i);
}
```

`codePointBefore` and `previousCodePointIndex` step back from the end. A step reads from the index
it is given: between a pair's halves `codePointAt` answers the low half and `nextCodePointIndex`
the index after it, as Java's `Character.codePointAt` does, where the conversion above answers the
pair's start. An index a step cannot read from, at the end for `codePointAt` or at the start for
`codePointBefore`, is a `RangeError`.

`codePointName(0x1f600)` is `'U+1F600'`, the name the Unicode Standard writes a code point by.

### Quoting

```ts
import { escape, quote } from '@ltr8/unicode-units';

quote('a\u202Eb"c'); // '"a\\u202Eb\\u0022c"'
quote('x'.repeat(50)); // '"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx..."'
escape('a\u202Eb"c'); // 'a\\u202Eb\\u0022c'
```

`quote` writes at most 40 code points of a text, or of the text octets decode to, and escapes
every character that could hide in a message or break it: controls, separators, lone surrogates,
`"` and `\`, and every invisible character, the ranges Unicode reserves for them included. The set
is frozen, a list of code points, and the same in every port. `escape` writes the whole text by the
same set, with no quotes and no bound, for a caller that frames it or must show all of it.

### Ranges

A function that reads a text also reads a range of a larger one, `from` included and `to`
excluded, without copying it. A bound or a conversion takes the range before its limit or index,
`isLongerThanCodePoints(text, from, to, max)` and `codePointIndex(text, from, to, index)`, and
a step the side it reads towards, `codePointAt(text, index, to)` and
`codePointBefore(text, from, index)`, so that a pair is judged within the range: each argument
stands where the range would put it, `from` before the index and `to` after it.

## The host's own

`decodeUtf8` decodes through the host's strict `TextDecoder` where there is one, and through the
library's own scan where there is not. Both refuse what Table 3-7 refuses and keep a byte order
mark; a refusal's reason and index are always the scan's, since `TextDecoder` names neither.
Measured on Node 24.3.0, the scan against `TextDecoder`:

| Octets decoded   | The scan | `TextDecoder` |
| ---------------- | -------: | ------------: |
| 40, ASCII        |  0.36 µs |       0.11 µs |
| 1 MB, ASCII      |   5.9 ms |       0.15 ms |
| 1 MB, mixed text |   5.4 ms |        3.1 ms |
| 1 MB, emoji      |   3.6 ms |        3.2 ms |

A refusal costs no more than judging the octets up to the fault, and allocates nothing: the strict
decoder throws without making the text, and the scan, which names the reason and the index, reads
from the start to the fault and stops. On 16 MiB, on Node 24.3.0, on either path:

| 16 MiB decoded                  | `TextDecoder` |  The scan alone |
| ------------------------------- | ------------: | --------------: |
| refused at its first octet      | 0.01 ms, none |   0.01 ms, none |
| refused at its last octet       |  2.9 ms, none |    2.7 ms, none |
| ASCII, read                     |  2 ms, 16 MiB | 108 ms, 125 MiB |
| a real U+FFFD first, then ASCII | 16 ms, 32 MiB | 110 ms, 125 MiB |

The memory is what one decode still holds when it returns. A text read holds at least its string:
16 MiB of ASCII, or 32 MiB once a character past U+00FF makes it one of UTF-16 units.
Where the host decodes, a refusal late in a long text costs about what reading it would, as the
scan that finds the index reads ASCII sixteen octets a step.

The code-point count and the bounds keep the library's own scan: on 1 KB the scan counts in
1.9 µs of ASCII and 2.4 µs of mixed text, where iterating the string takes 2.3 µs and 4.5 µs,
and a bound that stops early reads less than any count of the whole text.

`isValidUtf8` and `checkUtf8` keep the scan too, which answers without making the text and reads
a run of ASCII sixteen octets a step, four words at once. Against a strict `TextDecoder` asked to
decode the same bytes, on Node 24.3.0:

| Bytes       | The scan | `TextDecoder` |
| ----------- | -------: | ------------: |
| 40, ASCII   |  0.03 µs |       0.06 µs |
| 1 KB, ASCII |  0.15 µs |       0.15 µs |
| 1 MB, ASCII |   122 µs |        150 µs |
| 1 MB, mixed |   4.6 ms |        7.9 ms |

The scan is as fast as the decoder or faster at every length, so the judgment is not moved to it.
The count of the code points or UTF-16 units of octets reads ASCII the same way.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in, and no web API but
  `TextDecoder`, which it looks for and does without.
- No dependencies.
- Bytes are a `Uint8Array` of the caller's own realm, as every ltr8 library takes them. One made
  in an iframe or a `vm` context, any other typed array and a `DataView` are refused with a
  `TypeError`; `new Uint8Array(bytes)` copies one in. A Node `Buffer`, a view at an offset into a
  larger buffer and a view of a `SharedArrayBuffer` are each such a `Uint8Array`, and are read as
  one.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
./scripts/fetch-references.sh    # the conformance suite the tests read, from the hub
npm ci
npm run typecheck
npm run lint
npm run format:check
LTR8_REQUIRE_HUB_VECTORS=1 npm test   # a suite that is not found fails, and is skipped without it
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

This library is the TypeScript port of the ltr8-unicode-units project, whose hub is
[ltr8-io/ltr8-unicode-units](https://github.com/ltr8-io/ltr8-unicode-units). Every port answers
the same questions alike. The ports agree on `MAJOR.MINOR`, and the patch is each port's own: every
port at one `MAJOR.MINOR` has the same surface and gives the same answers. The hub
keeps the project's conformance suite, written to version 3 of the case format, and this library's
tests run every case of it at the hub commit `scripts/fetch-references.sh` pins. The project's
documentation is published at https://ltr8.io.

A problem with this library, or with the project, is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-unicode-units/issues), whichever port it concerns. Pull
requests are not accepted here: the ports must answer alike, so a change is made by the project
across every port at once, from an issue at the hub, which a pull request to one port cannot do.
The hub's
[CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-unicode-units/blob/main/CONTRIBUTING.md) gives
the policy in full.

## Origin

`@ltr8/unicode-units` was written for [TSON](https://tson.io) (Typed Schema Object Notation),
whose diagnostics state positions in code points, and developed inside its TypeScript
implementation. It was moved out with its history because it knows nothing of TSON and is useful
without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).
