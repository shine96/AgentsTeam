import { app } from 'electron'
import { langFromLocale, translate, type Lang, type LangSetting, type MessageKey, type Params } from '@shared/i18n'

let current: Lang = 'en'

/** Resolve the language setting ('system' follows the OS locale). */
export function setLanguage(setting: LangSetting): Lang {
  current = setting === 'system' ? langFromLocale(app.getLocale()) : setting
  return current
}

export function currentLang(): Lang {
  return current
}

/** Translate a user-facing message in the current UI language. */
export function t(key: MessageKey, params?: Params): string {
  return translate(current, key, params)
}
