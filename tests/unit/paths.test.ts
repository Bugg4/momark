import { describe, expect, test } from 'vitest'
import { encodeUrl, isExternal, pathKey, relativeFrom, resolveFrom } from '../../src/core/paths'

describe('resolveFrom', () => {
  test.each([
    ['/home/a/book.md', 'chapters/one.md', '/home/a/chapters/one.md'],
    ['/home/a/sub/book.md', '../one.md', '/home/a/one.md'],
    ['C:\\Users\\Anna\\libro.md', 'capitoli/uno.md', 'C:\\Users\\Anna\\capitoli\\uno.md'],
    ['C:\\Users\\Anna\\libro.md', '..\\altro.md', 'C:\\Users\\altro.md'],
    ['C:\\Users\\Anna\\libro.md', 'D:/x/y.md', 'D:\\x\\y.md'],
    ['C:\\Users\\Anna\\libro.md', 'Capitolo%201%20(perch%C3%A9).md#top', 'C:\\Users\\Anna\\Capitolo 1 (perché).md'],
    ['\\\\nas\\casa\\doc\\libro.md', 'uno.md', '\\\\nas\\casa\\doc\\uno.md'],
  ])('%s + %s', (from, url, expected) => expect(resolveFrom(from, url)).toBe(expected))

  test('never contacts another computer', () => {
    expect(resolveFrom('C:\\a.md', '\\\\evil\\share\\x.png')).toBeNull()
    expect(resolveFrom('C:\\a.md', '//evil/share/x.png')).toBeNull()
    expect(resolveFrom('C:\\a.md', '%5C%5Cevil%5Cshare%5Cx.png')).toBeNull()
    expect(resolveFrom('/a.md', '//evil/share/x.png')).toBeNull()
    expect(resolveFrom(null, '//evil/share/x.png')).toBeNull()
  })

  test('needs a base for relative paths', () => expect(resolveFrom(null, 'a.md')).toBeNull())
})

test('relativeFrom', () => {
  expect(relativeFrom('/a/book.md', '/a/ch/one.md')).toBe('ch/one.md')
  expect(relativeFrom('/a/b/book.md', '/a/one.md')).toBe('../one.md')
  expect(relativeFrom('C:\\Users\\Anna\\b.md', 'c:\\users\\anna\\Ch\\1.md')).toBe('Ch/1.md')
  expect(relativeFrom('C:\\b.md', 'D:\\1.md')).toBe('D:/1.md')
})

test('encoded names resolve back', () => {
  for (const name of ['Capitolo 1.md', 'perché (bozza).md', '100% vero.md', 'a#b?.md', '%23.md']) {
    expect(resolveFrom('/d/x.md', encodeUrl(name))).toBe(`/d/${name}`)
  }
})

test('isExternal and pathKey', () => {
  expect(isExternal('https://x.it')).toBe(true)
  expect(isExternal('#top')).toBe(true)
  expect(isExternal('C:/x.md')).toBe(false)
  expect(pathKey('C:\\A.md')).toBe(pathKey('c:\\a.md'))
  expect(pathKey('/A.md')).not.toBe(pathKey('/a.md'))
})
