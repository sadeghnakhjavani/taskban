const LINKS = /\bhttps?:\/\/\S+/gi

/**
 * One direction for a whole multiline field, from its first letter outside links; undefined when
 * there is none. A textarea's own dir="auto" resolves every line by itself, so a new empty line
 * jumps the caret to the left in Persian text.
 */
export const textDir = (text: string): 'ltr' | 'rtl' | undefined => {
  const letter = text.replace(LINKS, ' ').match(/\p{L}/u)?.[0]
  if (!letter) return undefined
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(letter) ? 'rtl' : 'ltr'
}
