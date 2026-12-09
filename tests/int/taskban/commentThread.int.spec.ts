import { describe, expect, it } from 'vitest'

import { threadComments } from '@/components/board/comments/thread'

const c = (id: number, parentId: null | number = null) => ({ id, parentId })

describe('threadComments', () => {
  it('puts each reply under the comment it answers, oldest first', () => {
    const list = [c(1), c(2), c(3, 1), c(4, 2), c(5, 3), c(6, 1)]
    expect(threadComments(list).map((r) => [r.comment.id, r.depth])).toEqual([
      [1, 0],
      [3, 1],
      [5, 2],
      [6, 1],
      [2, 0],
      [4, 1],
    ])
  })

  it('caps the indent and keeps replies to a deleted comment', () => {
    const list = [c(1), c(2, 1), c(3, 2), c(4, 3), c(5, 4), c(6, 99)]
    expect(threadComments(list).map((r) => r.depth)).toEqual([0, 1, 2, 3, 3, 0])
  })
})
