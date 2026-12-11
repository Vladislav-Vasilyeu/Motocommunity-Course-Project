export type HistoryAnchor = { key: string; latestId: string | undefined }

/** Socket deliveries can be sparse; only an accepted HTTP page proves continuity. */
export function canKeepHistory(key: string, anchor: HistoryAnchor | undefined, messages: readonly { id: string }[]) {
  return anchor?.key === key && anchor.latestId !== undefined && messages.some(message => message.id === anchor.latestId)
}
