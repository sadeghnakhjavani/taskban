import { describe, expect, it } from 'vitest'

import { isPrivateAddress } from '@/lib/linkPreview'
import { commandFor, GO_KEYS, SHORTCUT_GROUPS, TARGET_KEYS } from '@/lib/shortcuts'

const press = (
  code: string,
  { going = false, inDialog = false, rtl = true, shiftKey = false } = {},
) => commandFor({ code, shiftKey }, { going, inDialog, rtl })

describe('keyboard shortcuts', () => {
  it('reads G then a letter as a section, before the letter’s own meaning', () => {
    expect(press('KeyG')).toEqual({ type: 'goPrefix' })
    expect(press('KeyT', { going: true })).toEqual({ href: '/tasks', type: 'go' })
    expect(press('KeyT')).toEqual({ action: 'today', type: 'target' })
  })

  it('mirrors the arrows in Persian', () => {
    expect(press('ArrowLeft', { rtl: true })).toEqual({ step: 1, type: 'period' })
    expect(press('ArrowLeft', { rtl: false })).toEqual({ step: -1, type: 'period' })
  })

  it('tells Shift apart', () => {
    expect(press('Slash')).toEqual({ action: 'search', type: 'target' })
    expect(press('Slash', { shiftKey: true })).toEqual({ type: 'help' })
    expect(press('KeyN', { shiftKey: true })).toEqual({ action: 'new-list', type: 'target' })
  })

  it('keeps navigation and app keys out of an open window', () => {
    expect(press('KeyG', { inDialog: true })).toBeNull()
    expect(press('KeyT', { going: true, inDialog: true })).toEqual({
      action: 'today',
      type: 'target',
    })
    expect(press('Digit1', { inDialog: true })).toBeNull()
    expect(press('KeyM', { inDialog: true })).toEqual({ action: 'comment', type: 'target' })
  })

  it('has no key bound twice, and lists every section', () => {
    expect(new Set(GO_KEYS.map((g) => g.code)).size).toBe(GO_KEYS.length)
    expect(new Set(TARGET_KEYS.map((k) => `${k.shift ?? false}${k.code}`)).size).toBe(
      TARGET_KEYS.length,
    )
    expect(SHORTCUT_GROUPS.find((g) => g.title === 'shortcuts.group.go')?.items).toHaveLength(
      GO_KEYS.length,
    )
  })
})

describe('link preview address guard', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    'fd00::1',
    'fe80::1',
    'not-an-address',
  ])('refuses %s', (address) => expect(isPrivateAddress(address)).toBe(true))

  it.each(['8.8.8.8', '93.184.215.14', '2606:4700:4700::1111'])('allows %s', (address) =>
    expect(isPrivateAddress(address)).toBe(false),
  )
})
