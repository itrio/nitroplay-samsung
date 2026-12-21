// Native NitroPlay Social & Requests adapter for Samsung Smart TV (Moonfin UI).
// Bridges Moonfin's Discover / Requests / Watchlist screens directly to /NitroPlay/* endpoints
// without requiring an external Seerr server or Moonfin Jellyfin plugin.

const MEDIA_UNKNOWN = 1
const MEDIA_PENDING = 2
const MEDIA_PROCESSING = 3
const MEDIA_AVAILABLE = 5

const REQUEST_PENDING = 1
const REQUEST_APPROVED = 2
const REQUEST_DECLINED = 3
const REQUEST_COMPLETED = 5

const stripBase = (url) => {
  if (!url) return null
  return String(url).replace(/^https?:\/\/image\.tmdb\.org\/t\/p\/w\d+/, '')
}

const mapMediaStatus = (m) => {
  if (m && m.isAvailableInLibrary) return MEDIA_AVAILABLE
  if (m && m.activeRequest) {
    if (m.activeRequest.status === 'available') return MEDIA_AVAILABLE
    if (m.activeRequest.status === 'approved') return MEDIA_PROCESSING
    if (m.activeRequest.status === 'pending') return MEDIA_PENDING
  }
  return MEDIA_UNKNOWN
}

const mapRequestStatus = (st) => {
  switch (st) {
    case 'available': return REQUEST_COMPLETED
    case 'approved': return REQUEST_APPROVED
    case 'declined': return REQUEST_DECLINED
    default: return REQUEST_PENDING
  }
}

const toSeerrItem = (m) => {
  if (!m) return null
  const isTv = m.mediaType === 'tv'
  const year = m.releaseYear ? `${m.releaseYear}-01-01` : undefined
  return {
    id: m.tmdbId,
    mediaType: isTv ? 'tv' : 'movie',
    title: isTv ? undefined : m.title,
    name: isTv ? m.title : undefined,
    originalTitle: m.originalTitle || m.title,
    originalName: m.originalTitle || m.title,
    overview: m.overview || '',
    posterPath: stripBase(m.posterUrl),
    backdropPath: stripBase(m.backdropUrl),
    releaseDate: isTv ? undefined : year,
    firstAirDate: isTv ? year : undefined,
    voteAverage: m.friendsAverageRating ? m.friendsAverageRating * 2 : (m.tmdbRating || 0),
    mediaInfo: {
      id: m.tmdbId,
      tmdbId: m.tmdbId,
      mediaType: isTv ? 'tv' : 'movie',
      status: mapMediaStatus(m),
      jellyfinMediaId: m.jellyfinItemId || null,
      requests: m.activeRequest ? [toSeerrRequest(m.activeRequest, m)] : [],
    },
  }
}

const toSeerrRequest = (req, mediaOverride) => {
  const m = mediaOverride || req.media || {}
  return {
    id: req.id,
    status: mapRequestStatus(req.status),
    type: m.mediaType === 'tv' ? 'tv' : 'movie',
    createdAt: req.createdAtUtc,
    updatedAt: req.updatedAtUtc || req.createdAtUtc,
    requestedBy: {
      id: req.requestedBy ? req.requestedBy.id : '',
      displayName: req.requestedBy ? req.requestedBy.name : 'NitroPlay',
    },
    media: {
      id: m.tmdbId || 0,
      tmdbId: m.tmdbId || 0,
      mediaType: m.mediaType === 'tv' ? 'tv' : 'movie',
      status: mapMediaStatus(m),
      jellyfinMediaId: req.fulfilledJellyfinItemId || m.jellyfinItemId || null,
    },
  }
}

export function createNitroPlaySeerrAdapter(baseUrl, token, sendRequest) {
  const apiBase = String(baseUrl || '').replace(/\/+$/, '')

  const callNp = async (path, method = 'GET', bodyObj = null) => {
    const res = await sendRequest({
      url: `${apiBase}${path}`,
      method,
      headers: {
        Accept: 'application/json; profile="CamelCase"',
        'Content-Type': 'application/json',
        Authorization: `MediaBrowser Token="${token}"`,
      },
      body: bodyObj ? JSON.stringify(bodyObj) : undefined,
      timeout: 20000,
    })
    if (!res.success || res.status >= 400) {
      const err = new Error(`NitroPlay HTTP ${res.status || 0}`)
      err.status = res.status || 500
      throw err
    }
    return res.body ? JSON.parse(res.body) : null
  }

  let cachedDiscover = null
  let cachedAt = 0
  const getDiscoverCached = async () => {
    if (cachedDiscover && Date.now() - cachedAt < 60000) return cachedDiscover
    cachedDiscover = await callNp('/NitroPlay/Discover')
    cachedAt = Date.now()
    return cachedDiscover
  }

  return {
    async status() {
      const st = await callNp('/NitroPlay/Status')
      if (!st || !st.enabled) return { enabled: false, authenticated: false }
      return {
        enabled: true,
        authenticated: true,
        displayName: 'NitroPlay Pedidos',
        seerrUserId: 1,
        permissions: 0xffffffff,
      }
    },

    async request(endpoint, options = {}) {
      const method = (options.method || 'GET').toUpperCase()
      const clean = String(endpoint || '').replace(/^\/?api\/v1/, '').replace(/^\/+/, '')
      const [pathPart, queryPart] = clean.split('?')

      if (pathPart === 'discover/trending') {
        const d = await getDiscoverCached()
        const results = (d.trending || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }
      if (pathPart === 'discover/movies') {
        const d = await getDiscoverCached()
        const results = (d.popularMovies || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }
      if (pathPart === 'discover/movies/upcoming') {
        const d = await getDiscoverCached()
        const results = (d.upcomingMovies || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }
      if (pathPart === 'discover/tv' || pathPart === 'discover/tv/upcoming') {
        const d = await getDiscoverCached()
        const results = (d.popularSeries || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }
      if (pathPart === 'search') {
        const m = String(queryPart || '').match(/(?:^|&)query=([^&]+)/)
        const q = m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''
        if (!q) return { page: 1, totalPages: 1, totalResults: 0, results: [] }
        const list = await callNp(`/NitroPlay/Search?query=${encodeURIComponent(q)}`)
        const results = (list || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }
      if (pathPart === 'watchlist' || pathPart.indexOf('discover/watchlist') === 0) {
        const list = await callNp('/NitroPlay/Watchlist')
        const results = (list || []).map(toSeerrItem).filter(Boolean)
        return { page: 1, totalPages: 1, totalResults: results.length, results }
      }

      const detailMatch = pathPart.match(/^(movie|tv)\/(\d+)$/)
      if (detailMatch && method === 'GET') {
        const detail = await callNp(`/NitroPlay/Catalog/${detailMatch[1]}/${detailMatch[2]}`)
        const base = toSeerrItem(detail.media)
        return {
          ...base,
          tagline: detail.tagline || '',
          status: detail.status || '',
          runtime: detail.media.runtimeMinutes || 0,
          numberOfSeasons: detail.numberOfSeasons || 0,
          numberOfEpisodes: detail.numberOfEpisodes || 0,
          genres: (detail.media.genres || []).map((name, i) => ({ id: i + 1, name })),
          credits: {
            cast: (detail.cast || []).map((c) => ({
              id: c.id,
              name: c.name,
              character: c.character || '',
              profilePath: stripBase(c.profileUrl),
            })),
            crew: [],
          },
          seasons: (detail.seasons || []).map((s) => ({
            id: s.seasonNumber,
            seasonNumber: s.seasonNumber,
            name: s.name,
            episodeCount: s.episodeCount,
            posterPath: stripBase(s.posterUrl),
            airDate: s.airDate || '',
          })),
        }
      }

      if (pathPart === 'request' && method === 'GET') {
        const list = await callNp('/NitroPlay/Requests?status=all&limit=60')
        const results = (list || []).map((r) => toSeerrRequest(r))
        return {
          pageInfo: { pages: 1, pageSize: results.length || 20, results: results.length, page: 1 },
          results,
        }
      }

      if (pathPart === 'request' && method === 'POST') {
        const payload = options.body || {}
        const created = await callNp('/NitroPlay/Requests', 'POST', {
          tmdbId: payload.mediaId || payload.tmdbId,
          mediaType: payload.mediaType || 'movie',
          seasons: Array.isArray(payload.seasons) ? payload.seasons : undefined,
        })
        cachedDiscover = null
        return toSeerrRequest(created)
      }

      if (pathPart === 'settings/discover') {
        return [
          { id: 1, type: 1, enabled: true, title: 'Em Alta na NitroPlay' },
          { id: 2, type: 2, enabled: true, title: 'Filmes Populares' },
          { id: 3, type: 3, enabled: true, title: 'Próximos Filmes' },
          { id: 4, type: 4, enabled: true, title: 'Séries Populares' },
        ]
      }

      return { page: 1, totalPages: 0, totalResults: 0, results: [] }
    },
  }
}
