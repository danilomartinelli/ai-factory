import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const asset = (path) => readFileSync('dist' + path)
const inline = (path, mime) => 'data:' + mime + ';base64,' + asset(path).toString('base64')
// A single-file panel also works with the opaque origin of older desktop versions.
const html = asset('/index.html')
  .toString()
  .replace(
    /<script type="module"[^>]*src="([^"]+)"><\/script>/,
    (_, path) =>
      '<script type="module">' +
      asset(path)
        .toString()
        .replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)">/,
    (_, path) =>
      '<style>' +
      asset(path)
        .toString()
        .replace(
          /url\((\/assets\/[^)]+)\)/g,
          (_, font) => 'url(' + inline(font, 'font/woff2') + ')',
        ) +
      '</style>',
  )
  .replaceAll('/mark.svg', inline('/mark.svg', 'image/svg+xml'))
if (html.includes('href="/assets/') || html.includes('src="/assets/') || html.length < 100000)
  throw Error('Painel incompleto')
writeFileSync('plugin-orca/panel.html', html)

// Bundle the server inside the folder Orca reviews. Only data files live outside
// this directory, so updates to the session never trigger a development reload.
const runtime = 'plugin-orca/runtime/'
mkdirSync(runtime + 'src', { recursive: true })
for (const path of [
  'team.mjs',
  'server.mjs',
  'dispatch.mjs',
  'src/sim.js',
  'factory-event.mjs',
  'relay-codec.mjs',
  'hooks.mjs',
]) {
  let source = readFileSync(path, 'utf8').replaceAll("'./src/sim.js'", "'./src/sim.mjs'")
  if (path === 'factory-event.mjs')
    source = source.replace("new URL('.factory-session',", "new URL('../../.factory-session',")
  writeFileSync(runtime + path.replace('sim.js', 'sim.mjs'), source)
}
