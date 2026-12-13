import { service, changeHooks } from './service.mjs'
const kinds = [
  /\bcodex\b/i,
  /\bclaude\b/i,
  /\bcursor\b/i,
  /\bgemini\b/i,
  /\bopenbot\b/i,
  /\bgrok\b/i,
]
function nativeTasks({ agents }) {
  return agents.slice(0, 100).flatMap(({ agent, state, stateStartedAt }, index) => {
    const i = kinds.findIndex((re) => re.test(String(agent).replaceAll('_', ' ')))
    if (i < 0 || !['working', 'blocked', 'waiting', 'done'].includes(state)) return []
    const active = state === 'working'
    const title = active
      ? 'Trabalhando no Orca'
      : state === 'done'
        ? 'Sessão encerrada no Orca'
        : 'Aguardando sua resposta no Orca'
    // Never forward titles, task descriptions, session ids or terminal text.
    return [
      {
        id: 'orca-' + index,
        native: true,
        agent: i,
        title,
        status: active ? 'running' : state === 'done' ? 'done' : 'waiting',
        last: stateStartedAt,
      },
    ]
  })
}
async function localState(base) {
  if (!base) throw Error('Offline')
  const res = await fetch(base + '/api/state', {
    signal: AbortSignal.timeout(1400),
    redirect: 'error',
  })
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
    throw Error('Offline')
  const x = await res.json()
  if (x.factory !== 1 || !Array.isArray(x.tasks) || !Array.isArray(x.log))
    throw Error('Servidor incompatível')
  // Orca limits replies to 1 MiB. Keep recent conversations and all active tasks.
  for (const list of [x.messages, x.tasks, x.log]) {
    while (list.length > 10 && Buffer.byteLength(JSON.stringify(x)) > 900000) {
      const index = list.findLastIndex((t) => !['running', 'queued'].includes(t.status))
      if (index < 0) break
      list.splice(index, 1)
    }
  }
  return x
}
let current
export default async function activate(orca) {
  if (current) return current.ready
  current = service(orca)
  registerPanel(orca, current)
  await current.ready
}
export async function deactivate() {
  const active = current
  current = undefined
  await active?.close()
}
export function registerPanel(orca, local) {
  orca.panels.handle('office.team', async (input) => {
    if (!local.info?.managed)
      return {
        error:
          'Encerre o servidor independente para o plugin assumir o serviço automaticamente.',
      }
    return local.native.choices(input)
  })
  orca.panels.handle('office.saveTeam', (input) => {
    if (!local.info?.managed) throw Error('Serviço externo')
    return local.native.save(input)
  })
  orca.panels.handle('office.flow', async (input) => {
    if (!local.info?.managed)
      return { error: 'Confira o serviço do AI Factory em Integrações.' }
    try {
      return { id: await local.native.flow(input) }
    } catch (error) {
      return {
        error:
          error.office ||
          (error.message === 'Equipe ocupada'
            ? 'Já existe uma rodada em andamento. Acompanhe em Tarefas → Delegadas.'
            : 'Não foi possível iniciar. Confira a conexão do projeto e atualize o fluxo.'),
      }
    }
  })
  orca.panels.handle('office.hooks', (input) => changeHooks(input))
  // Slow remote status calls must not take the local panel offline.
  let status
  async function readStatus() {
    status ??= Promise.allSettled([
      (local.native ? local.native.activity() : orca.host.call('agents.list', {})).then(
        nativeTasks,
      ),
      local.native?.roster(),
    ]).finally(() => {
      status = undefined
    })
    let timer
    try {
      return await Promise.race([
        status,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve([]), 2300)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  orca.panels.handle('office.state', async () => {
    const [remote, [native, roster]] = await Promise.all([
      localState(local.base).catch(() => null),
      readStatus(),
    ])
    if (!remote && !native?.value) throw Error('Sem conexão')
    const x = remote || {
      nativeOnly: true,
      tasks: [],
      seen: [],
      log: [],
      messages: [],
      members: [],
      meeting: null,
      automation: { mode: 'off' },
    }
    if (local.info) x.service = local.info
    if (roster?.value) x.roster = roster.value
    const busy = new Set(
      x.tasks.filter((t) => !t.role && t.status === 'running').map((t) => t.agent),
    )
    for (const t of native?.value || []) {
      if (busy.has(t.agent) || (!x.nativeOnly && t.status === 'done')) continue
      x.tasks.push(t)
      if (x.nativeOnly)
        x.log.push({
          agent: t.agent,
          type: t.status === 'done' ? 'done' : t.status === 'waiting' ? 'queue' : 'start',
          text: t.title,
          time: t.last,
        })
    }
    if (x.nativeOnly) x.log.sort((a, b) => b.time - a.time)
    return x
  })
  orca.panels.handle('office.meeting', async ({ action, goal, id, workspace }) => {
    if (
      !['finish', 'start'].includes(action) ||
      (action === 'start' && (typeof goal !== 'string' || !goal.trim() || goal.length > 3000))
    )
      throw Error('Pedido inválido')
    if (action === 'start' && local.info?.managed && (workspace || local.native.configured))
      return local.native.manual(goal, workspace)
    const base = local.base
    await localState(base)
    const r = await fetch(base + '/api/meeting', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      headers: { 'content-type': 'application/json', 'x-ai-factory': 'meeting', origin: base },
      body: JSON.stringify(action === 'start' ? { action, goal } : { action, id }),
    })
    if (!r.ok) throw Error('Reunião indisponível')
    return true
  })
}
