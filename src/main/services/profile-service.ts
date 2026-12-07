import { randomUUID } from 'node:crypto'
import type { Db } from '../db/database'
import { transaction } from '../db/database'
import { AppStateRepository, UsersRepository } from '../db/repositories/users-repository'
import { AppError } from '../errors'
import {
  DEFAULT_SETTINGS,
  UserSettingsSchema,
  type CreateProfileInput,
  type UpdateProfileInput
} from '@shared/schemas'
import type { UserProfile } from '@shared/types'

const ACTIVE_KEY = 'active_user_id'

/** プロフィール（ローカルの学習者）と、その設定を扱う */
export class ProfileService {
  private readonly users: UsersRepository
  private readonly state: AppStateRepository

  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date()
  ) {
    this.users = new UsersRepository(db)
    this.state = new AppStateRepository(db)
  }

  list(): UserProfile[] {
    return this.users.list()
  }

  /** 選択中のプロフィール。未選択でも 1 人しかいなければその人を選ぶ */
  getActive(): UserProfile | null {
    const id = this.state.get(ACTIVE_KEY)
    const active = id ? this.users.get(id) : null
    if (active) return active
    const all = this.users.list()
    if (all.length === 1) {
      this.state.set(ACTIVE_KEY, all[0]!.id)
      return all[0]!
    }
    return null
  }

  requireActive(): UserProfile {
    const p = this.getActive()
    if (!p) throw new AppError('NO_ACTIVE_PROFILE', 'プロフィールが選択されていません。')
    return p
  }

  create(input: CreateProfileInput): UserProfile {
    const profile: UserProfile = {
      id: randomUUID(),
      username: input.username.trim(),
      primaryLanguage: input.primaryLanguage,
      createdAt: this.now().toISOString(),
      settings: { ...DEFAULT_SETTINGS, dailyGoalMinutes: input.dailyGoalMinutes }
    }
    transaction(this.db, () => {
      this.users.insert(profile)
      this.state.set(ACTIVE_KEY, profile.id)
    })
    return profile
  }

  switchTo(profileId: string): UserProfile {
    const p = this.users.get(profileId)
    if (!p) throw new AppError('NOT_FOUND', 'プロフィールが見つかりません。')
    this.state.set(ACTIVE_KEY, p.id)
    return p
  }

  updateActive(input: UpdateProfileInput): UserProfile {
    const current = this.requireActive()
    const settings = UserSettingsSchema.parse({ ...current.settings, ...(input.settings ?? {}) })
    const username = input.username?.trim() ?? current.username
    this.users.update(current.id, { username, settings })
    return { ...current, username, settings }
  }
}
