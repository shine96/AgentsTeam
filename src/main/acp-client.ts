import source from 'virtual:acp-client'
import type { Agent } from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'

/** The file name an agent saves its ACP client under. */
export function acpClientFile(agent: Agent): string {
  return `agentsteam-${agent.id}.mjs`
}

/**
 * The ACP client script for one agent (src/acp-client/client.mjs bundled with
 * socket.io-client), with the hub address, its token and name filled in.
 */
export function acpClientSource(agent: Agent, hubUrl: string): string {
  const fill = (s: string): string => JSON.stringify(s).slice(1, -1).replace(/'/g, "\\'")
  return source
    .replace('__AGENTSTEAM_HUB__', fill(hubUrl))
    .replace('__AGENTSTEAM_TOKEN__', fill(agent.token))
    .replace('__AGENTSTEAM_V__', String(PROTOCOL_VERSION))
    .replace('__AGENTSTEAM_NAME__', fill(agent.name))
}
