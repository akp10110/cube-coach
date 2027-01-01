import { describe, expect, it } from 'vitest'
import { faceletAt } from '../../../src/core/facelets'
import { FACE_COLOR_NAMES } from '../../../src/render/colors'
import { MEET_LESSONS, pieceKind } from '../../../src/ui/learn/meetLessons'

describe('meet your cube', () => {
  it('has exactly one right answer to every question', () => {
    for (const { question } of MEET_LESSONS) {
      if (question) expect(question.answers.filter((a) => a.right)).toHaveLength(1)
    }
  })

  it('says what each lettered piece really is', () => {
    for (const { marks = [], question } of MEET_LESSONS) {
      for (const { index, label } of marks) {
        if (!label) continue
        const reply = question?.answers.find((a) => a.text === label)?.reply
        expect(reply).toContain(pieceKind(index))
      }
    }
  })

  it('asks for the color that is really in the middle of the front', () => {
    const { state, question } = MEET_LESSONS[0]
    const right = question?.answers.find((a) => a.right)?.text.toLowerCase()
    expect(right).toBe(FACE_COLOR_NAMES[faceletAt(state, 'F', 4)])
  })
})
