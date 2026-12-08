/**
 * 教材の YAML を読む（content-builder・meta-builder で共通）。
 * アンカー（&）・エイリアス（*）・タグ（!）は使わない決まりにして、見つけたら止める。
 * 「- && と || で…」「- ! で反対に…」のように値の先頭に書くと YAML の記号として読まれ、
 * エラーにならずに文字だけが消えてしまうため。
 */
import YAML from 'yaml'

export function parseContentYaml(text: string): unknown {
  const lineCounter = new YAML.LineCounter()
  const doc = YAML.parseDocument(text, { lineCounter })
  if (doc.errors.length) throw doc.errors[0]
  const found: string[] = []
  const at = (range: readonly number[] | null | undefined): string =>
    range ? `${lineCounter.linePos(range[0]!).line} 行目` : ''
  YAML.visit(doc, {
    Alias(_, node) {
      found.push(`${at(node.range)}の「*${node.source}」`)
    },
    Node(_, node) {
      if (YAML.isAlias(node)) return
      if (node.anchor) found.push(`${at(node.range)}の「&${node.anchor}」`)
      if (node.tag) found.push(`${at(node.range)}の「${node.tag}」`)
    }
  })
  if (found.length) {
    throw new Error(
      `${found.join('、')}が YAML の記号（アンカー・タグ）として読まれ、文字が消えます。` +
        '「&」「*」「!」で始まる値は引用符で囲んでください'
    )
  }
  return doc.toJS()
}
