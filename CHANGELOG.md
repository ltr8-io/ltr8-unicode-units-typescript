# Changelog

What each version of `ltr8-unicode-units-typescript` changed. The versions are the project's, the
same in every port.

## Unreleased

The first release. It measures text in code points, UTF-8 octets and UTF-16 units, judges and
decodes UTF-8 strictly, converts positions between those units, steps through a string by code
points, names a code point, and quotes or escapes a refused text for a message. A refusal, and
every error the library throws, holds nothing of the text it was given: a `Utf8SyntaxError` is
built from its refusal alone, and says its reason, index and length.
