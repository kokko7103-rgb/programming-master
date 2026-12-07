/**
 * 機能の実装状況。未実装の機能は画面に「準備中」と表示し、実装済みのように見せない（仕様ルール 11）。
 * 実装したら available を true にし、docs/CHANGELOG.md に記録する。
 */
export interface FeatureInfo {
  available: boolean
  /** 実装予定のフェーズ */
  phase: number
  title: string
  /** 準備中の画面で、何ができるようになるかを説明する */
  plannedSummary: string[]
}

export const FEATURES = {
  lessons: {
    available: true,
    phase: 1,
    title: 'レッスン',
    plannedSummary: []
  },
  codeEditor: {
    available: false,
    phase: 2,
    title: 'コードエディタ・コード実行',
    plannedSummary: [
      'Python・Java のコードをアプリ内で実行',
      'HTML と CSS のライブプレビュー',
      'エラー箇所をエディタ上に表示'
    ]
  },
  exercises: {
    available: false,
    phase: 2,
    title: '問題演習',
    plannedSummary: [
      '選択式・穴埋め・並び替え・コード記述・エラー修正の問題',
      'テストケースによる自動採点',
      '間違えた問題の復習'
    ]
  },
  projects: {
    available: false,
    phase: 4,
    title: 'プロジェクト制作',
    plannedSummary: [
      'じゃんけんゲーム、図書管理システム、ポートフォリオサイトなどの制作課題',
      '手順ごとのチェックとヒント',
      '複数ファイルの編集とプレビュー'
    ]
  },
  progressAnalytics: {
    available: false,
    phase: 3,
    title: '学習進捗の分析',
    plannedSummary: ['日別の学習時間グラフ', '概念ごとの正答率と苦手分野', '経験値（XP）とレベル']
  },
  achievements: {
    available: false,
    phase: 3,
    title: '実績・バッジ',
    plannedSummary: ['学習の節目で獲得できるバッジ', 'デイリーミッション', '連続学習の記録']
  },
  aiTutor: {
    available: false,
    phase: 5,
    title: 'AI 講師',
    plannedSummary: ['段階的なヒント', 'エラーの原因の説明', 'コードの解説']
  },
  backup: {
    available: false,
    phase: 3,
    title: 'データのバックアップ',
    plannedSummary: ['学習データの書き出しと読み込み']
  }
} as const satisfies Record<string, FeatureInfo>

export type FeatureKey = keyof typeof FEATURES
