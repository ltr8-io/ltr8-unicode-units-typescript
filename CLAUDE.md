# @ltr8/unicode-units — text measured in Unicode's units

A TypeScript library for a text's length and bounds in code points, UTF-8 octets and UTF-16 units,
UTF-8 judged and decoded without substitution, positions converted between a string's index and
code points, and untrusted text quoted by one rule. It depends on nothing.

`README.md` is the account a consumer reads.

This repository is the TypeScript port of the ltr8-unicode-units project, one library in several
languages, managed from its hub, `../ltr8-unicode-units`
([ltr8-io/ltr8-unicode-units](https://github.com/ltr8-io/ltr8-unicode-units)). The hub holds what
every port shares:

- the issues, for every port: this repository takes none and keeps no list of outstanding work;
- `conformance/` — the suite that says the ports agree;
- `docs/surface.md` — each question's name in each language;
- `docs/releasing.md` — the rules every release keeps, once the hub has written them.

Three rules are the project's:

- **No port is the reference.** Where two ports differ is settled by the Unicode Standard (UTF-8's
  Table 3-7, its maximal subparts) and the hub's stated rulings, never by what another port
  answers.
- **A change starts from an issue at the hub**, which a commit and a pull request name as
  `Refs ltr8-io/ltr8-unicode-units#N` and never close: an issue that names ports is closed at the
  hub, when its fix is released in every port it names. No issue is opened here, and no pull
  request is taken from outside the project (`CONTRIBUTING.md`): a change is made in every port at
  once.
- **The ports agree on `MAJOR.MINOR`, and the patch is this port's own.** Every port at one
  `MAJOR.MINOR` has the same surface and gives the same answers. A minor or major version changes
  what a caller sees, and is released in every port together, on the owner's word; a port with
  nothing to change still releases the number. A patch is this port's alone: a fix to a defect
  against the suite, to the cost or to the build, or what npm alone needs for the packaging, that
  breaks no dependent. It changes no surface and no answer the suite asks for, and moves no other
  port's number. 1.0.0 was released on 2026-12-15, and `main` holds a prerelease, `1.0.1-rc.0`. A
  prerelease is this port's own and claims no alignment.

The library was written in the TSON implementation for TypeScript,
`litterat/ltr8-io-tson-typescript`, and imported here with its tests; the commit that brought it
names its source in an `Imported-from:` trailer.

## Build

**This list is the CI job, in order** (`.github/workflows/ci.yml`).

```bash
./scripts/fetch-references.sh    # the hub's suite, at its pinned commit
npm ci
npm run typecheck
npm run lint
npm run format:check
LTR8_REQUIRE_HUB_VECTORS=1 npm test
npm run build            # tsup, ESM + CJS + dts
npm run check:package    # publint + are-the-types-wrong
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

CI runs the job on Node 24, the oldest `package.json` admits, and on the newest released line.

`test/hub/` asks the library every case of the hub's conformance suite, written to version 3 of the
case format, through every entry point it gives the case's format. `test/hub/suite.ts`,
`suite.test.ts` and `engine.test.ts` are the reader every TypeScript port shares, copied unchanged
from ltr8-io/ltr8-datetime-typescript; they read a suite to the contract in its `README.md`.
`test/hub/unicode-units.ts` is this library's adapter. The library has no format, so each format of
the hub is an object the adapter makes of the case's option. Each member of that object is named
for the package function it calls, and calls it through the reader's recorder. A format that reads
octets is asked through the host's decoder and again through the scan alone, with no
`TextDecoder`, and each of a `Uint8Array`, of a `Buffer` and of a view of a `SharedArrayBuffer`.
The port's test holds what each format reads to the `Reads` column of the README's table of the
formats, the hub's own section, which the shared reader does not read.
The reader finds the hub where `LTR8_HUB_UNICODE_UNITS` names a checkout, or in the directory
`LTR8_HUBS` names, or in `.references/hubs/`, or beside this repository. **A hub that is not
found fails where `LTR8_REQUIRE_HUB_VECTORS` is set**, as CI and the release set it, and is skipped
elsewhere, saying where it was looked for. The commit is pinned by its full SHA in
`scripts/fetch-references.sh`, which writes the commit it checks out to `PIN` beside the cases;
the adapter states the same commit as `pin`, and a checkout at another is a fault. Moving it is a
change like any other.

Packing builds first (`prepack`), so an archive made by `npm pack` or any publish holds the source
at hand, never a `dist/` left from an earlier build.

Installing builds too (`prepare`), so that a library of the family can depend on a commit of this
one before it is published, `github:ltr8-io/ltr8-unicode-units-typescript#<sha>`: npm builds a
git dependency only through `prepare`. It is the build alone, and nothing else is added to it.

## A change

All work goes through a pull request: a branch off `main`, a pull request against `main`, and
nothing committed to `main` directly. A commit to a branch waits for nothing.

A pull request of code is assessed by an agent that did not write it, one given this repository
and the pull request and nothing else, and its assessment is a comment on the pull request. Code
is everything but prose: sources, tests, the build, the workflows and the scripts. A pull request
of documentation alone, the Markdown files, needs no assessment. The hub's manager merges, as a
merge commit, when the assessment is clean and CI is green for the head commit. A finding goes
back to the writer, and the pull request is assessed again.

Whoever writes a change does not assess it and does not merge it.

### Before a pull request

Run these and report the results; fix what fails.

1. **The CI job, every step and in its order** (Build): `npm ci` and never a fresh resolve,
   typecheck, lint, format, the tests, the build, `check:package`, the smoke test. Count the tests
   that ran from the test run's summary, and say which Node ran them: CI runs the Nodes this
   machine lacks.
2. **A fix's test fails without the fix.** Undo the source change in the working tree, rerun the
   new test, watch it fail, restore. Say in the report that you did. A test that passes either
   way guards nothing.
3. **Comments in every edited file say why, never what**: the ones the edit made untrue or
   unnecessary are deleted, and none was added to describe the change (Conventions).
4. **`README.md` says what the library now does.** A change a caller can see changes the README
   in the same pull request.
5. **This file's invariants are updated only if an invariant changed**, and each still names the
   test that holds it.
6. **A change to the surface is a change for its consumers.** `test/surface.test.ts` and
   `scripts/smoke.sh` list the exports exactly, and the hub's `docs/surface.md` names each. Until
   a version is published the names are free to change.
7. **Check the hub's open issues**, which are the outstanding work
   (`gh issue list -R ltr8-io/ltr8-unicode-units`). Ask of each "does this branch settle it, or
   make it false?", not only the issue the work started from, and name each one that it does in
   the report, for the manager. Closing an issue is the hub's.

### The pull request

1. The issue at the hub that the work starts from
   (`gh issue view <n> -R ltr8-io/ltr8-unicode-units`): the defect or the goal, with the
   reproduction, and the durable record of _why_. It exists before
   the work does. No issue is opened in this repository; where the work has none at the hub, say
   so and wait for it.
2. One commit, or the cadence the manager set; the message ends
   `Refs ltr8-io/ltr8-unicode-units#N`, then the co-author line. Never a closing keyword
   (`Closes`, `Fixes`, `Resolves`) against a hub issue, in the commit or in the pull request: it
   would close the issue at the merge, and an issue that names ports is closed when its fix is
   released in every port it names.
3. `git push -u origin <branch>`, then `gh pr create --base main`.
4. CI, matched to the head commit: `gh pr checks --watch` can return at once with the _previous_
   commit's finished run.

   ```
   SHA=$(git rev-parse HEAD)
   gh run list --commit "$SHA" --json databaseId,status,conclusion
   gh run watch <id> --exit-status        # never piped: a pipe reports the last command's status
   ```

   Report the pull request's link and the conclusion for that SHA, with each Node of the matrix.
   Then stop: the assessment and the merge are not the writer's.

A tag is no part of a change: pushing `v<version>` starts a release.

## Releasing

A release waits for the owner's word for that version, and it is the one thing here that does. It
goes to npm, and once published a version is permanent. No npm token is stored anywhere.
`.github/workflows/release.yml` stages a version and nothing more, and staging publishes nothing.

A minor or major version is the project's: every port releases it together, each by its own steps,
under the rules of the hub's `docs/releasing.md`. A patch is this port's own, and is released here
alone.

1. A pull request sets the version to the release, in `package.json` and `package-lock.json`
   alike (`npm version <version> --no-git-tag-version`), and its merge commit on `main` is tagged
   `v<version>`.
2. Pushing the tag runs the release workflow. It refuses a tag that is not `v` and the version
   `package.json` states, or whose commit is not on `main`, and an npm that cannot stage, runs the
   steps of the CI job, and ends with `npm stage publish --provenance`, under the tag `latest`, or
   `next` for a prerelease. npm holds the version and shows it to nobody.
3. The owner looks at what is held (`npm stage list @ltr8/unicode-units`,
   `npm stage download <stage-id>`) and publishes it with `npm stage approve <stage-id>`, or on
   npmjs.com; either asks for the owner's second factor. Nothing else publishes it.

The `npm stage` commands need npm 11.15.0 or later, the version they are new in. The workflow
stages with the npm its Node brings and installs none, so it states the same number (`needed`, in
the step that refuses) and stops before it builds anything where that npm is older.

The workflow is the package's trusted publisher only once the owner makes it so, and a package
that does not exist yet has none: the first version is staged by the owner, signed in. After it,
this makes the workflow the trusted publisher:

```bash
npm trust github @ltr8/unicode-units --file release.yml \
  --repo ltr8-io/ltr8-unicode-units-typescript --allow-stage-publish
```

A workflow with no trusted publisher fails its last step with E401.

## Conventions

- No runtime dependency. Node 24 or later and current browsers: no Node built-in and no DOM API in
  `src/`, which `tsconfig.json`'s empty `types` enforces. One exception, by the owner's ruling:
  `decodeUtf8` decodes through the host's strict `TextDecoder`, the Encoding Standard's, which
  TypeScript declares only in the DOM lib. It is held narrow: its type is declared in `utf8.ts`
  as far as it is used, never by adding a lib; it is looked for on `globalThis` at each call, and
  a host without one, or a decoder that cannot read the bytes, decodes by the library's own scan;
  and a refusal is always the scan's, which alone names the reason and the index. The figures
  that chose it are the README's. Nothing else asks the host for an implementation: the counts
  and the bounds keep their scans, and no Unicode property of the host is read anywhere.
- Functions over plain data.
- **A comment says why, never what.** Present tense, current contract: no dates, no "used to", no
  "no longer". An edit deletes the comments it makes untrue.
- `src/index.ts` is the whole surface, an explicit list. Its comment, and that of each exported
  declaration, says what: what a caller may pass and what comes back.
- A behaviour is pinned by a test that asserts results exactly, and a fix's test is shown to fail
  without the fix.
- No literal control, BOM, NEL, LS or PS character and no lone surrogate in source or tests:
  `\uXXXX` escapes.
- `noUncheckedIndexedAccess` is on and non-null assertions are not used: an indexed read is
  written `?? 0` where the index is in bounds by construction.
- Dev dependencies are pinned exactly, so that a tool's release breaks no build. A change moves a
  pin.

## Invariants

Each is easy to break silently; the test that holds it is named.

- The runtime exports are exactly those `surface.test.ts` lists, in the ES module and in the
  CommonJS build alike (`surface.test.ts`, `scripts/smoke.sh`).
- **An index counts what was given**: UTF-16 units of a string, octets of a `Uint8Array`; a range
  is `from` included and `to` excluded, and a pair or a sequence is judged within it
  (`length.test.ts`, `utf8.test.ts`, `codePoints.test.ts`).
- **A lone surrogate is one code point and three UTF-8 octets**, and octets that are not UTF-8
  count one code point and one UTF-16 unit for each maximal subpart, as a replacing decoder writes
  one U+FFFD for it (`length.test.ts`, `utf8.test.ts`).
- **A bound reads no more than its answer needs**, which a count of its reads holds, and a limit
  below zero is answered, never refused (`length.test.ts`).
- **A text is a string or a `Uint8Array`, judged as the sibling libraries judge one**
  (`ArrayBuffer.isView` and `instanceof`), so an array of another realm, any other view and a
  missing text are refused with the library's own `TypeError`, before a property is read
  (`utf8.test.ts`).
- **UTF-8 is judged by Table 3-7 and never replaced**: a refusal names `INVALID_START`,
  `INVALID_CONTINUATION` or `TRUNCATED`, the first octet of the sequence, and its maximal
  subpart's length, and a byte order mark is kept (`utf8.test.ts`).
- **A run of ASCII read a word at a time answers as octet by octet**: the judgment and the counts
  of octets read four words a step from the first octet the buffer aligns to four, and are held
  to a replacing decoder at every alignment of a view, every range, and a fault or a wide
  character at every place, shared and resizable memory included (`utf8.test.ts`).
- **A refusal holds nothing of the input**: no byte, no character, no quotation, no field of the
  text and no cause. A `Utf8SyntaxError` is built from the refusal alone and its message from the
  reason, the index and the length; an error of a call names its arguments and nothing of the
  text (`no-input.test.ts`).
- **A refusal as data is the one the error carries**: `utf8Refusal`, `checkUtf8` and `decodeUtf8`
  agree, the message included and compared whole, and a refusal allocates nothing for the text
  (`utf8.test.ts`, `surface.test.ts`).
- **The host's decoder and the scan answer alike**, over every run of one or two octets and random
  runs, on a host with no `TextDecoder` and with one that throws (`utf8.test.ts`), and over every
  case of the suite (`test/hub/unicode-units.test.ts`).
- **An index inside a character converts to that character's start**, never a refusal; only an
  index outside the text is refused, a `RangeError` (`length.test.ts`).
- **A step reads from the index it is given**, never rounded: between a pair's halves
  `codePointAt` answers the low half and `codePointBefore` the high one, and a walk forwards and
  back meets every code point once, and ends whatever a step answers (`codePoints.test.ts`, the
  hub's `choice-step-inside-pair`).
- **What `quote` writes is safe to log, and frozen**: at most 40 code points, and every code point
  escaped exactly as a literal list says, the reserved ranges included, with no Unicode property
  of the host asked; `escape` is the quotation between its quotes, with no bound
  (`quote.test.ts`).
- **Every case of the hub's suite runs and passes, skipping none**
  (`test/hub/unicode-units.test.ts`). Each case of a format that reads octets is asked of the
  host's decoder and of the scan alone, each of a `Uint8Array`, a `Buffer` and shared memory. The
  test asserts how many cases there are, and how many times each entry point and each function of
  the package is asked.
  A failing case is a defect of the library or of the case, and either is an issue at the hub:
  neither the reader nor the case is bent to pass.
