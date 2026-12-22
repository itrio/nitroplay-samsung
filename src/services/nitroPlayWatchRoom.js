// Collective Watch Session prompt for Samsung Smart TV (Tizen) & LG webOS.
// Prompts once per login session on Home arrival ("Quem está assistindo agora?"),
// fully controllable via TV remote D-Pad (Left/Right/Up/Down/Enter/Back), skippable with 1 click.

import { getApiKey, getDeviceInfo, getServerUrl, getUserId } from './jellyfinApi.js'

let promptedForKey = ''
let activeOverlayEl = null

async function npFetch(path, method = 'GET', bodyObj = null) {
  const base = String(getServerUrl() || '').replace(/\/+$/, '')
  const token = getApiKey()
  if (!base || !token) return null
  const dev = getDeviceInfo()
  const headers = {
    Accept: 'application/json; profile="CamelCase"',
    'Content-Type': 'application/json',
    Authorization: `MediaBrowser Client="${dev.appName}", Device="${dev.deviceName}", DeviceId="${dev.deviceId}", Version="${dev.appVersion}", Token="${token}"`,
  }
  const resp = await fetch(`${base}${path}`, {
    method,
    headers,
    body: bodyObj ? JSON.stringify(bodyObj) : undefined,
  })
  if (!resp.ok || resp.status === 204) return null
  const txt = await resp.text()
  return txt ? JSON.parse(txt) : null
}

function removeOverlay(cleanupKeyHandler) {
  if (cleanupKeyHandler) {
    window.removeEventListener('keydown', cleanupKeyHandler, true)
  }
  if (activeOverlayEl && activeOverlayEl.parentNode) {
    activeOverlayEl.parentNode.removeChild(activeOverlayEl)
  }
  activeOverlayEl = null
}

function openTvOverlay(room, friends, onSubmit) {
  if (typeof document === 'undefined' || !document.body) return
  if (activeOverlayEl) return

  const selected = new Set((room && room.companionUserIds) || [])
  const presets = ['TV da Sala', 'TV do Quarto', 'Sala de TV']
  let customLocation = null
  let currentLoc = (room && room.locationLabel) || 'Samsung Smart TV'

  const overlay = document.createElement('div')
  overlay.id = 'nitroplay-watchroom-overlay'
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:rgba(5,12,26,0.88);display:flex;align-items:center;justify-content:center;font-family:Roboto,Arial,sans-serif;color:#f3f6fb;'

  const card = document.createElement('div')
  card.style.cssText =
    'width:960px;max-width:90vw;background:linear-gradient(155deg,#0d2042,#081326);border:3px solid #ff9b26;border-radius:24px;padding:38px 44px;box-shadow:0 24px 70px rgba(0,0,0,0.8);'
  overlay.appendChild(card)
  document.body.appendChild(overlay)
  activeOverlayEl = overlay

  // Focusable items ordered linearly for clean TV remote navigation
  let focusIndex = 0
  let buttons = []

  function render() {
    card.innerHTML = ''
    buttons = []

    const title = document.createElement('div')
    title.style.cssText = 'font-size:36px;font-weight:800;color:#fff;margin-bottom:8px;'
    title.textContent = '🍿 Quem está assistindo agora?'
    card.appendChild(title)

    const subtitle = document.createElement('div')
    subtitle.style.cssText = 'font-size:21px;color:#9ab6d6;margin-bottom:24px;'
    subtitle.textContent =
      'Sessão Coletiva NitroPlay — tudo que assistirem nesta TV entra automaticamente no diário de todos.'
    card.appendChild(subtitle)

    // Location row
    const locBox = document.createElement('div')
    locBox.style.cssText =
      'background:rgba(60,153,212,0.14);border:1px solid rgba(60,153,212,0.35);border-radius:14px;padding:14px 20px;margin-bottom:24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;'
    const locLabel = document.createElement('div')
    locLabel.style.cssText = 'font-size:22px;font-weight:700;color:#8fd3ff;'
    locLabel.textContent = `📍 Local automático: ${customLocation || currentLoc}`
    locBox.appendChild(locLabel)

    const locBtns = document.createElement('div')
    locBtns.style.cssText = 'display:flex;gap:10px;'
    presets.forEach((p) => {
      const b = document.createElement('button')
      const active = (customLocation || currentLoc) === p
      b.textContent = p
      b.dataset.role = 'preset'
      b.style.cssText = `font-size:18px;font-weight:700;padding:8px 16px;border-radius:10px;border:2px solid transparent;cursor:pointer;background:${active ? '#3c99d4' : '#163059'};color:${active ? '#0b1b36' : '#fff'};`
      b.onclick = () => {
        customLocation = p
        render()
      }
      locBtns.appendChild(b)
      buttons.push(b)
    })
    locBox.appendChild(locBtns)
    card.appendChild(locBox)

    // Friends multi-select
    const fLabel = document.createElement('div')
    fLabel.style.cssText = 'font-size:22px;font-weight:700;color:#ffba52;margin-bottom:14px;'
    fLabel.textContent = 'Selecione quem está com você:'
    card.appendChild(fLabel)

    const fGrid = document.createElement('div')
    fGrid.style.cssText = 'display:flex;flex-wrap:wrap;gap:14px;margin-bottom:32px;'
    friends.forEach((f) => {
      const isOn = selected.has(f.id)
      const b = document.createElement('button')
      b.textContent = isOn ? `✓ ${f.name}` : f.name
      b.style.cssText = `font-size:24px;font-weight:700;padding:14px 24px;border-radius:14px;border:3px solid ${isOn ? '#ff9b26' : 'rgba(255,255,255,0.2)'};cursor:pointer;background:${isOn ? '#ff9b26' : '#142a4f'};color:${isOn ? '#0b1b36' : '#fff'};`
      b.onclick = () => {
        if (selected.has(f.id)) selected.delete(f.id)
        else selected.add(f.id)
        render()
      }
      fGrid.appendChild(b)
      buttons.push(b)
    })
    card.appendChild(fGrid)

    // Action buttons
    const actions = document.createElement('div')
    actions.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:18px;'

    const skipBtn = document.createElement('button')
    skipBtn.textContent = 'Só eu (Pular)'
    skipBtn.style.cssText =
      'font-size:24px;font-weight:700;padding:16px 32px;border-radius:14px;border:2px solid rgba(255,255,255,0.35);background:transparent;color:#d8e6f8;cursor:pointer;'
    skipBtn.onclick = () => {
      removeOverlay(onKeyDown)
      onSubmit([], customLocation)
    }
    actions.appendChild(skipBtn)
    buttons.push(skipBtn)

    const confirmBtn = document.createElement('button')
    confirmBtn.textContent =
      selected.size > 0
        ? `Assistir juntos (${selected.size + 1} pessoas)`
        : 'Continuar sozinho'
    confirmBtn.style.cssText = `font-size:24px;font-weight:800;padding:16px 36px;border-radius:14px;border:3px solid transparent;background:${selected.size > 0 ? '#2ee58d' : '#ff9b26'};color:#0b1b36;cursor:pointer;`
    confirmBtn.onclick = () => {
      removeOverlay(onKeyDown)
      onSubmit(Array.from(selected), customLocation)
    }
    actions.appendChild(confirmBtn)
    buttons.push(confirmBtn)

    card.appendChild(actions)

    if (focusIndex >= buttons.length) focusIndex = buttons.length - 1
    if (focusIndex < 0) focusIndex = 0
    updateFocusRing()
  }

  function updateFocusRing() {
    buttons.forEach((b, idx) => {
      b.style.outline = idx === focusIndex ? '4px solid #ffffff' : 'none'
      b.style.transform = idx === focusIndex ? 'scale(1.06)' : 'scale(1)'
    })
  }

  function onKeyDown(e) {
    const code = e.keyCode
    // Back / Escape / Tizen Return (10009) / webOS Back (461)
    if (code === 27 || code === 8 || code === 461 || code === 10009) {
      e.preventDefault()
      e.stopPropagation()
      removeOverlay(onKeyDown)
      onSubmit([], customLocation)
      return
    }
    if (code === 37 || code === 38) {
      e.preventDefault()
      e.stopPropagation()
      focusIndex = (focusIndex - 1 + buttons.length) % buttons.length
      updateFocusRing()
      return
    }
    if (code === 39 || code === 40) {
      e.preventDefault()
      e.stopPropagation()
      focusIndex = (focusIndex + 1) % buttons.length
      updateFocusRing()
      return
    }
    if (code === 13) {
      e.preventDefault()
      e.stopPropagation()
      if (buttons[focusIndex]) buttons[focusIndex].click()
    }
  }

  // Default focus on "Só eu (Pular)" or first friend for 1-click speed
  render()
  focusIndex = Math.max(0, presets.length)
  updateFocusRing()
  window.addEventListener('keydown', onKeyDown, true)
}

export async function promptWatchRoomOnSessionStart() {
  try {
    const uid = String(getUserId() || '').replace(/-/g, '').toLowerCase()
    const base = String(getServerUrl() || '')
    if (!uid || !base) return
    const key = `${base}|${uid}`
    if (promptedForKey === key) return
    promptedForKey = key

    const dev = getDeviceInfo()
    const [room, users] = await Promise.all([
      npFetch(
        `/NitroPlay/WatchRoom?deviceId=${encodeURIComponent(dev.deviceId || '')}&deviceName=${encodeURIComponent(dev.deviceName || '')}&clientName=${encodeURIComponent(dev.appName || '')}`,
      ),
      npFetch('/NitroPlay/Users'),
    ])

    const friends = (users || []).filter(
      (u) => String(u.id || '').replace(/-/g, '').toLowerCase() !== uid,
    )
    if (friends.length === 0) return

    openTvOverlay(room, friends, (companionIds, customLocationName) => {
      npFetch('/NitroPlay/WatchRoom', 'PUT', {
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        clientName: dev.appName,
        customLocationName: customLocationName || null,
        companionUserIds: companionIds,
      }).catch(() => {})
    })
  } catch (e) {
    // non-fatal if server unavailable
    void e
  }
}
