# Changelog

What each version of `@ltr8/unicode-units` changed. Its `MAJOR.MINOR` is the project's, the same
in every port; its patch is this port's own.

## 1.0.0 - 2026-12-15

The first release.

- Added: a text measured in code points, UTF-8 octets and UTF-16 units, its length and its
  bounds; UTF-8 judged and decoded strictly, never replaced; positions converted between those
  units; a string stepped through by code points; a code point named; and a text quoted or escaped
  so that a message can carry it (ltr8-io/ltr8-unicode-units#7).
- Added: a refusal, and every error the library throws, holds nothing of the text it was given: a
  `Utf8SyntaxError` is built from its refusal alone, and says its reason, index and length
  (ltr8-io/ltr8-unicode-units#22).
