// One-time, per-user setup. Only change the hooks owned by this app.
import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  readFileSync,
  writeFileSync,
  lstatSync,
  realpathSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'

const relay = fileURLToPath(new URL('factory-event.mjs', import.meta.url))
const events = {
  codex: ['UserPromptSubmit', 'PreToolUse', 'Stop', 'Interrupt', 'SessionEnd'],
  claude: ['UserPromptSubmit', 'PreToolUse', 'Stop', 'StopFailure', 'Interrupt', 'SessionEnd'],
  cursor: ['beforeSubmitPrompt', 'postToolUse', 'stop', 'sessionEnd'],
}
const marker = '--ai-factory-v1'
function command(provider, event, nodePath) {
  const quote = (x) => "'" + x.replaceAll("'", "'\\''") + "'"
  const powershell = (x) => "'" + x.replaceAll("'", "''") + "'"
  let cmd = quote(nodePath) + ' ' + quote(relay)
  if (process.platform === 'win32') {
    cmd =
      provider === 'claude'
        ? [nodePath, relay].map((s) => quote(s.replaceAll('\\', '/'))).join(' ')
        : '& ' + powershell(nodePath) + ' ' + powershell(relay)
  }
  return [cmd, marker, provider, event].join(' ')
}
function owned(handler, provider, event) {
  return (
    typeof handler?.command === 'string' &&
    handler.command.includes('factory-event.mjs') &&
    handler.command.endsWith(' ' + [marker, provider, event].join(' '))
  )
}
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
export function edit(config, provider, install, nodePath = process.execPath) {
  if (!object(config) || ('hooks' in config && !object(config.hooks)))
    throw Error('formato de configuração inválido')
  if (provider === 'cursor' && 'version' in config && config.version !== 1)
    throw Error('formato do Cursor não suportado')
  if (!config.hooks && !install) return config
  if (provider === 'cursor' && install) config.version ??= 1
  const hooks = (config.hooks ??= {})
  for (const event of events[provider]) {
    const list = hooks[event] ?? []
    if (!Array.isArray(list)) throw Error('lista inválida em ' + event)
    const entries = []
    for (const group of list) {
      if (provider === 'cursor') {
        if (!owned(group, provider, event)) entries.push(group)
      } else if (Array.isArray(group?.hooks)) {
        const rest = group.hooks.filter((h) => !owned(h, provider, event))
        if (rest.length === group.hooks.length) entries.push(group)
        else if (rest.length) entries.push({ ...group, hooks: rest })
      } else entries.push(group)
    }
    if (install) {
      const handler = {
        type: 'command',
        command: command(provider, event, nodePath),
        timeout: event === 'UserPromptSubmit' ? 24 : 3,
      }
      entries.push(provider === 'cursor' ? handler : { hooks: [handler] })
    }
    if (entries.length) hooks[event] = entries
    else if (list.length) delete hooks[event]
  }
  return config
}
function plan(provider, install, nodePath) {
  const home = homedir()
  const entry = resolve(
    {
      codex: join(process.env.CODEX_HOME || join(home, '.codex'), 'hooks.json'),
      claude: join(process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'settings.json'),
      cursor: join(home, '.cursor', 'hooks.json'),
    }[provider],
  )
  // Resolve the complete chain so the atomic rename replaces only the target.
  const linked = lstatSync(entry, { throwIfNoEntry: false })?.isSymbolicLink()
  let path = entry
  if (linked) {
    try {
      path = realpathSync(entry)
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ELOOP')
        throw Error('O link está quebrado ou em ciclo. Verifique ' + entry)
      throw error
    }
  }
  const stat = lstatSync(path, { throwIfNoEntry: !!linked })
  if (stat && !stat.isFile())
    throw Error('A configuração não é um arquivo comum. Verifique ' + entry)
  if (linked && process.getuid && stat.uid !== process.getuid())
    throw Error('O destino do link pertence a outro usuário. Verifique ' + entry)
  const raw = stat ? readFileSync(path, 'utf8') : undefined
  let config
  try {
    config = raw?.trim() ? JSON.parse(raw.replace(/^\uFEFF/, '')) : {}
  } catch {
    throw Error('JSON inválido ou com comentários. Revise ' + path + ' antes de continuar.')
  }
  const old = JSON.stringify(config)
  try {
    edit(config, provider, install, nodePath)
  } catch (error) {
    throw Error(error.message + ' em ' + path)
  }
  if (old === JSON.stringify(config)) return null
  return { path, entry, linked, stat, raw, data: JSON.stringify(config, null, 2) + '\n' }
}
function save({ path, entry, linked, stat, raw, data }) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID() + '.tmp'
  const opts = { mode: 0o600, flag: 'wx' }
  if (raw !== undefined) writeFileSync(path + '.ai-factory-' + randomUUID() + '.bak', raw, opts)
  writeFileSync(tmp, data, opts)
  try {
    const current = lstatSync(path, { throwIfNoEntry: false })
    if (
      (linked && realpathSync(entry) !== path) ||
      current?.dev !== stat?.dev ||
      current?.ino !== stat?.ino ||
      (current && (!current.isFile() || readFileSync(path, 'utf8') !== raw))
    )
      throw Error('Arquivo alterado durante a configuração: ' + entry)
    renameSync(tmp, path)
  } catch (error) {
    unlinkSync(tmp)
    throw error
  }
  console.log('Atualizado:', path)
}
export function configureHooks(
  install,
  targets = Object.keys(events),
  nodePath = process.execPath,
) {
  const changes = targets.map((p) => plan(p, install, nodePath)).filter(Boolean)
  changes.forEach(save)
  return changes.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [action, ...providers] = process.argv.slice(2)
    if (!['install', 'remove'].includes(action) || providers.some((k) => !Object.hasOwn(events, k)))
      throw Error('Use node hooks.mjs install|remove [codex claude cursor]')
    const install = action === 'install'
    const targets = providers.length ? [...new Set(providers)] : Object.keys(events)
    if (!configureHooks(install, targets)) console.log('Configuração já atualizada.')
    if (install) {
      console.log('Reabra os aplicativos. Aprove os hooks solicitados pelo provedor.')
      if (targets.includes('codex'))
        console.log('No Codex CLI, revise os comandos factory-event.mjs em /hooks.')
    } else console.log('Hooks do AI Factory removidos. Reabra os aplicativos.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
