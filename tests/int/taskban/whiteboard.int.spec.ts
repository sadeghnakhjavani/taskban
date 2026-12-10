// @vitest-environment node
import { jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'

import { realtimeSecret, signTicket } from '@/lib/realtime/ticket'
import { cleanElements, fileIdsOf, mergeElements, type SceneElement } from '@/lib/whiteboard'

const el = (id: string, version: number, versionNonce = 1, extra: Partial<SceneElement> = {}): SceneElement => ({
  id,
  index: `a${id}`,
  type: 'rectangle',
  version,
  versionNonce,
  ...extra,
})

describe('mergeElements', () => {
  it('keeps both editors’ new elements', () => {
    const out = mergeElements([el('1', 1)], [el('2', 1)])
    expect(out.map((e) => e.id)).toEqual(['1', '2'])
  })

  it('takes the higher version of the same element', () => {
    expect(mergeElements([el('1', 5)], [el('1', 3)])[0]!.version).toBe(5)
    expect(mergeElements([el('1', 3)], [el('1', 5)])[0]!.version).toBe(5)
  })

  it('breaks a version tie by the lower versionNonce, the same on every peer', () => {
    const a = el('1', 4, 10, { strokeColor: 'red' })
    const b = el('1', 4, 20, { strokeColor: 'blue' })
    expect(mergeElements([a], [b])[0]!.strokeColor).toBe('red')
    expect(mergeElements([b], [a])[0]!.strokeColor).toBe('red')
  })

  it('keeps deletions as tombstones so a late save can’t bring them back', () => {
    const deleted = el('1', 6, 1, { isDeleted: true })
    const stale = el('1', 5)
    const out = mergeElements([deleted], [stale])
    expect(out[0]!.isDeleted).toBe(true)
  })

  it('orders by fractional index', () => {
    const out = mergeElements([el('b', 1, 1, { index: 'a2' })], [el('a', 1, 1, { index: 'a1' })])
    expect(out.map((e) => e.id)).toEqual(['a', 'b'])
  })
})

describe('cleanElements', () => {
  it('drops anything that is not an element', () => {
    const out = cleanElements([el('1', 1), null, 'x', { id: 2 }, { id: 'ok', type: 'text', version: 'x', versionNonce: 1 }])
    expect(out.map((e) => e.id)).toEqual(['1'])
  })

  it('accepts only arrays', () => {
    expect(cleanElements({ elements: [] })).toEqual([])
  })
})

describe('fileIdsOf', () => {
  it('lists the images still on the board', () => {
    const out = fileIdsOf([
      el('1', 1, 1, { fileId: 'f1', type: 'image' }),
      el('2', 1, 1, { fileId: 'f2', isDeleted: true, type: 'image' }),
      el('3', 1, 1, { fileId: 'f1', type: 'image' }),
    ])
    expect(out).toEqual(['f1'])
  })
})

describe('signTicket', () => {
  it('signs what the realtime server expects', async () => {
    process.env.REALTIME_SECRET ||= 'test-secret-test-secret-test-secret'
    const ticket = await signTicket({ avatar: null, name: 'سارا', role: 'view', room: 'wb:7', sub: '12' })
    const { payload } = await jwtVerify(ticket, realtimeSecret(), { algorithms: ['HS256'] })
    expect(payload).toMatchObject({ name: 'سارا', role: 'view', room: 'wb:7', sub: '12' })
    expect(Number(payload.exp) - Number(payload.iat)).toBe(60)
  })
})
