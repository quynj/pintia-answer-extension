type ExamTimingSession = {
  startedAt: number
  durationMinutes: number | null
  submittedAt: number | null
}

export function remainingExamSeconds(
  session: ExamTimingSession | null,
  now: number
): number | null {
  if (!session || session.durationMinutes === null) return null
  if (session.submittedAt !== null) return 0
  const deadline = session.startedAt + session.durationMinutes * 60_000
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

export function examDeadlineReached(session: ExamTimingSession, now: number): boolean {
  return session.durationMinutes !== null
    && session.submittedAt === null
    && session.startedAt + session.durationMinutes * 60_000 <= now
}

export function hasRunningTimedExam(sessions: Iterable<ExamTimingSession>): boolean {
  for (const session of sessions) {
    if (session.durationMinutes !== null && session.submittedAt === null) return true
  }
  return false
}
