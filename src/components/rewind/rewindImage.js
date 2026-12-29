// Image à partager : dessinée dans le navigateur, sans affiches (droits, et canvas bloqué par les images d'un autre site)
const W = 1080
const H = 1350
const PAD = 80

const CATS = ['films', 'series', 'animes', 'mangas', 'livres', 'jeux']

// Chiffres de l'année, le plus parlant d'abord ; ceux à zéro sont omis
export function figures(r, t) {
  const rows = []
  if (r.minutes) rows.push([`≈ ${Math.max(1, Math.round(r.minutes / 60))} h`, t('rewind.hours')])
  for (const unit of ['episodes', 'chapters', 'tracks']) if (r[unit]) rows.push([String(r[unit]), t(`rewind.${unit}`, { count: r[unit] })])
  for (const cat of CATS) if (r.finished[cat]) rows.push([String(r.finished[cat]), t(`rewind.finished.${cat}`, { count: r.finished[cat] })])
  if (r.bestStreak > 1) rows.push([String(r.bestStreak), t('rewind.streak')])
  return rows
}

export const monthName = (month, language) => new Date(2000, month, 1).toLocaleDateString(language, { month: 'long' })

export async function drawRewind(rewind, { t, language, titleOf }) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const css = getComputedStyle(document.documentElement)
  const display = css.getPropertyValue('--font-display')
  const body = css.getPropertyValue('--font-body')
  // Un canvas n'attend pas les polices : sans cela, le premier dessin sort en police système
  await Promise.all([document.fonts.load(`800 100px ${display}`), document.fonts.load(`600 30px ${body}`)])

  const text = (value, x, y, font, color, maxWidth = W - PAD - x) => {
    ctx.font = font
    ctx.fillStyle = color
    let shown = value
    while (shown.length > 1 && ctx.measureText(shown).width > maxWidth) shown = shown.slice(0, -2).trimEnd() + '…'
    ctx.fillText(shown, x, y)
  }

  // Couleurs du thème sombre, fixes : l'image garde l'identité Jilu quel que soit le thème de l'utilisateur
  const brand = ctx.createLinearGradient(PAD, 0, W - PAD, 0)
  brand.addColorStop(0, '#8b6dff')
  brand.addColorStop(1, '#ff5c8a')
  ctx.fillStyle = '#0a0a0f'
  ctx.fillRect(0, 0, W, H)

  text('Jilu Rewind', PAD, 120, `700 40px ${display}`, '#ECECF2')
  text(String(rewind.year), PAD, 330, `800 230px ${display}`, brand)

  const [hero, ...rest] = figures(rewind, t)
  if (hero) {
    text(hero[0], PAD, 480, `800 96px ${display}`, '#ECECF2')
    text(hero[1], PAD, 530, `500 32px ${body}`, '#9797a8')
  }
  rest.slice(0, 3).forEach(([value, label], i) => {
    const x = PAD + i * 310
    text(value, x, 640, `700 60px ${display}`, '#ECECF2', 290)
    text(label, x, 682, `500 27px ${body}`, '#9797a8', 290)
  })

  if (rewind.topWorks.length) {
    text(t('rewind.topWorks'), PAD, 790, `700 36px ${display}`, '#ECECF2')
    rewind.topWorks.forEach(({ id }, i) => {
      const y = 852 + i * 58
      text(String(i + 1), PAD, y, `700 34px ${display}`, '#8b6dff', 50)
      text(titleOf(id), PAD + 56, y, `600 34px ${body}`, '#ECECF2')
    })
  }

  const footer = [
    rewind.recordMonth != null && t('rewind.recordMonth', { month: monthName(rewind.recordMonth, language) }),
    rewind.topGenres.length > 0 && t('rewind.genresLine', { genres: rewind.topGenres.slice(0, 3).join(', ') }),
  ].filter(Boolean)
  footer.forEach((line, i) => text(line, PAD, 1220 + i * 48, `500 30px ${body}`, '#9797a8'))

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'))
}

// Partage du système si possible, sinon téléchargement
export async function shareImage(blob, filename) {
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      if (e.name !== 'AbortError') throw e // fermer la feuille de partage n'est pas une erreur
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
