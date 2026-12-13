import { createHash } from 'node:crypto'

// Orca chat transcripts have no stable message ids. Keep only a digest of the
// most recent user entry per chat, never a transcript or an assistant reply.
const digest = (text) => createHash('sha256').update(text).digest('hex')

export function chatMonitor({ list, read, submit, commands }) {
  let current
  const status = (team) =>
    current?.team === team
      ? {
          detection: current.status,
          chatProviders: current.providers || [],
        }
      : { detection: 'Aguardando o projeto remoto em foco…' }
  function reset() {
    current = undefined
  }
  async function scan(team) {
    if (!team) return reset()
    if (current?.team !== team)
      current = { team, status: 'Conectando aos chats remotos…', seen: new Map() }
    const state = current
    if (state.busy) return
    state.busy = true
    try {
      const chats = await list(team)
      if (state !== current) return
      const first = !state.ready
      const previous = state.seen
      const next = new Map()
      let warning
      for (const chat of chats) {
        const id = chat.orcaSessionId
        const old = previous.get(id)
        if (old && old.time === chat.updatedAt && old.state === chat.state) {
          next.set(id, old)
          continue
        }
        if (state !== current) return
        const data = await read(team, id)
        if (state !== current) return
        if (
          data.kind !== 'chat' ||
          data.orcaSessionId !== id ||
          data.agent !== chat.agent ||
          !Array.isArray(data.entries)
        )
          throw Error('Chat não confirmado')
        const users = data.entries.filter((e) => e.kind === 'message' && e.role === 'user')
        const entry = users.at(-1)
        const text = typeof entry?.text === 'string' ? entry.text.trim() : ''
        const hash = text ? digest(text) : old?.hash
        next.set(id, { hash, time: chat.updatedAt, state: chat.state })
        // Establish a baseline on activation, focus change and reconnect. A newly
        // opened chat can start a round only on its first, still active request.
        if (first || !text || hash === old?.hash) continue
        if (!old && (users.length !== 1 || data.limited || chat.state !== 'working')) continue
        if (text.includes('[AI Factory]') || /AF(?:BEGIN|END)[a-f0-9]{16}/i.test(text)) continue
        if (
          text.startsWith('/') &&
          !commands.includes(
            text.match(/^\/(?:pstack:)?([a-z0-9-]+)(?:\s|$)/i)?.[1]?.toLowerCase(),
          )
        )
          continue
        if (entry.shortened || text.length > 2100) {
          warning = 'Pedido abreviado ou longo demais. Envie até 2.100 caracteres pelo Fluxo.'
          continue
        }
        if (await submit(team, text)) {
          state.last = Date.now()
          state.warning = undefined
        } else warning = 'Equipe ocupada. Envie o pedido pelo Fluxo quando a rodada terminar.'
      }
      state.providers = [...new Set(chats.map((chat) => chat.agent))]
      state.seen = next
      state.ready = true
      if (warning) state.warning = warning
      state.status =
        'Detecção ativa · ' +
        chats.length +
        (chats.length === 1 ? ' chat' : ' chats') +
        (state.last
          ? ' · Última rodada às ' + new Date(state.last).toLocaleTimeString('pt-BR')
          : '') +
        (state.warning ? ' · ' + state.warning : '')
    } catch {
      state.providers = []
      state.ready = false
      state.status =
        'Não foi possível consultar os chats pelo CLI do Orca. Tentando reconectar…'
    } finally {
      state.busy = false
    }
  }
  return { scan, reset, status }
}
