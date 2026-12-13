import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { route, routes } from './plugin-orca/flow.mjs'
import { skills, books } from './plugin-orca/catalog.mjs'
import { runHarness, verdict, snapshot } from './plugin-orca/harness.mjs'

test('Pacote original completo e íntegro', () => {
  const root = new URL('./plugin-orca/pstack/', import.meta.url)
  const files = JSON.parse(readFileSync(new URL('sources.json', root))).files
  assert.equal(Object.keys(skills).length, 66)
  assert.equal(books.length, 22)
  assert.equal(Object.keys(skills).filter((n) => n.startsWith('principle-')).length, 24)
  for (const [path, expected] of Object.entries(files)) {
    const bytes = readFileSync(new URL(path, root))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, path)
  }
  for (const id of Object.keys(skills)) {
    assert.ok(files['skills/' + id + '/SKILL.md'])
    assert.ok(route('/pstack:' + id + ' tarefa').named.includes(id))
  }
  for (const name of books) {
    assert.ok(routes[name])
    const flow = route('/' + name + ' tarefa')
    assert.equal(flow.book, name)
    for (const step of flow.plan) for (const id of step.skills) assert.ok(skills[id], id)
  }
})
test('Roteamento por intenção, controles de escrita e bloqueio sem evidência', () => {
  assert.equal(route('Refatore o checkout').book, 'refactoring')
  assert.equal(route('Como funciona o login?', true).write, false)
  assert.equal(route('Crie a tela sem alterar arquivos', true).write, false)
  assert.equal(route('/architect Estruture os dados', true).write, false)
  assert.equal(route('Corrija o erro de cobrança', true).write, true)
  assert.equal(route('Corrija o erro de cobrança', false).write, false)
  assert.throws(() => verdict('OK | Parece certo | N/A'))
  assert.throws(() => verdict('funcionou'))
})
function fake(prompt, replies = [], third = true) {
  const tasks = [],
    calls = [],
    messages = []
  let current = 0,
    peak = 0
  const job = {
    prompt,
    origin: 2,
    controller: new AbortController(),
    resolve(s) {
      this.answer = s
    },
  }
  const team = { path: '/project', edit: true }
  const members = ['claude', 'codex', 'grok']
    .slice(0, third ? 3 : 2)
    .map((name, slot) => ({ slot, name }))
  const ops = {
    ticket(a, title) {
      const t = { title, name: a.name }
      tasks.push(t)
      return t
    },
    set(t, status) {
      t.status = status
    },
    notify() {},
    say(from, to, text) {
      messages.push({ from, to, text })
    },
  }
  const api = {
    async ask(team, who, brief) {
      const i = calls.length
      calls.push({ who: who.name, brief })
      current++
      peak = Math.max(peak, current)
      await sleep(4)
      current--
      return replies[i] || 'OK | Entrega ' + i + ' | teste unitário ' + i + ' passou'
    },
  }
  return {
    calls,
    messages,
    job,
    tasks,
    peak: () => peak,
    run: (snap = async () => null) => runHarness(api, job, ops, team, members, snap),
  }
}
test('Arena, interrogate e swarm enviam duas análises independentes antes do julgamento', async () => {
  for (const id of ['arena', 'interrogate', 'swarm']) {
    const f = fake('/' + id + ' avalie o login')
    await f.run()
    assert.equal(f.peak(), 2)
    assert.equal(f.calls.length, 4)
    assert.equal(f.calls[3].who, 'grok')
    assert.match(f.calls[3].brief, /Entrega 1/)
    assert.match(f.calls[3].brief, /Entrega 2/)
    assert.doesNotMatch(f.calls[2].brief, /Entrega 1/)
    assert.ok(f.tasks.every((t) => !t.write))
  }
})
test('Correção única e nova verificação quando o juiz fornece uma falha', async () => {
  const f = fake('Implemente a tela de login', [
    ,
    ,
    ,
    'FALHA | Formulário vazio | teste de login falhou',
  ])
  await f.run()
  assert.equal(f.calls.length, 7)
  assert.equal(f.tasks[3].status, 'error')
  assert.match(f.calls[4].brief, /Formulário vazio/)
  assert.match(f.calls[5].brief, /comment-sicko/)
  assert.equal(f.tasks.filter((t) => t.write).length, 2)
  assert.match(f.job.answer, /Entrega 6/)
})
test('Leitura com diff alterado interrompe e rejeita resultado', async () => {
  const f = fake('Como funciona o login?')
  let n = 0
  await assert.rejects(
    f.run(async () => String(++n)),
    /estado do Git/,
  )
  assert.equal(f.calls.length, 1)
  assert.equal(f.tasks[0].audit, 'Git alterado')
  assert.equal(f.job.answer, undefined)
})
test('Não prossegue após bloqueio nem entra em loop ao reprovar duas vezes', async () => {
  const f = fake('Corrija o erro', ['BLOQUEADO | Sem acesso | pasta não disponível'])
  await assert.rejects(f.run(), /Sem acesso/)
  assert.equal(f.calls.length, 1)
  const fail = 'FALHA | Regressão | teste de login falhou'
  const g = fake('Corrija o erro', [, , , fail, , , fail])
  await assert.rejects(g.run(), /reprovada/)
  assert.equal(g.calls.length, 7)
  assert.equal(g.job.answer, undefined)
})

test('Uma aprovação não oculta uma falha anterior da auditoria', async () => {
  const fail = 'FALHA | Comentário divergente | exemplo.ts linha 3'
  const f = fake('Implemente a tela de login', [, , fail, , , fail])
  await assert.rejects(f.run(), /reprovada/)
  assert.equal(f.calls.length, 7)
  assert.match(f.calls[3].brief, /Auditoria FALHA/)
  assert.match(f.calls[4].brief, /Comentário divergente/)
  assert.equal(f.job.answer, undefined)
})
test('Estado real do Git detecta alteração sem reverter arquivos', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'office-check-'))
  try {
    const git = (...args) => execFileSync('git', args, { cwd, stdio: 'ignore' })
    try {
      git('init')
    } catch {
      return t.skip('Git indisponível')
    }
    const file = join(cwd, 'a.txt')
    writeFileSync(file, 'a')
    git('add', 'a.txt')
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.org',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      'commit',
      '-m',
      'test',
    )
    const clean = await snapshot(cwd)
    assert.ok(clean)
    assert.equal(await snapshot(cwd), clean)
    writeFileSync(file, 'b')
    const dirty = await snapshot(cwd)
    assert.ok(dirty)
    assert.notEqual(dirty, clean)
    writeFileSync(file, 'c')
    assert.notEqual(await snapshot(cwd), dirty)
    assert.equal(readFileSync(file, 'utf8'), 'c')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
