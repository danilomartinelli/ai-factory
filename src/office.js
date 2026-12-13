import * as T from 'three'

const PI = Math.PI,
  V = T.Vector3
const palettes = [
  ['#51bdff', '#216ad5', '#77faff'],
  ['#ff914d', '#c64b2b', '#ffbe63'],
  ['#be91ff', '#804ad6', '#e6acff'],
  ['#5eeabe', '#189d8a', '#55ffde'],
  ['#ffcc51', '#e18829', '#fff696'],
  ['#ff7eba', '#bc3586', '#ffb6dc'],
]

function texture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = T.NearestFilter
  return tex
}

export function office(el, labels, onPick, onZoom) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.shadowMap.type = T.PCFShadowMap
  el.append(renderer.domElement)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 100)
  const hemi = new T.HemisphereLight(0xe3edff, 0xa4a5ff, 1.78)
  const lamp = new T.DirectionalLight(0xfff2e2, 2.06)
  lamp.position.set(5, 12, 7)
  lamp.castShadow = true
  Object.assign(lamp.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.1, far: 38 })
  lamp.shadow.mapSize.setScalar(2048)
  lamp.shadow.normalBias = 0.018
  lamp.shadow.bias = -0.00024
  lamp.shadow.radius = 3
  scene.add(hemi, lamp)
  const rim = new T.DirectionalLight(0x838aff, 1.1)
  rim.position.set(-5, 4, -6)
  scene.add(rim)
  const unit = new T.BoxGeometry(),
    plane = new T.PlaneGeometry()
  const mats = new Map()
  const blocks = []
  const group = (parent, x = 0, y = 0, z = 0, ry = 0) => {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    parent.add(g)
    return g
  }
  function box(p, c, x, y, z, w, h, d, lit = false, ry = 0) {
    const key = c + lit
    if (!mats.has(key))
      mats.set(
        key,
        lit ? new T.MeshBasicMaterial({ color: c }) : new T.MeshLambertMaterial({ color: c }),
      )
    const a = new T.Mesh(unit, mats.get(key))
    a.position.set(x, y, z)
    a.scale.set(w, h, d)
    a.rotation.y = ry
    a.castShadow = !lit
    a.receiveShadow = !lit
    p.add(a)
    blocks.push(a)
    return a
  }
  const led = (...a) => box(...a, true)
  const flat = (p, tex, x, y, z, w, h, ground = false, opt = {}) => {
    const a = new T.Mesh(
      plane,
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, ...opt }),
    )
    a.position.set(x, y, z)
    a.scale.set(w, h, 1)
    if (ground) a.rotation.x = -PI / 2
    p.add(a)
    return a
  }
  const falloff = texture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64)
    ;[1, 0.82, 0.51, 0.24, 0.08, 0].forEach((v, i) =>
      g.addColorStop(i / 5, 'rgba(255,255,255,' + v + ')'),
    )
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
  falloff.magFilter = T.LinearFilter
  const shade = (p, x, y, z, w, d, a = 0.76) =>
    flat(p, falloff, x, y, z, w, d, true, { color: 0x040518, opacity: a })
  const halo = (p, c, x, y, z, w, h, g = false, a = 0.42) =>
    flat(p, falloff, x, y, z, w, h, g, { color: c, blending: T.AdditiveBlending, opacity: a })
  const world = group(scene)
  const dark = '#171b30',
    edge = '#313751',
    steel = '#526080',
    trim = '#8a9abc',
    ink = '#0c1022',
    glow = '#8d9fff',
    mint = '#abff61'
  let seed = 2468
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // Floating platform and tiled floor
  box(world, ink, 0, -0.38, 0, 13.28, 0.54, 10.28)
  box(world, '#343953', 0, -0.21, 0, 13.42, 0.22, 10.42)
  box(world, '#232740', 0, -0.098, 0, 13.22, 0.13, 10.22)
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 10; j++)
      box(
        world,
        ['#515978', '#535c7d', '#555e7e', '#505878'][Math.floor(rand() * 4)],
        i - 6,
        -0.045,
        j - 4.5,
        0.984,
        0.09,
        0.984,
      )
  for (const [x, z, ry, len] of [
    [0, 5.22, 0, 13.4],
    [6.72, 0, PI / 2, 10.4],
  ]) {
    const f = group(world, x, 0, z, ry)
    box(f, dark, 0, -0.26, 0, len, 0.105, 0.03)
    for (const s of [-1, 1]) {
      led(f, glow, s * (len / 2 - 1.06), -0.23, 0.02, 1.46, 0.048, 0.02)
      for (let j = 0; j < 3; j++)
        box(f, steel, s * (len / 2 - 2.1 - j * 0.19), -0.23, 0.02, 0.09, 0.06, 0.02)
    }
  }
  // Walls, skirting, integrated LED lights
  const left = group(world, -6.5, 0, 0, PI / 2),
    rear = group(world, 0, 0, -5)
  for (const [p, l] of [
    [left, 10],
    [rear, 13],
  ]) {
    box(p, edge, 0, 1.87, -0.145, l + 0.38, 3.76, 0.29)
    box(p, '#4a526e', 0, 3.8, -0.14, l + 0.45, 0.16, 0.42)
    box(p, dark, 0, 0.17, 0.01, l, 0.33, 0.14)
    box(p, steel, 0, 0.34, 0.04, l, 0.045, 0.17)
    for (let u = -l / 2; u <= l / 2; u++) {
      box(p, '#292f48', u, 2, 0.005, 0.027, 3.47, 0.01)
      shade(p, u, 0.008, 0.08, 3.6, 1.5, 0.57)
    }
    for (const s of [-1, 1]) {
      box(p, dark, s * (l / 2 - 0.06), 1.9, 0.025, 0.2, 3.76, 0.19)
      led(p, '#9daaff', s * (l / 2 - 0.06), 2, 0.13, 0.055, 3.22, 0.02)
    }
    box(p, dark, 0, 3.63, 0.06, l - 0.15, 0.13, 0.15)
    led(p, '#a6acff', 0, 3.58, 0.145, l - 0.3, 0.055, 0.03)
    halo(p, '#6265ff', 0, 3.59, 0.16, l * 1.45, 1.55, false, 0.38)
  }
  function plant(p, x, y, z, k = 1) {
    const g = group(p, x, y, z)
    g.scale.setScalar(k)
    shade(g, 0, 0.012, 0, 1.56, 1.34)
    box(g, '#979db3', 0, 0.28, 0, 0.56, 0.56, 0.56)
    box(g, '#d1d3e3', 0, 0.54, 0, 0.65, 0.16, 0.65)
    box(g, dark, 0, 0.63, 0, 0.54, 0.04, 0.54)
    for (let i = 0; i < 11; i++) {
      const branch = group(g, 0, 0.6, 0, i * 2.4)
      const h = 0.48 + rand() * 0.51
      const leaf = ['#299477', '#51c579', '#6bd873', '#20ac86', '#90e574'][i % 5]
      box(branch, '#257053', 0, h / 2, 0.12, 0.08, h, 0.085)
      box(branch, leaf, 0, h * 0.68, 0.2, 0.19, h * 0.58, 0.19)
      box(branch, leaf, 0, h * 0.95, 0.29, 0.18, h * 0.4, 0.18)
      if (i % 2) box(branch, leaf, 0, h * 1.18, 0.36, 0.14, 0.2, 0.155)
    }
    box(g, '#52cc85', 0, 1.32, 0, 0.21, 0.76, 0.22)
  }
  // Panoramic pixel skyline
  const skyline = texture(600, 144, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#171e50')
    bg.addColorStop(0.48, '#5845a9')
    bg.addColorStop(0.85, '#da70bb')
    bg.addColorStop(1, '#ff997d')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = rand() > 0.75 ? '#f7daff' : '#8a95ec'
      ctx.fillRect(rand() * w, rand() * 72, 1.5, 1.5)
    }
    const moonX = 403
    ctx.fillStyle = '#fff1ce'
    ctx.beginPath()
    ctx.arc(moonX, 29, 12, 0, 2 * PI)
    ctx.fill()
    for (let layer = 0; layer < 3; layer++) {
      for (let x = -5; x < w;) {
        const width = 12 + Math.floor(rand() * 29),
          y = 38 + Math.floor(rand() * 58) + layer * 19
        ctx.fillStyle = ['#574e9f', '#32397f', '#161f4c'][layer]
        ctx.fillRect(x, y, width, h - y)
        if (rand() > 0.55) {
          ctx.fillRect(x + 5, y - 5, width - 10, 6)
          ctx.fillRect(x + 8, y - 15, 1, 15)
          ctx.fillStyle = '#ff769d'
          ctx.fillRect(x + 8, y - 16, 2, 2)
        }
        for (let a = x + 3; a < x + width - 3; a += 5)
          for (let b = y + 4; b < h; b += 6) {
            if (rand() < 0.53) continue
            ctx.fillStyle = ['#8494ff', '#685bd5', '#ffab9f', '#59dfff', '#7176d1'][
              Math.floor(rand() * 5)
            ]
            ctx.fillRect(a, b, 2.5, 3)
          }
        x += width + Math.floor(rand() * 5)
      }
    }
  })
  const win = group(rear, 1.3, 0, 0.03)
  box(win, ink, 0, 2.02, 0, 9.45, 2.8, 0.16)
  flat(win, skyline, 0, 2, 0.09, 9.22, 2.52, false, { transparent: false, depthWrite: true })
  for (let i = 0; i <= 5; i++) box(win, dark, -4.63 + i * 1.852, 2, 0.13, 0.12, 2.68, 0.15)
  box(win, dark, 0, 0.72, 0.19, 9.6, 0.16, 0.43)
  box(win, steel, 0, 0.81, 0.19, 9.6, 0.05, 0.43)
  led(win, '#797fff', 0, 0.62, 0.25, 9.45, 0.05, 0.06)
  halo(rear, '#776aff', 1, 0.015, 1, 11, 4, true, 0.4)
  // Illuminated wall logo
  const sign = group(left, 0.5, 2.46, 0.06)
  const print = texture(1024, 160, (ctx, w, h) => {
    ctx.fillStyle = mint
    const alien = [
      '00100000100',
      '00010001000',
      '00111111100',
      '01111111110',
      '11100100111',
      '11100100111',
      '10111111101',
      '10100000101',
      '00011011000',
    ]
    alien.forEach((row, j) =>
      [...row].forEach((v, i) => v === '1' && ctx.fillRect(18 + i * 14, 18 + j * 14, 14, 14)),
    )
    ctx.fillStyle = '#f1f6ff'
    ctx.font = '1000 125px sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText('AI FACTORY', 212, 92, 798)
  })
  box(sign, dark, 0, 0, 0.012, 6.14, 1.23, 0.08)
  flat(sign, print, 0, 0, 0.086, 5.9, 0.94)
  halo(sign, mint, -2.34, 0.01, 0.09, 2.6, 2, false, 0.24)
  halo(sign, '#9fafff', 0.52, 0, 0.09, 7, 2, false, 0.15)
  // Server cabinet
  function server(p, x) {
    const g = group(p, x, 0, 0.62)
    shade(g, 0, 0.01, 0, 2.6, 2.4)
    box(g, ink, 0, 1.48, 0, 1.36, 2.96, 1.12)
    for (const s of [-1, 1]) box(g, steel, s * 0.65, 1.5, 0.55, 0.075, 2.9, 0.15)
    for (let i = 0; i < 9; i++) {
      const y = 0.32 + i * 0.295
      box(g, edge, 0, y, 0.57, 1.17, 0.246, 0.09)
      box(g, ink, -0.14, y, 0.63, 0.72, 0.125, 0.046)
      for (let j = 0; j < 5; j++)
        led(g, rand() > 0.3 ? '#79efca' : '#787cef', -0.43 + j * 0.09, y, 0.66, 0.046, 0.055, 0.02)
      led(g, i % 3 ? '#899aff' : '#ffa449', 0.405, y, 0.625, 0.13, 0.059, 0.04)
    }
    halo(g, '#575fff', 0, 1.5, 0.68, 2.1, 3.6, false, 0.28)
  }
  server(rear, -4.7)
  plant(rear, -3.3, 0, 0.93, 0.96)
  // Lounge
  const sofa = group(rear, 2.14, 0, 1)
  shade(sofa, 0, 0.01, 0, 6, 2.8)
  box(sofa, '#362969', 0, 0.33, 0, 3.98, 0.48, 1.4)
  box(sofa, '#6951bd', 0, 0.92, -0.51, 3.98, 1.16, 0.42)
  for (let i = -1; i <= 1; i++) {
    box(sofa, '#8b6ae1', i * 1.12, 0.65, 0.14, 1.1, 0.28, 0.98)
    box(sofa, '#8764e5', i * 1.12, 1.16, -0.32, 1.1, 0.81, 0.32)
  }
  for (const s of [-1, 1]) {
    box(sofa, '#7154cb', s * 1.87, 0.78, 0, 0.34, 0.66, 1.45)
    const pillow = box(sofa, s === -1 ? '#fdaf69' : '#ba9dff', s * 1.37, 1.06, 0.03, 0.55, 0.55, 0.25)
    pillow.rotation.z = -s * 0.24
    pillow.rotation.x = -0.17
  }
  plant(rear, 5.46, 0, 1.07, 1.38)
  // Storage, books and coffee machine
  const cabinet = group(left, 0.64, 0, 0.58)
  shade(cabinet, 0, 0.012, 0, 7.5, 2.5)
  box(cabinet, dark, 0, 0.55, 0, 5.5, 1.07, 0.88)
  box(cabinet, '#bc8a71', 0, 1.13, 0, 5.62, 0.13, 1.01)
  for (let i = -2; i <= 2; i++) {
    box(cabinet, edge, i * 1.08, 0.56, 0.44, 1.04, 0.88, 0.06)
    box(cabinet, trim, i * 1.08, 0.83, 0.49, 0.31, 0.051, 0.05)
  }
  plant(cabinet, 2.2, 1.2, 0, 0.5)
  function mug(g, x, y, z, color = '#fff0cc', k = 1) {
    const p = group(g, x, y, z)
    p.scale.setScalar(k)
    box(p, color, 0, 0.142, 0, 0.235, 0.284, 0.235)
    box(p, '#513b39', 0, 0.286, 0, 0.18, 0.01, 0.18)
    box(p, color, 0.16, 0.152, 0, 0.105, 0.14, 0.056)
  }
  for (let i = 0; i < 7; i++) {
    const h = 0.32 + rand() * 0.32
    box(
      cabinet,
      ['#9477ec', '#75c7ee', '#ef825c', '#e3d5a4'][i % 4],
      0.34 + i * 0.147,
      1.2 + h * 0.5,
      0,
      0.136,
      h,
      0.42,
    )
  }
  mug(cabinet, -1, 1.2, 0.14)
  box(cabinet, ink, -1.91, 1.6, 0, 0.82, 0.8, 0.62)
  box(cabinet, steel, -1.91, 1.86, 0.31, 0.84, 0.26, 0.19)
  led(cabinet, mint, -1.67, 1.87, 0.414, 0.091, 0.078, 0.02)
  box(cabinet, steel, -1.91, 1.24, 0.33, 0.82, 0.08, 0.27)
  mug(cabinet, -1.91, 1.28, 0.35, '#e4f2ff')
  plant(left, -2.94, 0, 0.88, 1.18)
  const shelf = group(left, -4.06, 0, 0.57)
  box(shelf, dark, 0, 1.42, 0, 1.38, 2.84, 0.99)
  for (let i = 0; i < 4; i++) {
    box(shelf, steel, 0, 0.19 + i * 0.66, 0.48, 1.27, 0.08, 0.17)
    for (let k = 0; k < 6; k++) {
      let h = 0.29 + rand() * 0.29
      box(
        shelf,
        ['#939ce3', '#383d68', '#80bfcf', '#e6aa6d', '#a993dc'][(i + k) % 5],
        -0.47 + k * 0.18,
        0.23 + i * 0.66 + h / 2,
        0.33,
        0.16,
        h,
        0.36,
      )
    }
  }
  plant(shelf, 0, 2.84, 0, 0.59)
  const bots = []
  function station(x, z, index) {
    const [shell, accent, light] = palettes[index]
    const g = group(world, x, 0, z, -0.16)
    shade(g, 0, 0.013, 0, 5, 4.3)
    // Desk, pedestal, foot rails
    for (const s of [-1, 1]) {
      box(g, dark, 0.39, 0.54, s * 1.24, 1.14, 1.08, 0.135)
      box(g, steel, 0.39, 0.12, s * 1.24, 1.3, 0.12, 0.18)
    }
    box(g, ink, 0.4, 1.03, 0, 1.48, 0.16, 2.99)
    box(g, '#8992b0', 0.4, 1.157, 0, 1.54, 0.115, 3.05)
    box(g, '#313854', 0.4, 1.23, 0, 1.5, 0.055, 3.02)
    led(g, shell, 0.4, 1.06, 1.5, 1.4, 0.05, 0.04)
    led(g, shell, 1.145, 1.06, 0, 0.04, 0.045, 3)
    halo(g, shell, 0.4, 0.017, 0.26, 3.7, 3.8, true, 0.33)
    box(g, dark, 0.39, 0.59, 0.86, 1.02, 0.81, 0.53)
    for (let y = 0.39; y < 0.98; y += 0.25) box(g, steel, 0.39, y, 1.14, 0.27, 0.046, 0.044)
    // Code display
    const display = group(g, 0.39, 1.26, -1.045, -0.09)
    box(display, ink, 0, 0.05, 0, 0.75, 0.1, 0.54)
    box(display, edge, 0, 0.37, 0, 0.14, 0.69, 0.14)
    box(display, ink, 0, 0.83, 0, 1.56, 0.98, 0.13)
    box(display, '#111931', 0, 0.836, 0.069, 1.426, 0.84, 0.02, true)
    led(display, shell, 0, 1.207, 0.09, 1.36, 0.046, 0.012)
    for (let i = 0; i < 8; i++) {
      led(display, '#3b4c74', -0.624, 1.105 - i * 0.083, 0.087, 0.068, 0.029, 0.018)
      let a = -0.51 + 0.09 * (i % 3)
      for (let j = 0; j < 3; j++) {
        const width = 0.06 + rand() * 0.22
        led(
          display,
          [light, '#bd92ff', '#8396ba', '#e4eaff', '#62edd3'][(i * 2 + j) % 5],
          a + width / 2,
          1.105 - i * 0.083,
          0.09,
          width,
          0.034,
          0.019,
        )
        a += width + 0.038
      }
    }
    const cursor = led(display, light, 0.25, 0.524, 0.09, 0.066, 0.043, 0.02)
    const standby = group(display, 0, 0.828, 0.106)
    box(standby, '#102436', 0, 0, 0, 1.44, 0.855, 0.01, true)
    const face = ['001111100', '010000010', '110101011', '110101011', '010000010', '001111100']
    face.forEach((row, v) =>
      [...row].forEach((bit, u) => {
        if (bit === '1')
          led(standby, light, (u - 4) * 0.072, (2.5 - v) * 0.072, 0.013, 0.073, 0.073, 0.012)
      }),
    )
    halo(display, shell, 0, 0.84, 0.12, 2.6, 1.87, false, 0.32)
    box(g, ink, 0.102, 1.286, 0.19, 0.49, 0.052, 0.96)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 9; j++)
        box(
          g,
          i === 3 || j === 0 ? shell : '#8291ae',
          -0.06 + i * 0.106,
          1.326,
          -0.21 + j * 0.1,
          0.076,
          0.035,
          0.073,
        )
    box(g, trim, -0.025, 1.32, 0.91, 0.23, 0.122, 0.177)
    if (index === 1 || index === 2) plant(g, 0.81, 1.27, 1.08, 0.42)
    else mug(g, 0.76, 1.26, 1.05, index === 3 ? '#f9ce87' : '#f1efff', 1.15)
    // Rolling chair
    const seat = group(g, -1.03, 0, 0.24)
    shade(seat, 0, 0.02, 0, 2.24, 2.1)
    for (let i = 0; i < 5; i++) {
      const leg = group(seat, 0, 0, 0, (i * PI * 2) / 5)
      box(leg, edge, 0.27, 0.22, 0, 0.69, 0.105, 0.105)
      box(leg, ink, 0.57, 0.122, 0, 0.15, 0.2, 0.16)
    }
    box(seat, steel, 0, 0.39, 0, 0.19, 0.47, 0.19)
    box(seat, dark, 0, 0.684, 0, 0.92, 0.21, 0.96)
    box(seat, accent, -0.45, 1.09, 0, 0.166, 0.89, 0.94)
    box(seat, dark, -0.47, 1.16, 0, 0.16, 0.81, 0.82)
    robot(seat, index, cursor, standby, 1.45)
  }
  function robot(seat, index, cursor, standby, yaw) {
    const [shell, accent, light] = palettes[index]
    const legs = []
    const body = group(seat, index < 4 ? 0.135 : 0, 0.84, 0, yaw)
    box(body, accent, 0, 0.35, 0, 0.737, 0.76, 0.5)
    box(body, shell, 0, 0.38, 0.048, 0.68, 0.59, 0.59)
    box(body, ink, 0, 0.46, 0.35, 0.44, 0.26, 0.052)
    led(body, light, 0, 0.48, 0.38, 0.235, 0.074, 0.02)
    const head = group(body, 0, 1.13, 0, -0.25)
    box(head, shell, 0, 0, 0, 1.14, 0.8, 0.89)
    box(head, shell, 0, 0, 0, 1, 0.97, 0.78)
    box(head, accent, 0, 0.01, 0.435, 1.017, 0.665, 0.086)
    box(head, '#09152c', 0, 0.01, 0.49, 0.9, 0.565, 0.069)
    box(head, ink, 0, 0, 0.5, 0.99, 0.43, 0.044)
    const eyes = []
    const hands = []
    for (const s of [-1, 1]) {
      box(head, accent, s * 0.58, 0, -0.02, 0.15, 0.44, 0.39)
      box(head, shell, s * 0.62, 0.02, -0.02, 0.137, 0.31, 0.27)
      eyes.push(led(head, light, s * 0.197, 0.042, 0.547, 0.113, 0.233, 0.046))
      halo(head, light, s * 0.197, 0.042, 0.577, 0.38, 0.45, false, 0.58)
      const arm = group(body, s * 0.367, 0.45, 0.22)
      box(arm, accent, 0, 0, 0.13, 0.21, 0.205, 0.45)
      box(arm, shell, 0, 0.059, 0.39, 0.238, 0.227, 0.28)
      hands.push(arm)
      const leg = group(body, s * 0.205, 0, 0)
      legs.push(leg)
      box(leg, accent, 0, -0.192, 0, 0.24, 0.41, 0.247)
      box(leg, shell, 0, -0.405, 0.058, 0.28, 0.2, 0.34)
    }
    box(head, steel, 0, 0.57, -0.1, 0.055, 0.24, 0.055)
    led(head, light, 0, 0.731, -0.1, 0.15, 0.155, 0.15)
    halo(head, light, 0, 0.74, -0.03, 0.59, 0.58, false, 0.6)
    bots.push({
      seat,
      body,
      head,
      hands,
      eyes,
      cursor,
      standby,
      legs,
      anchor: group(body, 0, 2.115, 0),
    })
  }
  station(-2.34, -1.97, 0)
  station(3.33, -1.29, 1)
  station(-2.33, 2.22, 2)
  station(3.26, 2.82, 3)
  plant(world, 5.87, 0, 4.22, 0.94)
  plant(world, -5.4, 0, 4.24, 0.75)
  // Upper floor with a panoramic sunset, project board and conference table.
  const upper = group(scene)
  const magenta = '#f488cd',
    amber = '#ffbd65'
  box(upper, ink, 0, -0.36, 0, 13.38, 0.58, 10.38)
  box(upper, '#724562', 0, -0.18, 0, 13.48, 0.15, 10.48)
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 10; j++)
      box(
        upper,
        ['#594a6b', '#5a4a6c', '#5d4d6d'][(i + j * 3) % 3],
        i - 6,
        -0.05,
        j - 4.5,
        0.987,
        0.1,
        0.986,
      )
  for (const [wall, len] of [
    [group(upper, -6.5, 0, 0, PI / 2), 10],
    [group(upper, 0, 0, -5), 13],
  ]) {
    box(wall, '#32243f', 0, 1.86, -0.14, len + 0.4, 3.8, 0.28)
    box(wall, '#6b506a', 0, 3.81, -0.13, len + 0.44, 0.15, 0.42)
    led(wall, amber, 0, 3.6, 0.012, len - 0.25, 0.06, 0.03)
    box(wall, ink, 0, 0.21, 0, len, 0.42, 0.34)
    led(wall, magenta, 0, 0.4, 0.18, len, 0.04, 0.03)
    halo(wall, '#f96696', 0, 3.52, 0.05, len * 1.6, 1.7, false, 0.43)
    for (const s of [-1, 1]) led(wall, '#ffd297', s * (len / 2 - 0.09), 2, 0.03, 0.05, 3.15, 0.05)
  }
  const sunset = texture(720, 160, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, 0, h)
    ;['#413781', '#a24d96', '#ff8686', '#ffbd71', '#ffeabc'].forEach((color, i) =>
      grad.addColorStop(i / 4, color),
    )
    c.fillStyle = grad
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#fff5a4'
    c.beginPath()
    c.arc(489, 68, 38, 0, PI * 2)
    c.fill()
    for (let i = 0; i < 68; i++) {
      c.fillStyle = '#ffcdc748'
      c.fillRect(rand() * w, rand() * 88, rand() * 65, 1 + rand() * 3)
    }
    for (let k = 0; k < 3; k++)
      for (let x = 0; x < w;) {
        const width = 14 + Math.floor(rand() * 31),
          y = 45 + k * 33 + rand() * 65
        c.fillStyle = ['#964f86', '#583e77', '#2f2855'][k]
        c.fillRect(x, y, width, h)
        c.fillRect(x + 3, y - 6, width - 7, 7)
        c.fillRect(x + 5, y - 17, 1, 18)
        for (let i = x + 3; i < x + width - 3; i += 5)
          for (let j = y + 4; j < h; j += 7)
            if (rand() > 0.63) {
              c.fillStyle = rand() > 0.5 ? '#ffbe82' : '#fb86c4'
              c.fillRect(i, j, 2, 3)
            }
        x += width + 2
      }
  })
  flat(upper, sunset, 0, 2, -4.95, 12.4, 2.75, false, { transparent: false, depthWrite: true })
  for (let i = 0; i < 7; i++) box(upper, dark, i * 2.07 - 6.21, 2, -4.88, 0.12, 2.92, 0.16)
  box(upper, edge, 0, 0.56, -4.83, 12.7, 0.2, 0.49)
  halo(upper, '#ff796b', 0, 0.01, -4.1, 14, 4, true, 0.53)
  const board = group(upper, -6.37, 2.01, -0.47, PI / 2)
  box(board, ink, 0, 0, 0, 6.13, 2.62, 0.17)
  const graph = texture(760, 300, (c) => {
    c.fillStyle = '#181932'
    c.fillRect(0, 0, 760, 300)
    c.fillStyle = amber
    c.font = 'bold 43px sans-serif'
    c.fillText('02', 24, 57)
    c.fillStyle = '#fff7df'
    c.fillText('ESTRATÉGIA', 112, 57)
    for (let i = 0; i < 3; i++) {
      c.fillStyle = [magenta, amber, mint][i]
      c.fillRect(24 + i * 245, 95, 220, 7)
      for (let j = 0; j < 3 - i; j++) {
        const x = 24 + i * 245,
          y = 116 + j * 58
        c.fillStyle = '#373754'
        c.fillRect(x, y, 220, 48)
        c.fillStyle = [magenta, amber, mint][i]
        c.fillRect(x + 9, y + 12, 24, 24)
        c.fillStyle = '#abaecf'
        c.fillRect(x + 46, y + 13, 80 + rand() * 75, 7)
        c.fillStyle = '#686786'
        c.fillRect(x + 46, y + 28, 40 + rand() * 65, 6)
      }
    }
  })
  flat(board, graph, 0, 0, 0.1, 5.89, 2.41)
  halo(board, '#ce65ee', 0, 0, 0.11, 8, 4, false, 0.17)
  for (const z of [-4.13, 3.17]) {
    for (let j = 0; j < 5; j++) box(upper, '#885471', -6.4, 1.87, z + 0.146 * j, 0.11, 3.3, 0.078)
  }
  for (const [x, z, k] of [
    [-5.53, 3.95, 1.2],
    [-5.5, -3.93, 1.24],
    [5.57, -3.88, 1.37],
    [5.48, 3.84, 0.9],
  ])
    plant(upper, x, 0, z, k)
  const rack = group(upper, 5.74, 0, -1.95, -PI / 2)
  box(rack, '#423452', 0, 0.58, 0, 2.4, 1.16, 0.72)
  box(rack, '#c68469', 0, 1.18, 0, 2.5, 0.14, 0.82)
  for (let j = 0; j < 11; j++)
    box(
      rack,
      [amber, magenta, trim, '#c5849d'][j % 4],
      -1 + j * 0.135,
      1.44,
      0,
      0.12,
      0.35 + rand() * 0.23,
      0.4,
    )
  plant(rack, 0.78, 1.26, 0, 0.55)
  const rug = group(upper)
  box(rug, '#292142', 0, 0.018, 0, 8.9, 0.035, 6.01)
  for (const s of [-1, 1]) {
    box(rug, '#a85b9d', s * 4.32, 0.04, 0, 0.045, 0.009, 5.78)
    box(rug, '#a85b9d', 0, 0.04, s * 2.87, 8.66, 0.009, 0.045)
  }
  shade(upper, 0, 0.05, 0, 9, 6)
  for (const x of [-1.48, 1.48]) box(upper, dark, x, 0.52, 0, 0.54, 1, 1.64)
  box(upper, '#46294c', 0, 0.96, 0, 4.64, 0.2, 2.48)
  led(upper, amber, 0, 1.07, 0, 4.67, 0.062, 2.51)
  box(upper, '#cb8871', 0, 1.17, 0, 4.76, 0.16, 2.58)
  box(upper, edge, 0, 1.27, 0, 2, 0.06, 1.88)
  box(upper, ink, 0, 1.34, 0, 1.5, 0.1, 1.43)
  led(upper, '#62e4ff', 0, 1.399, 0, 1.12, 0.019, 1.11)
  halo(upper, '#62d6ff', 0, 1.42, 0, 3, 3, true, 0.87)
  const globe = group(upper, 0, 2.33, 0)
  const wire = new T.LineSegments(
    new T.EdgesGeometry(new T.IcosahedronGeometry(0.76, 1)),
    new T.LineBasicMaterial({ color: 0x69ebff, transparent: true, opacity: 0.72 }),
  )
  globe.add(wire)
  const core = new T.Mesh(
    new T.IcosahedronGeometry(0.42, 0),
    new T.MeshPhongMaterial({ color: 0x2882db, emissive: 0x174bc0, flatShading: true }),
  )
  globe.add(core)
  for (const s of [-1, 1]) {
    mug(upper, 1.9 * s, 1.25, -0.77, s === 1 ? magenta : amber)
    const pad = group(upper, s * 1.68, 1.27, 0.25, s * 0.19)
    box(pad, ink, 0, 0.02, 0, 0.65, 0.055, 0.9)
    led(pad, '#6474ac', 0, 0.058, 0, 0.56, 0.018, 0.81)
    for (let k = 0; k < 4; k++) led(pad, '#f3dbcc', k * 0.113 - 0.17, 0.07, 0, 0.047, 0.006, 0.51)
    const chair = group(upper, 3.05 * s, 0, 0, (-s * PI) / 2)
    shade(chair, 0, 0.058, 0, 2, 2)
    box(chair, ink, 0, 0.32, 0, 0.27, 0.64, 0.29)
    box(chair, dark, 0, 0.16, 0, 0.95, 0.15, 0.88)
    box(chair, '#963d70', 0, 0.69, 0, 0.98, 0.24, 0.92)
    box(chair, '#b85782', 0, 1.04, -0.49, 0.98, 0.87, 0.18)
    robot(chair, s === -1 ? 4 : 5, null, null, 0)
  }
  // Batch the static voxels. Articulated parts remain independent.
  scene.updateMatrixWorld(true)
  for (const root of [world, upper])
    for (const lit of [false, true]) {
      const stack = blocks.filter((b) => {
        if (!!b.material.isMeshBasicMaterial !== lit) return false
        for (let item = b; item; item = item.parent)
          if (bots.some((bot) => item === bot.body || item === bot.cursor || item === bot.standby))
            return false
        for (let p = b; p; p = p.parent) if (p === root) return true
        return false
      })
      const batch = new T.InstancedMesh(
        unit,
        lit ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial(),
        stack.length,
      )
      stack.forEach((block, i) => {
        batch.setMatrixAt(i, block.matrixWorld)
        batch.setColorAt(i, block.material.color)
        block.removeFromParent()
      })
      batch.receiveShadow = !lit
      batch.castShadow = !lit
      root.add(batch)
    }
  let homeAngle = 0.665,
    homeElevation = 0.57
  let theta = homeAngle,
    elevation = homeElevation,
    zoom = 1,
    fly = null
  let focus = new V(0, 1.47, 0),
    w,
    h
  const pointers = new Map()
  // Each robot has a clear route from its seat along the aisle. Distance
  // along the route is reversible, even if a task arrives during a walk.
  const rest = [
    [
      [-3.51, -0.62],
      [-4.58, -0.2],
    ],
    [
      [2.12, 0.24],
      [0.45, -0.85],
    ],
    [
      [-3.52, 3.7],
      [-4.45, 2.45],
    ],
    [
      [2.17, 4.37],
      [0.23, 3.76],
    ],
    [
      [-3.05, 1.29],
      [-4.2, 2.25],
    ],
    [
      [3.05, 1.29],
      [4.18, 2.26],
    ],
  ]
  function path(points) {
    let length = 0
    const stops = points.map(([x, z], i) => {
      if (i) length += Math.hypot(points[i - 1][0] - x, points[i - 1][1] - z)
      return { x, z, length }
    })
    return { stops, length }
  }
  const routes = bots.map((bot, i) => {
    const home = bot.body.getWorldPosition(new V())
    const road = path([[home.x, home.z], ...rest[i]])
    const side = i % 2 ? 1 : -1,
      end = i < 2 ? -1 : 1
    const visit = path([
      [1.64 * side, 2.32 * end],
      [2.49 * side, 2.54 * end],
      [4.18 * side, 3.36 * end],
    ])
    const holder = group(scene)
    const footShade = shade(holder, 0, 0.065, 0, 1.75, 1.55, 0.7)
    holder.attach(bot.body)
    bot.body.traverse((m) => (m.castShadow = false))
    const yaw = bot.body.rotation.y
    return {
      holder,
      footShade,
      road,
      visit,
      yaw,
      distance: 0,
      turn: yaw,
      step: 0,
      visitor: false,
      init: true,
    }
  })
  let level = 0,
    meeting = [],
    speaker = -1,
    following = -1
  function changeFloor(next) {
    if (level === next) return
    level = next
    world.visible = level === 0
    upper.visible = level === 1
    renderer.shadowMap.needsUpdate = true
    rerender = true
    el.animate(
      [
        { opacity: 0.15, transform: 'translateY(' + (next ? -50 : 50) + 'px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 480, easing: 'ease-out' },
    )
  }
  upper.visible = false
  function pose(i, dt) {
    const { body, head, eyes, hands, legs, cursor, standby } = bots[i]
    const r = routes[i],
      visitor = meeting.includes(i) && i < 4
    const current = visitor || i >= 4 ? 1 : 0
    const show = current === level
    r.holder.visible = show
    labels[i].hidden = !show
    labels[i].classList.toggle('talkBelow', meeting.length > 0 && (i === 2 || i === 3 || i === 5))
    const path = visitor ? r.visit : r.road
    const attending = meeting.includes(i) || work[i]
    const dest = attending ? 0 : path.length
    if (r.init || visitor !== r.visitor) {
      r.visitor = visitor
      r.distance = r.init && attending && !visitor && i !== 2 ? 0 : path.length
      r.init = false
    }
    const delta = T.MathUtils.clamp(dest - r.distance, -dt * 1.65, dt * 1.65)
    r.distance += delta
    const { stops } = path
    const end = stops[2]
    const a = r.distance <= stops[1].length ? stops[0] : stops[1],
      b = a === stops[0] ? stops[1] : end
    const f = (r.distance - a.length) / (b.length - a.length)
    const x = T.MathUtils.lerp(a.x, b.x, f),
      z = T.MathUtils.lerp(a.z, b.z, f)
    r.holder.position.set(x, 0, z)
    const moving = Math.abs(dest - r.distance) > 0.005
    const seated = visitor ? 0 : 1 - T.MathUtils.smoothstep(r.distance, 0.03, 0.76)
    const dir = dest < r.distance ? -1 : 1
    let yaw = moving
      ? Math.atan2(dir * (b.x - a.x), dir * (b.z - a.z))
      : visitor
        ? Math.atan2(-x, -z)
        : attending
          ? r.yaw
          : 0.66
    if (seated > 0.72) yaw = r.yaw
    r.turn += Math.atan2(Math.sin(yaw - r.turn), Math.cos(yaw - r.turn)) * Math.min(1, dt * 10)
    r.step += Math.abs(delta) * 6.1
    const stride = moving ? Math.sin(r.step) : 0
    const t = time + 1.7 * i,
      busy = work[i] && !meeting.includes(i)
    const talking = speaker === i
    body.position.set(0, 0.555 + seated * 0.285 + 0.068 * Math.abs(stride) + 0.017 * Math.sin(t * 3), 0)
    body.rotation.set(0, r.turn, -stride * 0.057)
    r.footShade.material.opacity = 0.63 * (1 - seated)
    head.rotation.y =
      visitor && !moving
        ? i % 2
          ? 0.28
          : -0.25
        : (seated ? (i === 5 ? 1.06 : busy ? -0.25 : -0.54) : 0.06) + Math.sin(t * 1.5) * 0.16
    head.rotation.x = (busy ? 0.1 : 0) + 0.065 * Math.sin(t * (talking ? 8 : 3))
    hands.forEach((hand, j) => {
      const swing = (j ? 1 : -1) * stride
      hand.rotation.x =
        seated > 0.95 && busy ? -0.14 + 0.16 * Math.sin(t * 13 + PI * j) : 1.07 + swing * 0.65
      if (talking && !moving && j === 1) hand.rotation.x = -0.48 + 0.24 * Math.sin(t * 7)
      hand.rotation.z = talking && j === 1 && !moving ? 0.42 : 0
      legs[j].rotation.x = -swing * 0.71 - seated * 0.95
      legs[j].position.y = 0.02 + Math.max(0, swing) * 0.09
    })
    eyes.forEach((eye) => (eye.scale.y = t % 4.6 < 0.14 ? 0.035 : 0.233))
    if (standby) {
      standby.visible = !busy || seated < 0.95
      cursor.visible = !standby.visible && t % 1 < 0.52
    }
    return show
  }

  function resize() {
    w = el.clientWidth
    h = el.clientHeight
    renderer.setSize(w, h)
  }
  new ResizeObserver(resize).observe(el)
  resize()
  function moveTo(index) {
    following = index
    const t = index >= 0 ? routes[index].holder.position.clone().setY(1.4) : new V(0, 1.47, 0)
    fly = {
      from: focus.clone(),
      to: t,
      start: performance.now(),
      angle: theta,
      elev: elevation,
      zoom,
      end: index >= 0 ? 2.15 : 1,
    }
  }
  function setZoom(v) {
    rerender = true
    fly = null
    zoom = T.MathUtils.clamp(v, 0.55, 3.7)
    onZoom(zoom)
  }
  const canvas = renderer.domElement
  canvas.onwheel = (e) => {
    e.preventDefault()
    setZoom(zoom * Math.exp(-e.deltaY * 0.001))
  }
  let dragged = false
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
    dragged = pointers.size > 1
  }
  canvas.onpointermove = (e) => {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY
    if (!dragged && Math.abs(dx) + Math.abs(dy) < 3) return
    dragged = true
    fly = null
    if (pointers.size > 1) {
      const other = [...pointers.values()].find((v) => v !== prev)
      const dist = (a) => Math.hypot(a.clientX - other.clientX, a.clientY - other.clientY)
      setZoom((zoom * dist(e)) / Math.max(1, dist(prev)))
    } else {
      theta -= dx * 0.006
      elevation = T.MathUtils.clamp(elevation + dy * 0.005, 0.14, 1.44)
    }
    pointers.set(e.pointerId, e)
  }
  canvas.onpointercancel = (e) => pointers.delete(e.pointerId)
  const ray = new T.Raycaster()
  canvas.onpointerup = (e) => {
    pointers.delete(e.pointerId)
    if (dragged) return
    ray.setFromCamera({ x: (2 * e.offsetX) / w - 1, y: 1 - (2 * e.offsetY) / h }, camera)
    const hit = ray.intersectObjects(
      bots.filter((_, i) => routes[i].holder.visible).map((b) => b.body),
      true,
    )[0]
    if (hit)
      bots.forEach(({ body }, i) => {
        if (body.getObjectById(hit.object.id)) onPick(i)
      })
  }
  let work = [true, true, true, false],
    time = 0,
    speed = 1,
    last = 0
  const pos = new V(),
    angle = new V()
  let rerender = true
  new ResizeObserver(() => {
    rerender = true
  }).observe(el)
  function render(now) {
    requestAnimationFrame(render)
    if (document.hidden || !w || !h || (!speed && !fly && !pointers.size && !rerender)) return
    const dt = Math.min(0.32, (now - last) / 1000)
    if (!fly && !pointers.size && dt < 0.031) return
    last = now
    time += dt * speed
    if (fly) {
      const t = Math.min(1, (now - fly.start) / 620),
        ease = t * t * (3 - 2 * t)
      focus.lerpVectors(fly.from, fly.to, ease)
      theta =
        fly.angle + Math.atan2(Math.sin(homeAngle - fly.angle), Math.cos(homeAngle - fly.angle)) * ease
      elevation = T.MathUtils.lerp(fly.elev, homeElevation, ease)
      zoom = T.MathUtils.lerp(fly.zoom, fly.end, ease)
      onZoom(zoom)
      if (t === 1) fly = null
    }
    globe.scale.setScalar(meeting.length > 2 ? 0.73 : 1)
    globe.rotation.y = time * 0.59
    globe.position.y = 2.35 + 0.092 * Math.sin(time * 1.85)
    const visible = bots.map((_, i) => pose(i, dt * speed))
    if (following >= 0 && !fly) focus.copy(routes[following].holder.position).setY(1.4)
    const height = Math.max((18.48 * h) / w, 14.4) / zoom
    camera.top = height / 2
    camera.bottom = -height / 2
    camera.right = (height * w) / h / 2
    camera.left = -camera.right
    camera.position.copy(focus).add(angle.setFromSphericalCoords(36, PI / 2 - elevation, theta))
    camera.lookAt(focus)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    bots.forEach(({ anchor }, i) => {
      if (!visible[i]) return
      anchor.getWorldPosition(pos).project(camera)
      const tag = labels[i]
      tag.style.transform =
        'translate(' +
        Math.round((w * (1 + pos.x) - tag.offsetWidth) / 2) +
        'px,' +
        Math.round((h * (1 - pos.y)) / 2 - tag.offsetHeight) +
        'px)'
    })
    renderer.render(scene, camera)
    rerender = false
  }
  requestAnimationFrame(render)
  return {
    moveTo,
    zoomBy: (f) => setZoom(zoom * f),
    changeFloor,
    animate: (v, b, gather, speaking) => {
      const framing = level === 1 && gather.length >= 3
      if (framing !== homeAngle < 0.5) {
        homeAngle = framing ? 0.29 : 0.665
        homeElevation = framing ? 0.72 : 0.57
        meeting = gather
        moveTo(following)
      }
      meeting = gather
      speaker = speaking
      rerender = true
      speed = v
      work = b
    },
  }
}
