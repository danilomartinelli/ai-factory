import test from 'node:test'
import assert from 'node:assert/strict'
import { edit } from './hooks.mjs'
import { monitor } from './server.mjs'
import { createServer } from 'node:http'
import {
  mkdirSync,
  symlinkSync,
  readlinkSync,
  readdirSync,
  unlinkSync,
  mkdtempSync,
  rmSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { execFile, execFileSync } from 'node:child_process'

test('Instalar duas vezes e remover preserva os hooks de terceiros', () => {
  for (const provider of ['codex', 'claude', 'cursor']) {
    const config =
      provider === 'cursor'
        ? { version: 1, hooks: { stop: [{ command: 'existing' }] } }
        : {
            custom: 'test',
            hooks: { Stop: [{ hooks: [{ type: 'command', command: 'existing' }] }] },
          }
    const original = structuredClone(config)
    edit(config, provider, true)
    const installed = structuredClone(config)
    edit(config, provider, true)
    assert.deepEqual(config, installed)
    edit(config, provider, false)
    assert.deepEqual(config, original)
  }
  assert.throws(() => edit({ hooks: { Stop: 'oops' } }, 'claude', true))
})

test('Instalador, sessões paralelas, privacidade, encerramento e painel offline', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ai factory-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const relay = join(root, 'factory-event.mjs')
  copyFileSync(new URL('./factory-event.mjs', import.meta.url), relay)
  const env = {
    ...process.env,
    HOME: root,
    USERPROFILE: root,
    CODEX_HOME: join(root, '.codex'),
    CLAUDE_CONFIG_DIR: join(root, '.claude'),
    AI_FACTORY_MANUAL: '',
  }
  const install = (action) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./hooks.mjs', import.meta.url)), action],
      {
        env,
      },
    )
  install('install')
  const cursor = join(root, '.cursor', 'hooks.json')
  const readCursor = () => JSON.parse(readFileSync(cursor, 'utf8'))
  assert.match(readCursor().hooks.stop[0].command, /factory-event.mjs/)
  install('remove')
  assert.deepEqual(readCursor().hooks, {})
  const server = createServer(monitor('test-secret'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const port = server.address().port
  const base = 'http://127.0.0.1:' + port
  writeFileSync(join(root, '.factory-session'), JSON.stringify({ port, secret: 'test-secret' }))
  async function state() {
    const data = await fetch(base + '/api/state').then((r) => r.json())
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE|test-secret/)
    return data
  }
  function emit(provider, event, session = '1', extra = {}) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [relay, '--ai-factory-v1', provider, event],
        { env, timeout: 3000 },
        (err, out) => {
          if (err) return reject(err)
          resolve(JSON.parse(out))
        },
      )
      child.stdin.end(
        JSON.stringify({
          session_id: 'PRIVATE' + session,
          conversation_id: 'PRIVATE' + session,
          prompt: 'PRIVATE',
          tool_input: { command: 'PRIVATE' },
          cwd: 'PRIVATE',
          ...extra,
        }),
      )
    })
  }
  assert.equal((await fetch(base + '/api/hooks', { method: 'POST' })).status, 403)
  await emit('codex', 'UserPromptSubmit', '1', { turn_id: 'turn1' })
  await emit('codex', 'UserPromptSubmit', '2')
  await emit('codex', 'PreToolUse', '1', { turn_id: 'turn1', tool_name: 'apply_patch' })
  await emit('claude', 'UserPromptSubmit')
  assert.deepEqual(await emit('cursor', 'beforeSubmitPrompt'), { continue: true })
  assert.equal((await state()).tasks.filter((t) => t.status === 'running').length, 4)
  assert.equal((await state()).tasks.at(-1).phase, 'edit')
  await emit('codex', 'Interrupt', '2')
  await emit('codex', 'Stop', '1', { turn_id: 'earlier' })
  assert.equal((await state()).tasks.filter((t) => t.status === 'running').length, 3)
  await emit('codex', 'Stop', '1', { turn_id: 'turn1' })
  await emit('claude', 'StopFailure')
  await emit('cursor', 'stop', '1', { status: 'aborted' })
  assert.deepEqual(
    (await state()).tasks.map((t) => t.status),
    ['cancel', 'error', 'cancel', 'done'],
  )
  await emit('claude', 'UserPromptSubmit')
  await emit('claude', 'Stop')
  assert.equal((await state()).tasks[0].status, 'done')
  await new Promise((resolve) => server.close(resolve))
  assert.deepEqual(await emit('cursor', 'beforeSubmitPrompt'), { continue: true })
})

test(
  'Links de Codex e Claude continuam no lugar ao instalar, repetir e remover',
  { skip: process.platform === 'win32' },
  (t) => {
    const home = mkdtempSync(join(tmpdir(), 'perfil com links-'))
    t.after(() => rmSync(home, { recursive: true, force: true }))
    const codex = join(home, '.codex')
    const claude = join(home, '.claude')
    const dotfiles = join(home, 'dotfiles')
    for (const dir of [codex, claude, dotfiles]) mkdirSync(dir)
    const env = { ...process.env, HOME: home, CODEX_HOME: codex, CLAUDE_CONFIG_DIR: claude }
    const run = (action) =>
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL('./hooks.mjs', import.meta.url)), action, 'codex', 'claude'],
        { env, stdio: 'pipe' },
      )
    const previous = { extra: true, hooks: { Stop: [{ hooks: [{ command: 'original' }] }] } }
    const files = [
      [join(codex, 'hooks.json'), '../dotfiles/codex.json'],
      [join(claude, 'settings.json'), join(dotfiles, 'claude.json')],
    ]
    for (const [entry, target] of files) {
      symlinkSync(target, entry)
      writeFileSync(entry, JSON.stringify(previous))
    }
    run('install')
    assert.equal(run('install').toString().includes('já atualizada'), true)
    for (const [entry, target] of files) {
      assert.equal(readlinkSync(entry), target)
      assert.equal(JSON.parse(readFileSync(entry)).hooks.Stop.length, 2)
    }
    const backups = readdirSync(dotfiles).filter((x) => x.endsWith('.bak'))
    assert.equal(backups.length, 2)
    for (const backup of backups)
      assert.deepEqual(JSON.parse(readFileSync(join(dotfiles, backup))), previous)
    run('remove')
    for (const [entry, target] of files) {
      assert.equal(readlinkSync(entry), target)
      assert.deepEqual(JSON.parse(readFileSync(entry)), previous)
    }
    unlinkSync(files[0][0])
    symlinkSync('ausente', files[0][0])
    assert.throws(() => run('install'), /link está quebrado/)
    assert.equal(readlinkSync(files[0][0]), 'ausente')
    unlinkSync(files[0][0])
    symlinkSync(dotfiles, files[0][0])
    assert.throws(() => run('install'), /arquivo comum/)
  },
)
