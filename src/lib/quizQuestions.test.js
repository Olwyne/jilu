import { describe, it, expect } from 'vitest'
import { getTodayQuestion } from './quizQuestions'

describe('getTodayQuestion', () => {
  it('même question toute la journée, y compris juste après minuit en heure d’été', () => {
    expect(getTodayQuestion(new Date(2026, 6, 14, 0, 10))).toBe(getTodayQuestion(new Date(2026, 6, 14, 12)))
    expect(getTodayQuestion(new Date(2026, 6, 15, 0, 10))).not.toBe(getTodayQuestion(new Date(2026, 6, 14, 12)))
  })
})
