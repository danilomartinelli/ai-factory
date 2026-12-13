import { readFileSync } from 'node:fs'
import { names } from './src/sim.mjs'
export const keys = ['codex', 'claude', 'cursor', 'gemini', 'openbot', 'grok']
export const roles = [
  'Defina a lógica.',
  'Revise os riscos da implementação.',
  'Planeje a interface.',
  'Planeje a validação.',
  'Coordene a reunião.',
  'Questione a proposta e sugira melhorias.',
]
export function teamConfig(root = import.meta.url) {
  try {
    return JSON.parse(readFileSync(new URL('team.local.json', root), 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Revise o JSON de team.local.json.')
    return {}
  }
}
export function conference(config, notify, delay = 4000) {
  const entries = keys.map((key) => config?.[key])
  const order = [4, 0, 2, 1, 3, 5].filter((i) => entries[i]?.url && entries[i]?.model)
  const messages = []
  let meeting = null
  function post(agent, to, text) {
    messages.unshift({ agent, to, text, time: Date.now() })
    messages.length = Math.min(80, messages.length)
  }
  function finish() {
    if (!meeting) return
    meeting.controller.abort()
    meeting = null
    notify()
  }
  async function run(room) {
    const history = [{ role: 'user', content: room.goal }]
    const rounds = [...order, order[0]]
    for (const [index, i] of rounds.entries()) {
      if (meeting !== room) return
      const agent = entries[i],
        final = index === rounds.length - 1
      room.speaker = i
      notify()
      try {
        const text = await complete(
          agent,
          [
            {
              role: 'system',
              content:
                'Você é ' +
                names[i] +
                '. ' +
                roles[i] +
                ' Responda em português em até 60 palavras. Não execute ações. ' +
                (final
                  ? 'Resuma o acordo e distribua os próximos passos.'
                  : 'Proponha uma ação concreta levando em conta as falas anteriores e passe a palavra para ' +
                    names[rounds[index + 1]] +
                    '.'),
            },
            ...history,
          ],
          room.controller.signal,
        )
        if (meeting !== room) return
        const answer = text.trim().slice(0, 2000)
        post(i, rounds[index + 1] ?? order[1], answer)
        history.push({ role: 'user', content: names[i] + ': ' + answer })
        room.speaker = null
        notify()
        await new Promise((resolve) => setTimeout(resolve, delay))
      } catch {
        if (meeting === room) {
          room.error =
            'Falha na resposta de ' + names[i] + '. Verifique a URL, o modelo e as credenciais.'
          room.speaker = null
          notify()
        }
        return
      }
    }
    if (room === meeting) finish()
  }
  return {
    snapshot: () => ({
      members: order,
      messages,
      meeting: meeting && { goal: meeting.goal, speaker: meeting.speaker, error: meeting.error },
    }),
    update({ action, goal }) {
      if (action === 'finish') {
        finish()
        return 204
      }
      if (action !== 'start' || typeof goal !== 'string' || !goal.trim() || goal.length > 180)
        return 400
      if (meeting || order.length < 2) return 409
      meeting = { goal: goal.trim(), controller: new AbortController() }
      run(meeting)
      return 204
    },
  }
}

export async function complete(agent, messages, signal) {
  const target = new URL(agent.url)
  if (
    target.protocol !== 'https:' &&
    !(target.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
  )
    throw Error('Use HTTPS para modelos externos.')
  const response = await fetch(target, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    headers: {
      'Content-Type': 'application/json',
      ...(agent.key ? { Authorization: 'Bearer ' + agent.key } : {}),
    },
    body: JSON.stringify({ model: agent.model, messages }),
  })
  if (!response.ok) throw Error('Falha no provedor')
  const text = (await response.json()).choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw Error('Resposta vazia')
  return text.trim()
}
