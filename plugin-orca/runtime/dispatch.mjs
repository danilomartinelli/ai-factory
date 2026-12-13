import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { names } from './src/sim.mjs'
import { keys, roles, complete } from './team.mjs'

// Rules keep the original request in the source application. Each pair is a
// suggested implementation plan and a separate acceptance check.
const recipes = {
  ui: [
    'interface',
    'Mapeie os estados da tela e adapte o layout às larguras disponíveis.',
    'Confira teclado, contraste, telas estreitas e estados de erro.',
  ],
  api: [
    'API',
    'Defina o contrato de entrada, a resposta e os erros antes de integrar.',
    'Valide entradas inválidas, falhas de rede e respostas repetidas.',
  ],
  fix: [
    'correção',
    'Isole a causa com uma reprodução mínima antes de corrigir.',
    'Registre um teste que falha antes da correção e passa depois.',
  ],
  test: [
    'testes',
    'Separe o cenário principal dos casos extremos e de erro.',
    'Confira se os testes são independentes e reproduzíveis.',
  ],
  docs: [
    'documentação',
    'Organize pré-requisitos, exemplo de uso e resultado esperado.',
    'Verifique nomes, links e se o exemplo funciona em um ambiente limpo.',
  ],
  data: [
    'dados',
    'Compare o esquema atual com o necessário e planeje uma mudança reversível.',
    'Valide dados existentes, duplicatas, valores ausentes e reversão.',
  ],
  general: [
    'pedido',
    'Separe o objetivo das restrições e planeje o menor passo verificável.',
    'Compare o resultado com cada requisito e indique o que ficou sem validação.',
  ],
}
export function settings(config) {
  const workers = [4, 0, 2, 1, 3, 5].filter((i) => config?.[keys[i]]?.url && config[keys[i]].model)
  const mode =
    config?.automatic === false
      ? 'off'
      : config?.automatic === true && workers.length >= 2
        ? 'models'
        : 'rules'
  const waitMs =
    mode === 'models' ? Math.max(0, Math.min(20000, Number(config.waitMs ?? 1500) || 0)) : 0
  return { mode, waitMs, workers: mode === 'models' ? workers : [4, 5] }
}

export function dispatcher(config, { record, add, notify, native }, delay = 1800) {
  const options = settings(config)
  const { mode, workers } = options
  const messages = [],
    backlog = [],
    seen = new Map()
  let current = null,
    manual = false

  function say(job, agent, to, text, target) {
    messages.unshift({
      agent,
      to,
      actor: job.names?.[agent],
      target: target ?? job.names?.[to],
      text,
      time: Date.now(),
      source: job.origin,
      job: job.id,
      mode: job.mode,
    })
    messages.length = Math.min(80, messages.length)
  }
  function setTask(task, status) {
    task.status = status
    task.last = Date.now()
    record(task, status === 'running' ? 'start' : status)
  }
  function ticket(job, agent, title) {
    const t = {
      agent,
      id: randomUUID(),
      title,
      actor: job.names?.[agent],
      delegated: true,
      parent: job.id,
      source: job.origin,
      mode: job.mode,
      status: 'queued',
      last: Date.now(),
    }
    job.tickets.push(t)
    add(t)
    return t
  }
  function stop(job, status = 'cancel') {
    job.controller.abort()
    for (const task of job.tickets)
      if (['queued', 'running'].includes(task.status)) setTask(task, status)
    job.resolve(null)
    job.prompt = ''
  }
  function cancel(id) {
    const job = current?.id === id ? current : backlog.find((item) => item.id === id)
    if (!job) return
    if (job !== current) backlog.splice(backlog.indexOf(job), 1)
    stop(job)
    notify()
  }
  function enqueue(origin, input, manualTeam) {
    const useNative = !!native && input.orca === true && typeof input.cwd === 'string'
    if (
      (mode === 'off' && !useNative) ||
      typeof input.topic !== 'string' ||
      !Object.hasOwn(recipes, input.topic) ||
      !input.requestId
    )
      return
    if (backlog.length >= 12) {
      record(origin, 'overflow')
      return
    }
    const [label, plan, verify] = recipes[input.topic]
    const useModels =
      mode === 'models' &&
      typeof input.prompt === 'string' &&
      input.prompt.trim() &&
      input.prompt.length <= 12000
    const agents = useNative ? [] : useModels ? [...workers] : [4, 5]
    if (agents[0] === origin.agent) agents.push(agents.shift())
    const job = {
      id: origin.id,
      origin: origin.agent,
      agents,
      label,
      plan,
      verify,
      prompt: useNative
        ? typeof input.prompt === 'string'
          ? input.prompt
          : ''
        : useModels
          ? input.prompt
          : '',
      cwd: useNative ? input.cwd : undefined,
      manual: !!input.manual,
      manualTeam,
      mode: useNative ? 'orca' : useModels ? 'models' : 'rules',
      controller: new AbortController(),
      tickets: [],
      speaker: null,
    }
    job.ready = new Promise((resolve) => (job.resolve = resolve))
    if (!useNative) {
      const lead = agents[0]
      ticket(job, lead, 'Planejar · ' + label)
      for (const agent of agents.slice(1)) ticket(job, agent, 'Revisar · ' + label)
      if (useModels) ticket(job, lead, 'Consolidar · ' + label)
      record(job.tickets[0], 'queue')
    }
    backlog.push(job)
    pump()
    return job
  }
  async function run(job) {
    if (job.mode === 'orca') {
      await native.run(job, {
        ticket: (agent, title) => ticket(job, agent.slot, title),
        set: setTask,
        notify,
        say: (agent, to, text, target) => say(job, agent, to, text, target),
      })
      job.prompt = ''
      await sleep(delay, undefined, { signal: job.controller.signal })
      return
    }
    const { agents, origin, tickets } = job
    const lead = agents[0],
      signal = job.controller.signal
    say(job, origin, lead, 'Pode dividir este pedido de ' + job.label + ' com a equipe?')
    const history = [{ role: 'user', content: job.prompt }]
    // The coordinator assigns concrete deliverables. Text-only endpoints may
    // return prose instead of JSON, so keep role-based assignments as a fallback.
    for (const [index, task] of tickets.entries()) {
      signal.throwIfAborted()
      const i = task.agent,
        final = index === tickets.length - 1
      const to = final ? origin : tickets[index + 1].agent
      job.speaker = i
      setTask(task, 'running')
      notify()
      let answer
      if (job.mode === 'models') {
        const instruction =
          index === 0
            ? 'Divida o pedido entre ' +
              agents
                .slice(1)
                .map((a) => names[a] + ' (' + roles[a] + ')')
                .join(', ') +
              '. Responda em JSON com "plano" (resumo curto) e "tarefas" (objeto com nome de cada bot como chave e instrução concreta como texto).'
            : final
              ? 'Sintetize a solução para ' +
                names[origin] +
                ' com base nas contribuições. Inclua resultados, decisões e uma verificação concreta.'
              : 'Execute a análise delegada e entregue o resultado concreto em texto. Sua tarefa é ' +
                task.title +
                '. Considere as contribuições anteriores.'
        const system =
          'Você é ' +
          names[i] +
          '. ' +
          roles[i] +
          ' Responda em português em até 160 palavras. Não possui acesso ao computador. Nunca afirme ter alterado arquivos ou executado testes. ' +
          instruction
        const text = await complete(
          config[keys[i]],
          [{ role: 'system', content: system }, ...history],
          signal,
        )
        signal.throwIfAborted()
        answer = text.slice(0, 3500)
        if (index === 0) {
          let proposal
          try {
            proposal = JSON.parse(answer.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, ''))
          } catch {}
          if (typeof proposal?.plano === 'string' && proposal.plano.trim()) answer = proposal.plano
          for (const sub of tickets.slice(1, -1)) {
            const assigned = proposal?.tarefas?.[names[sub.agent]]
            sub.title =
              typeof assigned === 'string' && assigned.trim()
                ? assigned.trim().slice(0, 220)
                : roles[sub.agent] + ' · ' + job.label
            say(job, lead, sub.agent, sub.title)
          }
        }
        history.push({ role: 'user', content: names[i] + ': ' + text.slice(0, 3500) })
      } else {
        await sleep(delay, undefined, { signal })
        answer = index === 0 ? job.plan + ' Pode definir a validação?' : job.verify
      }
      signal.throwIfAborted()
      task.result = answer
      setTask(task, 'done')
      say(job, i, to, answer)
      job.speaker = null
      if (final) job.resolve(job.mode === 'models' ? answer : null)
      notify()
    }
    job.prompt = ''
    await sleep(delay, undefined, { signal })
  }
  async function pump() {
    if (manual || current || !backlog.length) return
    const job = (current = backlog.shift())
    try {
      await run(job)
    } catch (error) {
      if (!job.controller.signal.aborted) {
        const failed = job.tickets.find((t) => t.status === 'running')
        const fault =
          job.mode === 'orca'
            ? error.office ||
              'Não foi possível acessar a equipe do Orca. Confira o projeto e as permissões.'
            : 'A delegação falhou. Verifique o modelo e a conexão.'
        const target =
          failed ||
          job.tickets.findLast((t) => t.status === 'error') ||
          job.tickets.find((t) => t.status === 'queued') ||
          ticket(job, job.origin, 'Delegação indisponível')
        target.result = fault
        setTask(target, 'error')
        say(job, target.agent, job.origin, fault, job.flow ? 'Solicitante' : undefined)
        stop(job)
      }
    } finally {
      current = null
      notify()
      pump()
    }
  }
  return {
    options,
    seenBefore(id) {
      if (!id) return false
      const now = Date.now()
      if ((seen.get(id) || 0) > now) return true
      seen.set(id, now + 15 * 60 * 1000)
      if (seen.size > 2048) seen.delete(seen.keys().next().value)
      return false
    },
    enqueue,
    cancel,
    setManual(value) {
      manual = value
      if (!manual) pump()
    },
    active: () => current?.id,
    snapshot() {
      return {
        automation: {
          ...options,
          harness: !!native?.harness,
          mode: native?.configured ? 'orca' : options.mode,
          queued: backlog.length,
        },
        messages,
        meeting: current && {
          id: current.id,
          automatic: true,
          names: current.names,
          flow: current.flow?.panel || current.flow?.title,
          mode: current.mode,
          source: current.origin,
          speaker: current.speaker,
          participants: current.flow
            ? current.agents
            : [...new Set([current.origin, ...current.agents])],
          goal: current.label,
        },
      }
    },
  }
}
