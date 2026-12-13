import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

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

// execFile errors can include the full command and prompt. Only display a
// machine-readable error code, never the command, stdout or stderr.
export function failureDetail(error) {
  let code = error.code
  for (const text of [error.stdout, error.stderr]) {
    if (typeof text !== 'string') continue
    try {
      code = JSON.parse(text).error?.code ?? code
    } catch {}
  }
  if (code === 'ENOENT')
    return 'CLI do Orca ausente. Confira a instalação no computador do plugin.'
  if (error.killed || code === 'ETIMEDOUT')
    return 'O Orca não respondeu a tempo. Confira as abas antes de repetir.'
  if (typeof code !== 'string' || !/^[a-z][a-z0-9_.-]{1,63}$/i.test(code))
    return 'Confira a conexão e as abas do projeto no Orca.'
  if (/selector|worktree|workspace|environment/.test(code))
    return 'Atualize o projeto em Integrações (' + code + ').'
  if (/denied|forbidden|permission/.test(code))
    return 'Confira as permissões no Orca (' + code + ').'
  return 'Código do Orca · ' + code
}

function fail(message) {
  throw Object.assign(Error(message), { office: message })
}

// Each request is submitted once. An ambiguous launch failure may have already
// created a billable session. Only reads of that exact session are retryable.
export async function pairedSession({
  agent,
  prompt,
  id,
  stop,
  extract,
  ownedChats,
  query,
  verify,
}) {
  let stage = 'Não foi possível confirmar o projeto no servidor pareado.'
  try {
    stop.throwIfAborted()
    const { environment, worktree, worktreeId } = await verify()
    stop.throwIfAborted()
    stage = 'O servidor não confirmou a abertura de ' + agent.name + '.'
    const launch = await query(
      [
        'agent',
        'launch',
        '--worktree',
        worktree,
        '--agent',
        agent.id,
        ...(agent.id === 'codex' ? ['--surface', 'chat'] : []),
        '--prompt',
        prompt,
      ],
      30000,
      environment,
      stop,
    )
    stop.throwIfAborted()
    if (launch.worktreeId !== worktreeId)
      fail('O Orca retornou um projeto diferente do solicitado. Confira as abas do servidor.')
    const session = launch.outcome
    const chat = session?.kind === 'structured'
    const handle = chat ? session.sessionId : session?.handle
    if (
      typeof handle !== 'string' ||
      !(chat
        ? /^[a-z0-9-]+$/i.test(handle)
        : session?.kind === 'terminal' && /^term_[\w.-]+$/.test(handle))
    )
      fail(
        'O servidor não identificou a sessão de ' +
          agent.name +
          '. Confira as abas antes de repetir.',
      )
    if (chat) {
      ownedChats.add(handle)
      if (ownedChats.size > 512) ownedChats.delete(ownedChats.values().next().value)
    }
    if (launch.prompt?.outcome === 'not-delivered')
      fail(
        'O servidor abriu ' +
          agent.name +
          ', mas não entregou o pedido. Confira a aba da sessão.',
      )
    stage = 'O servidor abriu ' + agent.name + ', mas a leitura da resposta falhou.'
    const args = chat
      ? ['agent', 'read', handle, '--limit', '20']
      : ['terminal', 'read', '--terminal', handle, '--screen', '--limit', '200']
    let failures = 0,
      finished = 0
    for (;;) {
      stop.throwIfAborted()
      let data
      try {
        data = await query([...args], 8000, environment, stop)
        failures = 0
      } catch (error) {
        if (++failures >= 3) throw error
        await sleep(1200, undefined, { signal: stop })
        continue
      }
      stop.throwIfAborted()
      let answer, done
      if (chat) {
        if (
          data.orcaSessionId !== handle ||
          data.kind !== 'chat' ||
          data.agent !== agent.id ||
          !Array.isArray(data.entries)
        )
          fail('O Orca não confirmou a identidade do chat aberto. Rodada interrompida.')
        for (const entry of data.entries) {
          if (
            entry.kind !== 'message' ||
            entry.role !== 'assistant' ||
            typeof entry.text !== 'string'
          )
            continue
          answer = extract(entry.text, id)
          if (answer) break
        }
        done = data.state === 'done'
      } else {
        const terminal = data.terminal
        if (terminal?.handle !== handle || !Array.isArray(terminal.tail))
          fail('O Orca não confirmou a identidade do terminal remoto. Rodada interrompida.')
        answer = extract(terminal.tail.join('\n'), id) || extract(terminal.tail.join(''), id)
        done = terminal.status === 'exited'
      }
      if (answer) return answer
      finished = done ? finished + 1 : 0
      if (finished >= 2)
        fail(
          'A sessão remota de ' +
            agent.name +
            ' terminou sem uma resposta identificada. Confira a aba no Orca.',
        )
      await sleep(1800, undefined, { signal: stop })
    }
  } catch (error) {
    if (error.office) throw error
    if (stop.aborted) {
      if (stop.reason?.name !== 'TimeoutError') throw stop.reason
      fail('Tempo esgotado. Confira a sessão remota de ' + agent.name + ' antes de repetir.')
    }
    fail(stage + ' ' + failureDetail(error))
  }
}
