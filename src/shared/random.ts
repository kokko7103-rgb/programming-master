/** 文字列から決まる乱数（同じ種なら、いつ・どこで実行しても同じ結果になる） */
export function seededRandom(seed: string): () => number {
  // FNV-1a で種を 32 ビットにし、xorshift32 で乱数列を作る
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  let s = h >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 0x1_0000_0000
  }
}

/** 種から決まる順番に並べ替える（元の配列は変えない） */
export function shuffleWithSeed<T>(items: readonly T[], seed: string): T[] {
  const rand = seededRandom(seed)
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}
