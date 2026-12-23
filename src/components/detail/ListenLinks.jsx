// Liens d'écoute : sans API ni clé. Deezer en direct quand on connaît l'identifiant, sinon une recherche.
export default function ListenLinks({ work, album, track }) {
  const name = [work.title, track || album?.name].filter(Boolean).join(' ')
  const q = encodeURIComponent(name)
  const links = [
    ['Deezer', track ? `https://www.deezer.com/search/${q}` : album ? `https://www.deezer.com/album/${album.n}` : `https://www.deezer.com/artist/${work.sourceId}`],
    ['YouTube Music', `https://music.youtube.com/search?q=${q}`],
    ['YouTube', `https://www.youtube.com/results?search_query=${q}`],
    ['Spotify', `https://open.spotify.com/search/${q}`],
  ]
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {links.map(([platform, url]) => (
        <a key={platform} href={url} target="_blank" rel="noopener noreferrer" aria-label={`${platform} — ${name}`}
          style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--color-border-btn)', color: 'var(--color-muted)', textDecoration: 'none' }}>
          {platform} ↗
        </a>
      ))}
    </div>
  )
}
