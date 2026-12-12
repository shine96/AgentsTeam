import { createContext, useContext } from 'react'
import { translate, type Lang, type MessageKey, type Params } from '@shared/i18n'

export const LangContext = createContext<Lang>('en')

export type T = (key: MessageKey, params?: Params) => string

/** Translator for the current UI language. */
export function useT(): T {
  const lang = useContext(LangContext)
  return (key, params) => translate(lang, key, params)
}
