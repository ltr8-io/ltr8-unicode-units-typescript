import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes, exactly: a name that is not listed here is no promise to a caller.
 */
describe('the surface of the library', () => {
  it('is the names listed here and no other', () => {
    expect(Object.keys(library).sort()).toEqual(
      [
        // Code points.
        'codePointAt',
        'codePointIndex',
        'codePointLength',
        'isLongerThanCodePoints',
        'isShorterThanCodePoints',
        // UTF-8.
        'checkUtf8',
        'decodeUtf8',
        'isLongerThanUtf8Bytes',
        'isShorterThanUtf8Bytes',
        'isValidUtf8',
        'utf8Index',
        'utf8Length',
        'utf8Refusal',
        'Utf8SyntaxError',
        // UTF-16.
        'loneSurrogateIndex',
        'utf16Index',
        'utf16Length',
        // A refused text, quoted.
        'quote',
      ].sort(),
    );
  });
});
