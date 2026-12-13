export const names = ['Codex', 'Claude', 'Cursor', 'Gemini', 'OpenBot', 'Grok Bot']
const samples = [
  [
    'Implementar autenticação JWT',
    'Refatorar serviço de pagamentos',
    'Criar endpoint de usuários',
    'Corrigir validação de login',
  ],
  [
    'Revisar pull request #42',
    'Documentar a API REST',
    'Analisar logs de produção',
    'Revisar fluxo de cadastro',
  ],
  [
    'Ajustar layout do dashboard',
    'Criar menu de navegação',
    'Otimizar página inicial',
    'Corrigir estilos do formulário',
  ],
  [
    'Escrever testes de integração',
    'Analisar métricas de uso',
    'Mapear cobertura dos testes',
    'Verificar acessibilidade',
  ],
  ['Planejar a próxima entrega', 'Organizar o backlog', 'Priorizar tarefas', 'Revisar o cronograma'],
  ['Avaliar riscos da entrega', 'Analisar cenários de falha', 'Validar requisitos', 'Auditar os testes'],
]
export function simulation() {
  const now = Date.now()
  const tasks = [68, 42, 85, 100, 53, 26].map((progress, agent) => ({
    agent,
    title: samples[agent][0],
    progress,
    status: agent === 3 ? 'done' : 'running',
    duration: [113, 158, 139, 100, 95, 87][agent],
  }))
  const log = [
    [3, 'done', 'concluiu os testes de integração'],
    [2, 'code', 'atualizou Dashboard.tsx'],
    [0, 'code', 'criou o arquivo auth.ts'],
    [1, 'start', 'iniciou a revisão do PR #42'],
    [0, 'start', 'iniciou a autenticação JWT'],
    [2, 'start', 'iniciou ajustes no dashboard'],
  ].map(([agent, type, text], i) => ({ agent, type, text, time: now - i * 61000 - 10000 }))
  const idle = [0, 0, 0, 10, 0, 0],
    seq = names.map(() => 1)
  const messages = []
  let clock = 0,
    chatter = 0,
    nextChat = 5,
    meeting = null
  const rounds = [
    [0, 1, 'Claude, pode revisar o login?'],
    [1, 0, 'Sim! Vou conferir a expiração do token.'],
    [4, 5, 'Grok, qual o risco da entrega?'],
    [5, 4, 'Ainda falta validar o login no celular.'],
    [2, 3, 'Gemini, testa o painel no celular?'],
    [3, 2, 'Vou testar em duas resoluções.'],
    [0, 2, 'A API de usuários já está pronta.'],
    [2, 0, 'Ótimo! Vou ligar a lista à API.'],
    [1, 0, 'E se o token expirar durante o envio?'],
    [0, 1, 'Vou renovar a sessão antes de enviar.'],
    [5, 4, 'O teste de regressão entrou na fila.'],
    [4, 3, 'Gemini, avise quando terminar.'],
  ]
  function post(agent, to, text) {
    messages.unshift({ agent, to, text, time: Date.now(), at: clock })
    messages.length = Math.min(80, messages.length)
  }
  post(4, 5, 'Como está o novo painel?')
  post(5, 4, 'A equipe está revisando o acesso.')
  post(...rounds[chatter++])
  const requests = []
  let serial = 0
  function request(source, goal) {
    if (meeting) requests.push({ source, goal })
    else gather(goal, source)
  }
  function gather(goal, source) {
    meeting = { goal, index: 0, next: clock + 2.75 }
    if (source != null) {
      Object.assign(meeting, { automatic: true, id: ++serial, source, mode: 'sim' })
      addEvent(source, 'start', 'delegou uma tarefa à equipe')
      post(source, 4, 'Equipe, preciso de apoio em “' + goal + '”.')
      return
    }
    addEvent(4, 'start', 'reuniu a equipe no 2º andar')
    post(4, 5, 'Vamos discutir “' + goal + '”.')
  }
  function talk(dt) {
    clock += dt
    if (meeting) {
      if (clock < meeting.next) return
      const { goal, index } = meeting
      const plan = meeting.automatic
        ? [
            [4, 0, 'Codex, identifique a lógica necessária.'],
            [0, 2, 'Vou cuidar da implementação. Cursor, revise a interface.'],
            [2, 1, 'Vou conferir os estados da tela. Claude, veja as falhas.'],
            [1, 3, 'Vou listar os casos de erro. Gemini, prepare os testes.'],
            [3, 5, 'Vou cobrir o fluxo principal. Grok, pode revisar os riscos?'],
            [5, 4, 'Sim. Inclua a validação antes da entrega.'],
            [4, meeting.source, 'Distribuí as responsabilidades. Vamos às mesas!'],
          ]
        : [
            [5, 0, 'Codex, qual é a primeira etapa?'],
            [0, 2, 'Vou preparar a lógica. Você cuida da interface?'],
            [2, 1, 'Sim. Claude, revisa os casos de erro?'],
            [1, 3, 'Pode deixar. Gemini, assuma os testes.'],
            [3, 5, 'Vou testar o fluxo principal e as falhas.'],
            [5, 4, 'Inclua uma revisão antes de publicar.'],
            [4, 0, 'Combinado. Dividi as tarefas entre vocês.'],
          ]
      post(...plan[index])
      if (index === plan.length - 1) {
        const roles = [
          'Implementar lógica',
          'Revisar erros',
          'Preparar interface',
          'Testar fluxos',
          'Coordenar entrega',
          'Validar riscos',
        ]
        roles.forEach((role, i) => {
          if (i === meeting.source) return
          create(i, role + ' · ' + goal)
          if (meeting.automatic)
            Object.assign(tasks[0], { delegated: true, source: meeting.source, mode: 'sim' })
        })
        addEvent(
          4,
          'done',
          meeting.automatic ? 'distribuiu cinco subtarefas' : 'distribuiu seis tarefas',
        )
      }
      meeting.index++
      meeting.next = clock + 4
      if (index === plan.length - 1) meeting.end = clock + 3.9
      return
    }
    if (clock >= nextChat) {
      post(...rounds[chatter++ % rounds.length])
      nextChat = clock + 5
    }
  }
  function addEvent(agent, type, text) {
    log.unshift({ agent, type, text, time: Date.now() })
    log.length = Math.min(80, log.length)
  }
  function start(task) {
    task.status = 'running'
    addEvent(task.agent, 'start', 'iniciou “' + task.title + '”')
  }
  function create(agent, title) {
    const busy = tasks.some((t) => t.agent === agent && t.status === 'running')
    const t = { agent, title, status: 'queued', progress: 0, duration: 70 + Math.random() * 40 }
    tasks.unshift(t)
    if (!busy) start(t)
    else addEvent(agent, 'queue', 'recebeu “' + title + '” na fila')
    return busy
  }
  function tick(dt) {
    if (!dt) return
    if (meeting?.end <= clock + dt) finish()
    talk(dt)
    if (meeting) return
    for (let i = 0; i < names.length; i++) {
      const t = tasks.find((t) => t.agent === i && t.status === 'running')
      if (!t) {
        idle[i] -= dt
        if (idle[i] <= 0) create(i, samples[i][seq[i]++ % 4])
        continue
      }
      const prev = t.progress
      t.progress = Math.min(100, t.progress + (100 * dt) / t.duration)
      if (t.progress === 100) {
        t.status = 'done'
        addEvent(i, 'done', 'concluiu “' + t.title + '”')
        const next = tasks.findLast((j) => j.status === 'queued' && j.agent === i)
        if (next) start(next)
        else idle[i] = 14 + i * 4
        const done = tasks.filter((j) => j.status === 'done')
        if (done.length > 50) tasks.splice(tasks.indexOf(done.at(-1)), 1)
      } else if (Math.floor(prev / 25) !== Math.floor(t.progress / 25)) {
        addEvent(
          i,
          'code',
          ['', '', 'avançou em “' + t.title + '”', 'está validando “' + t.title + '”'][
            Math.floor(t.progress / 25)
          ] || 'analisou os arquivos do projeto',
        )
      }
    }
  }
  function finish() {
    if (!meeting) return
    meeting = null
    nextChat = clock + 5
    addEvent(4, 'done', 'encerrou a reunião')
    const next = requests.shift()
    if (next) gather(next.goal, next.source)
  }
  return {
    tasks,
    log,
    tick,
    create,
    messages,
    gather,
    request,
    finish,
    get clock() {
      return clock
    },
    get meeting() {
      return meeting
    },
  }
}
