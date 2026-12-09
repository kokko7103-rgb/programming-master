/** 画面に表示してよいメッセージを持つ、想定内のエラー */
export class AppError extends Error {
  constructor(
    readonly code:
      | 'NOT_FOUND'
      | 'NO_ACTIVE_PROFILE'
      | 'INVALID_STATE'
      | 'CONTENT_UNAVAILABLE'
      | 'JAVA_UNAVAILABLE'
      | 'INVALID_BACKUP'
      | 'BACKUP_FAILED'
      | 'EXPORT_FAILED'
      | 'AI_NOT_READY'
      | 'AI_FAILED',
    message: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}
