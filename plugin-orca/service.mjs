import { nativeTeam, nativeRound } from './native.mjs'
import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync, accessSync, constants } from 'node:fs'
import { basename, delimiter, isAbsolute, join } from 'node:path'
import { startServer } from './runtime/server.mjs'
import { configureHooks } from './runtime/hooks.mjs'

const root = new URL('../', import.meta.url)
const panel = new URL('panel.html', import.meta.url)
const origin = (port) => 'http://127.0.0.1:' + port

// Only reuse a live instance that proves it owns this folder's session.
// No token, prompt or task data is sent to a process that happens to own port 3000.
async function existing() {
  try {
    const { port, secret } = JSON.parse(readFileSync(new URL('.factory-session', root), 'utf8'))
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[0-9a-f]{64}$/.test(secret))
      return
    const nonce = randomBytes(24).toString('hex')
    const r = await fetch(origin(port) + '/api/identity', {
      headers: { 'x-factory-challenge': nonce },
      redirect: 'error',
      signal: AbortSignal.timeout(650),
    })
    if (
      r.ok &&
      (await r.text()) ===
        createHmac('sha256', secret)
          .update('factory:' + nonce)
          .digest('hex')
    )
      return { port }
  } catch {}
}
export function service(orca) {
  const native = nativeTeam(orca)
  native.run = (job, ops) => nativeRound(native, job, ops)

  let instance,
    pending,
    stopped = false
  function report(text, tone, tooltip) {
    Promise.resolve(
      orca.host.call('statusBar.update', { id: 'server', text, tone, tooltip }),
    ).catch(() => {})
  }
  async function connect() {
    if (stopped || instance?.close) return
    const running = await existing()
    if (stopped) return
    const next = running || (await startServer({ root, panel, native }))
    if (stopped) return next.close?.()
    if (instance?.port !== next.port || !!instance.close !== !!next.close) {
      report(
        'AI Factory · ' + next.port,
        'success',
        (next.close ? 'Servidor iniciado pelo Orca em ' : 'Servidor existente em ') +
          origin(next.port),
      )
    }
    instance = next
  }
  function ensure() {
    if (!pending)
      pending = connect()
        .catch((error) => {
          instance = undefined
          orca.log?.(
            'Início do servidor local falhou (' +
              (error.code || 'erro') +
              '). Confira a permissão de escrita na pasta do projeto.',
          )
          report(
            'AI Factory · offline',
            'warning',
            'Confira se a pasta do projeto permite gravação. Nova tentativa automática.',
          )
        })
        .finally(() => {
          pending = undefined
        })
    return pending
  }
  const ready = native
    .init()
    .catch(() => orca.log?.('Não foi possível carregar a equipe do Orca.'))
    .then(ensure)
  // Also take over if an independently launched instance shuts down later.
  const timer = setInterval(() => {
    if (!instance?.close) void ensure()
    else void native.checkChats()
  }, 5000)
  timer.unref?.()
  return {
    ready,
    native,
    get base() {
      return instance && origin(instance.port)
    },
    get info() {
      return { port: instance?.port ?? null, managed: !!instance?.close }
    },
    async close() {
      stopped = true
      native.close()
      clearInterval(timer)
      await pending
      await instance?.close?.()
      instance = undefined
    },
  }
}

// The Orca worker may itself be running under Electron. Hooks must use Node.
function findNode() {
  const win = process.platform === 'win32'
  const exe = win ? 'node.exe' : 'node'
  if (basename(process.execPath).toLowerCase() === exe && !process.versions.electron)
    return process.execPath
  const dirs = [
    ...(process.env.PATH || '').split(delimiter),
    ...(win
      ? [join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs')]
      : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']),
  ]
  for (const dir of dirs) {
    if (!isAbsolute(dir)) continue
    try {
      const path = join(dir, exe)
      accessSync(path, constants.X_OK)
      return path
    } catch {}
  }
}
export function changeHooks({ action } = {}) {
  if (!['install', 'remove'].includes(action)) throw Error('Ação inválida')
  const install = action === 'install'
  const node = install ? findNode() : process.execPath
  if (!node)
    return {
      ok: false,
      text: 'Instale o Node.js 22.12 ou mais recente, reabra o Orca e tente novamente.',
    }
  const completed = []
  const failures = []
  for (const [id, name] of Object.entries({
    codex: 'Codex',
    claude: 'Claude Code',
    cursor: 'Cursor',
  })) {
    try {
      configureHooks(install, [id], node)
      completed.push(name)
    } catch (error) {
      const reason = ['EACCES', 'EPERM', 'EROFS'].includes(error.code)
        ? 'Sem permissão de escrita em ' + error.path
        : error.message
      failures.push(name + ' — ' + reason)
    }
  }
  const lines = []
  if (completed.length) {
    lines.push(
      (install ? 'Hooks configurados em ' : 'Hooks removidos de ') + completed.join(', ') + '.',
    )
    lines.push(install ? 'Reabra os aplicativos e aprove os hooks.' : 'Reabra os aplicativos.')
    if (install && completed.includes('Codex')) lines.push('No Codex CLI, revise /hooks.')
  }
  return {
    ok: !failures.length,
    text: [...lines, ...failures].join('\n'),
    success: lines.join('\n'),
    failures,
  }
}
