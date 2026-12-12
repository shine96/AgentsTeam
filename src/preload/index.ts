import { contextBridge, ipcRenderer } from 'electron'
import type { Api, AppState } from '@shared/types'

const call =
  (ch: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(ch, ...args)

const api: Api = {
  getState: call('getState') as Api['getState'],
  onState(cb) {
    const fn = (_: unknown, s: AppState): void => cb(s)
    ipcRenderer.on('state', fn)
    return () => ipcRenderer.removeListener('state', fn)
  },
  addAgent: call('addAgent') as Api['addAgent'],
  updateAgent: call('updateAgent') as Api['updateAgent'],
  removeAgent: call('removeAgent') as Api['removeAgent'],
  setMaster: call('setMaster') as Api['setMaster'],
  sendMessage: call('sendMessage') as Api['sendMessage'],
  cancelItem: call('cancelItem') as Api['cancelItem'],
  clearHistory: call('clearHistory') as Api['clearHistory'],
  getJoinPrompt: call('getJoinPrompt') as Api['getJoinPrompt'],
  updateSettings: call('updateSettings') as Api['updateSettings'],
  copy: call('copy') as Api['copy'],
  createSkill: call('createSkill') as Api['createSkill'],
  importSkills: call('importSkills') as Api['importSkills'],
  getSkill: call('getSkill') as Api['getSkill'],
  saveSkill: call('saveSkill') as Api['saveSkill'],
  removeSkill: call('removeSkill') as Api['removeSkill'],
  setSkillEnabled: call('setSkillEnabled') as Api['setSkillEnabled'],
  revealSkill: call('revealSkill') as Api['revealSkill'],
  addMcpServer: call('addMcpServer') as Api['addMcpServer'],
  updateMcpServer: call('updateMcpServer') as Api['updateMcpServer'],
  removeMcpServer: call('removeMcpServer') as Api['removeMcpServer'],
  reconnectMcpServer: call('reconnectMcpServer') as Api['reconnectMcpServer'],
  checkForUpdates: call('checkForUpdates') as Api['checkForUpdates'],
  installUpdate: call('installUpdate') as Api['installUpdate'],
  setInstallWhenIdle: call('setInstallWhenIdle') as Api['setInstallWhenIdle'],
  openReleases: call('openReleases') as Api['openReleases'],
  verifyAgent: call('verifyAgent') as Api['verifyAgent'],
  sendUpgrade: call('sendUpgrade') as Api['sendUpgrade'],
  getAcpSetup: call('getAcpSetup') as Api['getAcpSetup'],
  createHtmlPreview: call('createHtmlPreview') as Api['createHtmlPreview'],
  openHtmlExternal: call('openHtmlExternal') as Api['openHtmlExternal'],
  importThemes: call('importThemes') as Api['importThemes'],
  removeTheme: call('removeTheme') as Api['removeTheme'],
  fetchA2aCard: call('fetchA2aCard') as Api['fetchA2aCard'],
  resetA2aKey: call('resetA2aKey') as Api['resetA2aKey'],
  breadcrumb: (text: string) => ipcRenderer.send('breadcrumb', String(text).slice(0, 120))
}

contextBridge.exposeInMainWorld('api', api)
