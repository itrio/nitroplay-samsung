// Collective Watch Session prompt for Samsung Smart TV (Tizen) & LG webOS.
// Prompts at most once per app session when enabled, never asks for watch location
// (inferred automatically from the TV device), and supports disabling automatic startup prompts.

import { getApiKey, getDeviceInfo, getServerUrl, getUserId } from './jellyfinApi.js'

const ASK_ON_START_KEY = 'nitroplay_ask_watchroom_on_start'
let promptedForKey = ''
let activeOverlayEl = null

export function getAskWatchRoomOnStart() {
  try {
    return window.localStorage.getItem(ASK_ON_START_KEY) !== '0'
  } catch {
    return true
  }
}

export function setAskWatchRoomOnStart(enabled) {
  try {
    window.localStorage.setItem(ASK_ON_START_KEY, enabled ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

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

function openTvOverlay(room, friends, openedAutomatically, onSubmit) {
  if (typeof document === 'undefined' || !document.body) return
  if (activeOverlayEl) return

  const selected = new Set((room && room.companionUserIds) || [])

  const overlay = document.createElement('div')
  overlay.id = 'nitroplay-watchroom-overlay'
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;font-family:Roboto,Arial,sans-serif;color:#f3f4f6;'

  const card = document.createElement('div')
  card.style.cssText =
    'width:820px;max-width:88vw;background:#1c1d22;border:1px solid rgba(255,255,255,0.12);border-radius:24px;padding:34px 40px;box-shadow:0 24px 64px rgba(0,0,0,0.75);'
  overlay.appendChild(card)
  document.body.appendChild(overlay)
  activeOverlayEl = overlay

  let focusIndex = 0
  let buttons = []

  function render() {
    card.innerHTML = ''
    buttons = []

    const title = document.createElement('div')
    title.style.cssText = 'font-size:32px;font-weight:700;color:#fff;margin-bottom:8px;'
    title.textContent = 'Quem está assistindo?'
    card.appendChild(title)

    const subtitle = document.createElement('div')
    subtitle.style.cssText = 'font-size:19px;color:#a1a7b3;margin-bottom:26px;'
    subtitle.textContent =
      'O que vocês assistirem entra automaticamente no diário de todos os marcados.'
    card.appendChild(subtitle)

    const fGrid = document.createElement('div')
    fGrid.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;margin-bottom:30px;'
    friends.forEach((f) => {
      const isOn = selected.has(f.id)
      const b = document.createElement('button')
      b.textContent = isOn ? `✓ ${f.name}` : f.name
      b.style.cssText = `font-size:22px;font-weight:600;padding:12px 22px;border-radius:12px;border:2px solid ${isOn ? '#ffffff' : 'rgba(255,255,255,0.18)'};cursor:pointer;background:${isOn ? '#ffffff' : '#2a2c34'};color:${isOn ? '#111216' : '#f3f4f6'};`
      b.onclick = () => {
        if (selected.has(f.id)) selected.delete(f.id)
        else selected.add(f.id)
        render()
      }
      fGrid.appendChild(b)
      buttons.push(b)
    })
    card.appendChild(fGrid)

    const actions = document.createElement('div')
    actions.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;'

    const leftActions = document.createElement('div')
    leftActions.style.cssText = 'display:flex;gap:12px;align-items:center;'

    const skipBtn = document.createElement('button')
    skipBtn.textContent = 'Só eu'
    skipBtn.style.cssText =
      'font-size:21px;font-weight:600;padding:13px 26px;border-radius:12px;border:1px solid rgba(255,255,255,0.28);background:transparent;color:#e5e7eb;cursor:pointer;'
    skipBtn.onclick = () => {
      removeOverlay(onKeyDown)
      onSubmit([])
    }
    leftActions.appendChild(skipBtn)
    buttons.push(skipBtn)

    if (openedAutomatically) {
      const muteBtn = document.createElement('button')
      muteBtn.textContent = 'Não perguntar ao abrir'
      muteBtn.style.cssText =
        'font-size:19px;font-weight:500;padding:13px 20px;border-radius:12px;border:1px solid transparent;background:transparent;color:#9ca3af;cursor:pointer;'
      muteBtn.onclick = () => {
        setAskWatchRoomOnStart(false)
        removeOverlay(onKeyDown)
        onSubmit([])
      }
      leftActions.appendChild(muteBtn)
      buttons.push(muteBtn)
    }

    actions.appendChild(leftActions)

    const confirmBtn = document.createElement('button')
    confirmBtn.textContent =
      selected.size > 0
        ? `Confirmar (${selected.size + 1})`
        : 'Continuar'
    confirmBtn.style.cssText =
      'font-size:21px;font-weight:700;padding:13px 30px;border-radius:12px;border:2px solid transparent;background:#ffffff;color:#111216;cursor:pointer;'
    confirmBtn.onclick = () => {
      removeOverlay(onKeyDown)
      onSubmit(Array.from(selected))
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
      b.style.outline = idx === focusIndex ? '3px solid #ffffff' : 'none'
      b.style.outlineOffset = idx === focusIndex ? '3px' : '0'
      b.style.transform = idx === focusIndex ? 'scale(1.04)' : 'scale(1)'
    })
  }

  function onKeyDown(e) {
    const code = e.keyCode
    // Back / Escape / Tizen Return (10009) / webOS Back (461)
    if (code === 27 || code === 8 || code === 461 || code === 10009) {
      e.preventDefault()
      e.stopPropagation()
      removeOverlay(onKeyDown)
      onSubmit([])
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

  render()
  focusIndex = 0
  updateFocusRing()
  window.addEventListener('keydown', onKeyDown, true)
}

async function openWatchRoomInternal(openedAutomatically) {
  const uid = String(getUserId() || '').replace(/-/g, '').toLowerCase()
  const base = String(getServerUrl() || '')
  if (!uid || !base) return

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

  openTvOverlay(room, friends, openedAutomatically, (companionIds) => {
    // Location is resolved automatically by the server from the TV device
    npFetch('/NitroPlay/WatchRoom', 'PUT', {
      deviceId: dev.deviceId,
      deviceName: dev.deviceName,
      clientName: dev.appName,
      customLocationName: null,
      companionUserIds: companionIds,
    }).catch(() => {})
  })
}

export async function openWatchRoomManual() {
  try {
    await openWatchRoomInternal(false)
  } catch (e) {
    void e
  }
}

export async function promptWatchRoomOnSessionStart() {
  try {
    if (!getAskWatchRoomOnStart()) return
    const uid = String(getUserId() || '').replace(/-/g, '').toLowerCase()
    const base = String(getServerUrl() || '')
    if (!uid || !base) return
    const key = `${base}|${uid}`
    if (promptedForKey === key) return
    try {
      const sessionKey = `nitroplay_watchroom_prompted_${uid}`
      if (window.sessionStorage.getItem(sessionKey)) {
        promptedForKey = key
        return
      }
      window.sessionStorage.setItem(sessionKey, '1')
    } catch {
      // ignore sessionStorage limitations
    }
    promptedForKey = key

    await openWatchRoomInternal(true)
  } catch (e) {
    // non-fatal if server unavailable
    void e
  }
}
