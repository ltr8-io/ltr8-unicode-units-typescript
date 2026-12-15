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
        'codePointBefore',
        'nextCodePointIndex',
        'previousCodePointIndex',
        'codePointName',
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
        // A refused text, quoted or escaped.
        'escape',
        'quote',
      ].sort(),
    );
  });

  it('makes a Utf8SyntaxError a SyntaxError, of its own name and fields', () => {
    expect(Object.getPrototypeOf(library.Utf8SyntaxError.prototype)).toBe(SyntaxError.prototype);
    let error: unknown;
    try {
      library.decodeUtf8(Uint8Array.of(0x61, 0xe2, 0x82));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error).toMatchObject({
      name: 'Utf8SyntaxError',
      reason: 'TRUNCATED',
      index: 1,
      length: 2,
    });
  });

  it('answers a Utf8Refusal of exactly its members, frozen', () => {
    const refusal = library.utf8Refusal(Uint8Array.of(0x61, 0xe2, 0x82));
    expect(refusal).toStrictEqual({ reason: 'TRUNCATED', index: 1, length: 2 });
    expect(Object.keys(refusal ?? {}).sort()).toEqual(['index', 'length', 'reason']);
    expect(Object.isFrozen(refusal)).toBe(true);
  });
});
