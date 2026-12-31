import { DOMParser } from '@xmldom/xmldom'

const invalidChar = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u

export function parseXml(text) {
  if (typeof text !== 'string' || invalidChar.test(text)) {
    throw new Error('无效 XML：输入不是合法的 XML 文本')
  }
  // xmldom tolerates bare ampersands and invalid numeric character references.
  // Ignore literal text inside comments, CDATA and processing instructions.
  const markup = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE\b|<!ENTITY\b|&#(x[\da-fA-F]+|\d+);|&(?!amp;|lt;|gt;|apos;|quot;)/g
  for (const [token, reference] of text.matchAll(markup)) {
    if (token === '<!DOCTYPE' || token === '<!ENTITY') throw new Error('XML 不允许 DTD 或实体声明')
    if (token === '&') throw new Error('无效 XML：非法实体引用')
    if (reference) {
      const code = Number(reference.startsWith('x') ? `0${reference}` : reference)
      if (code > 0x10ffff || invalidChar.test(String.fromCodePoint(code))) throw new Error('无效 XML：非法字符引用')
    }
  }
  const parser = new DOMParser({
    onError(_level, message) { throw new Error(`无效 XML：${message}`) },
  })
  const document = parser.parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml')
  if (document.doctype) throw new Error('XML 不允许 DTD')
  return document
}
