import { describe, expect, it } from 'vitest'

import { safeUrl, sanitizeMindmap } from '@/lib/mindmapSanitize'

describe('sanitizeMindmap', () => {
  it('strips script vectors from rich node text but keeps formatting', () => {
    const out = sanitizeMindmap({
      data: {
        richText: true,
        text: '<p><strong>سلام</strong><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a></p>',
      },
      children: [],
    })
    expect(out.data.text).toBe(
      '<p><strong>سلام</strong><a rel="noopener noreferrer" target="_blank">x</a></p>',
    )
  })

  it('escapes plain node text, which the rich-text editor would otherwise run as HTML', () => {
    const out = sanitizeMindmap({
      data: { text: '<img src=x onerror=alert(1)> & c', generalization: [{ text: '<b>s</b>' }] },
      children: [],
    })
    expect(out.data.text).toBe('<p>&lt;img src=x onerror=alert(1)&gt; &amp; c</p>')
    expect(out.data.generalization[0].text).toBe('<p>&lt;b&gt;s&lt;/b&gt;</p>')
    expect(sanitizeMindmap(out)).toEqual(out)
  })

  it('cleans labels, relationship texts and URLs at any depth', () => {
    const out = sanitizeMindmap({
      data: {
        text: 'root',
        hyperlink: 'javascript:alert(1)',
        hyperlinkTitle: '</title><script>alert(1)</script>',
        image: 'data:image/svg+xml;base64,PHN2Zz4=',
        associativeLineText: { uid1: '<img src=x onerror=alert(1)>label' },
      },
      children: [
        {
          data: { text: 'child', richText: true, hyperlink: 'https://example.com/a' },
          children: [],
        },
      ],
    })
    expect(out.data.hyperlink).toBe('')
    expect(out.data.hyperlinkTitle).toBe('/titlescriptalert(1)/script')
    expect(out.data.image).toBe('')
    expect(out.data.associativeLineText.uid1).toBe('img src=x onerror=alert(1)label')
    expect(out.children[0]!.data.hyperlink).toBe('https://example.com/a')
  })

  it('drops prototype-polluting keys', () => {
    const out = sanitizeMindmap(JSON.parse('{"data":{"text":"x","__proto__":{"polluted":true}}}'))
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(out.data)).toEqual(['text', 'richText'])
  })
})

describe('safeUrl', () => {
  it('accepts http(s), same-origin paths and raster data images only', () => {
    expect(safeUrl('https://x.com')).toBe('https://x.com/')
    expect(safeUrl('/api/media/file/a.png')).toBe('/api/media/file/a.png')
    expect(safeUrl('//evil.com')).toBe('')
    expect(safeUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(safeUrl(' JavaScript:alert(1)')).toBe('')
  })
})
