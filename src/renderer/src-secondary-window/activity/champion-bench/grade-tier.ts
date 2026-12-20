export function parseGradeTier(grade?: string | null): number | null {
  if (!grade) {
    return null
  }

  const normalized = grade.trim().toUpperCase()
  if (normalized === 'OP' || normalized === 'S+' || normalized === 'S') {
    return 0
  }

  const tierMatch = /^T([0-6])$/.exec(normalized)
  if (tierMatch) {
    return Number(tierMatch[1])
  }

  const letterMap: Record<string, number> = {
    A: 1,
    B: 2,
    C: 3,
    D: 4,
    E: 5
  }

  return letterMap[normalized] ?? null
}
