// This pure routing function powers the panel preview and the actual worker.
import { skills, books } from './catalog.mjs'
export const roles = {
  lead: 'Coordenação',
  worker: 'poteto-agent',
  comments: 'comment-sicko',
  judge: 'Verificação',
  a: 'Painel A',
  b: 'Painel B',
}
// Robot positions belong to roles. Each role launches a fresh Orca session.
export const stations = ['lead', 'worker', 'comments', 'judge', 'a', 'b']
export function providersByRole([lead, worker = lead, reviewer = lead]) {
  return { lead, worker, comments: reviewer, judge: reviewer, a: lead, b: worker }
}
export const routes = {
  'bug-fix': [
    'Correção',
    'Reproduza o erro e isole a causa antes de editar. Repita a reprodução original após a correção.',
    'diagnosing-bugs why tdd principle-fix-root-causes',
  ],
  feature: [
    'Funcionalidade',
    'Trace o subsistema, defina a forma dos dados e um critério observável. Verifique o comportamento na superfície real.',
    'architect tdd principle-model-the-domain',
  ],
  refactoring: [
    'Refatoração',
    'Fixe o contrato atual com um teste de caracterização. Compare o comportamento real antes e depois.',
    'architect principle-subtract-before-you-add',
  ],
  'perf-issue': [
    'Desempenho',
    'Meça a linha de base e repita a medição no mesmo ambiente. Registre amostra, unidade, variação e regressões.',
    'benchmark-checklist principle-explain-the-number',
  ],
  hillclimb: [
    'Otimização iterativa',
    'Defina a meta e teste uma hipótese por vez. Compare com o melhor resultado medido.',
    'benchmark-checklist',
  ],
  investigation: [
    'Investigação',
    'Responda à pergunta com referências de arquivo, símbolo ou execução. Separe fatos de hipóteses.',
    'how why research',
  ],
  'trace-forensics': [
    'Análise de perfil',
    'Localize a captura indicada e identifique o caminho quente com amostras e intervalos.',
    'benchmark-checklist',
  ],
  'runtime-forensics': [
    'Diagnóstico em execução',
    'Reproduza o sintoma e identifique o evento causal com uma medição em execução.',
    'diagnosing-bugs',
  ],
  prototype: [
    'Protótipo',
    'Compare hipóteses com uma experiência pequena e descartável, separada do código de produção.',
    'architect',
  ],
  'visual-parity': [
    'Paridade visual',
    'Compare capturas reais nas mesmas dimensões, estados e entradas antes e depois.',
    'principle-experience-first',
  ],
  'authoring-a-skill': [
    'Autoria de skill',
    'Identifique os gatilhos, escreva instruções verificáveis e teste um caso positivo e outro negativo.',
    'writing-for-agents',
  ],
  eval: [
    'Avaliação',
    'Defina casos e critérios antes de comparar resultados sem identificar autores.',
    'benchmark-checklist',
  ],
  babysit: [
    'Acompanhar PR',
    'Inspecione CI, conflitos e revisões na revisão atual. Informe impedimentos e não publique.',
    'show-me-your-work',
  ],
  shipping: [
    'Preparar entrega',
    'Confira a revisão exata, verificações e dependências. Apresente a ordem segura sem executar a publicação.',
    'blast-radius',
  ],
  'autonomous-run': [
    'Execução autônoma',
    'Delimite unidades verificáveis e evidências por marco. Não inicie execuções externas ou agendamentos.',
    'show-me-your-work',
  ],
  'autopilot-full': [
    'Autopilot completo',
    'Mapeie entregas independentes e respectivas verificações. Deixe publicação e merge para o operador.',
    'show-me-your-work',
  ],
  'autopilot-stack': [
    'Pilha de entregas',
    'Organize as dependências entre mudanças, valide cada unidade e apresente a pilha local.',
    'principle-sequence-verifiable-units',
  ],
  'session-pickup': [
    'Retomar sessão',
    'Recupere o estado indicado no projeto, confira o diff e identifique o próximo passo seguro.',
    'recall',
  ],
  'pause-safely': [
    'Pausa segura',
    'Relate estado, mudanças, processos ativos, evidências e forma de retomada. Não mate processos.',
    'show-me-your-work',
  ],
  'multi-phase-plan': [
    'Plano por etapas',
    'Quebre a entrega em marcos com critérios de saída, dependências e limites de escrita.',
    'figure-it-out',
  ],
  'worktree-cleanup': [
    'Inspecionar worktrees',
    'Classifique candidatas e comprove o estado de branches, dados e alterações locais. Não exclua nada.',
    'blast-radius',
  ],
  'opening-a-pr': [
    'Preparar PR',
    'Redija título e descrição com escopo, trade-offs, riscos e evidências. Não abra o PR.',
    'technical-writing',
  ],
}
const matchers = [
  ['pause-safely', /paus(e|ar)|pause safely/],
  ['session-pickup', /retom|continue de onde|resume session/],
  ['autopilot-stack', /autopilot.stack/],
  ['autopilot-full', /autopilot/],
  ['worktree-cleanup', /limp.*worktree|prune worktree/],
  ['opening-a-pr', /(abr|crie|open|prepar).*\b(pr|pull request)\b/],
  ['babysit', /babysit|acompanhe.*\bpr\b/],
  ['shipping', /\b(shipping|merge|deploy|publicar|publique|lancar)\b/],
  ['multi-phase-plan', /plano.*(fase|etapa)|multi.phase/],
  ['authoring-a-skill', /(cri|escrev|edit|alter|write).*\bskill\b/],
  ['trace-forensics', /cpuprofile|spindump|heap snapshot|trace de /],
  ['runtime-forensics', /vazamento de memoria|memory leak|cpu.*idle/],
  ['hillclimb', /hillclimb|otimiz.*ate atingir/],
  ['visual-parity', /paridade visual|pixel.perfect|visual parity/],
  ['eval', /\beval\b|avali.*(prompt|skill)/],
  ['prototype', /prototip|prototype/],
  [
    'investigation',
    /^(como |por que |what |how |why |explique|investigue|analise|revise)|sem (editar|alterar)|somente leitura/,
  ],
  ['perf-issue', /lentidao|\blent[oa]\b|performance|desempenho|latencia|otimiz/],
  ['bug-fix', /\bbug\b|erro\b|falha|quebr|corrij|corrig|defeito|\bfix\b|regressao|crash/],
  ['refactoring', /refator|refactor|reorganiz|reestrutur/],
  ['autonomous-run', /autonom|overnight/],
  [
    'feature',
    /implement|adicion|crie|criar|constru|desenvolv|\b(add|create|build|feature)\b|inclua|altere|atualize/,
  ],
]
const writers = [
  'bug-fix',
  'feature',
  'refactoring',
  'perf-issue',
  'hillclimb',
  'prototype',
  'visual-parity',
  'authoring-a-skill',
  'autopilot-stack',
  'autonomous-run',
]
const base = {
  architect: 'feature',
  tdd: 'feature',
  'diagnosing-bugs': 'bug-fix',
  'writing-for-agents': 'authoring-a-skill',
  'benchmark-checklist': 'perf-issue',
  'make-bot-ui': 'feature',
  'show-me-your-work': 'multi-phase-plan',
  deslop: 'refactoring',
  'no-comments': 'refactoring',
}
const panelNames = ['arena', 'swarm', 'interrogate']
export function route(input, edit = false) {
  const text = input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const tokens = [...text.matchAll(/(?:^|\s)[/$](?:pstack:)?([\w-]+)/g)].map((m) => m[1])
  const named = tokens.filter((t) => Object.hasOwn(skills, t))
  const body = text.replace(/(?:^|\s)[/$](?:pstack:)?[\w-]+/g, ' ').trim()
  const primary = named.find((t) => t !== 'poteto-mode')
  const panel =
    named.find((t) => panelNames.includes(t)) ||
    (/(revisao adversarial|adversarial review)/.test(text) ? 'interrogate' : null)
  const explicit = tokens.find((t) => books.includes(t))
  const inferred = matchers.find(([, pattern]) => pattern.test(body))?.[0]
  const book =
    explicit ||
    base[primary] ||
    (primary && !panel ? 'investigation' : inferred) ||
    (panel ? 'investigation' : 'multi-phase-plan')
  const [title, goal, extra] = routes[book]
  const readOnly =
    /^(como |por que |what |how |why |explique|investigue|analise|revise|review |explain )/.test(
      body,
    ) ||
    /(somente leitura|sem (editar|modificar|alterar)|read.only|nao (edite|altere|modifique)|do not (edit|change))/.test(
      text,
    )
  const code =
    writers.includes(book) &&
    !panel &&
    !readOnly &&
    !['architect', 'diagnosing-bugs', 'benchmark-checklist', 'no-comments'].includes(primary)
  const write = !!edit && code
  const plan = []
  const add = (role, title, brief, refs = '', writes = false, parallel = false) =>
    plan.push({ role, title, brief, skills: refs.split(' ').filter(Boolean), writes, parallel })
  if (panel) {
    const briefs = {
      arena: [
        'Proponha uma solução independente verificável para o pedido.',
        'Proponha uma solução independente verificável para o pedido.',
        'Compare candidatas pela mesma rubrica, escolha a base e integre os pontos fortes em uma proposta verificada.',
      ],
      swarm: [
        'Mapeie comportamento e casos de uso.',
        'Confira contratos de dados, dependências e regressões.',
        'Agregue evidências por área e declare lacunas e conflitos.',
      ],
      interrogate: [
        'Tente refutar a mudança com um caso de fronteira executável.',
        'Busque um contraexemplo no fluxo real e tente reproduzi-lo.',
        'Retenha somente achados demonstrados por execução, cite a prova e descarte alegações sem suporte.',
      ],
    }[panel]
    add(
      'lead',
      'Delimitar o painel',
      'Fixe objetivo, escopo e critérios comuns de sucesso. Separe a rubrica do briefing dos candidatos.',
      panel,
    )
    add('a', 'Parecer A', briefs[0], panel, false, true)
    add('b', 'Parecer B', briefs[1], panel, false, true)
    add('judge', 'Confrontar evidências', briefs[2], panel + ' unslop')
  } else if (primary === 'no-comments') {
    add(
      'comments',
      'Inspecionar comentários',
      'Revise o diff delimitado. Relate exceções e símbolos, sem remover nada.',
      'no-comments',
    )
    add(
      'lead',
      'Julgar os achados',
      'Cheque cada achado no código e informe as recomendações aceitas.',
      'unslop',
    )
  } else {
    add(
      'lead',
      'Definir escopo e critério',
      goal + ' Delegue uma entrega concreta com critério de aceite.',
      extra,
    )
    add(
      'worker',
      write ? 'Implementar a mudança' : code ? 'Preparar proposta' : 'Executar análise',
      write
        ? 'Implemente a menor mudança no escopo delegado. Execute as verificações cabíveis e registre o diff.'
        : code
          ? 'Proponha a mudança e verifique o estado atual. Deixe explícito que não implementou.'
          : 'Execute a análise delegada e comprove as conclusões no projeto.',
      extra + (write ? ' deslop' : ' '),
      write,
    )
    if (write)
      add(
        'comments',
        'Revisar comentários',
        'Inspecione os comentários e supressões no diff. Só relate achados comprovados e símbolos exatos.',
        'no-comments',
      )
    add(
      'judge',
      'Verificar e concluir',
      goal +
        ' Verifique de forma independente os resultados no artefato certo. Só aprove com evidência. Se era proposta, avalie a proposta e declare que não houve implementação.',
      'principle-prove-it-works unslop',
    )
  }
  return {
    book,
    title,
    panel,
    goal:
      {
        arena: 'Compare duas propostas independentes segundo uma rubrica comum.',
        swarm: 'Divida a análise entre duas áreas e confronte as evidências.',
        interrogate: 'Procure contraexemplos em paralelo e retenha apenas falhas demonstradas.',
      }[panel] || goal,
    write,
    named: [
      ...new Set([
        'poteto-mode',
        ...named,
        ...(!inferred && !primary && !explicit ? ['figure-it-out'] : []),
      ]),
    ],
    plan,
  }
}
