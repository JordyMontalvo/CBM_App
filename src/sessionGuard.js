// Cierre automático de sesión del socio (inactividad, regreso a la pestaña y
// sesiones que el servidor ya no reconoce). Basado en el de SIFRAH.
//
// La última actividad se guarda con su hora en localStorage, compartida entre
// pestañas. Al volver a CBM (otra pestaña, otra app, celular bloqueado) se
// compara primero el tiempo transcurrido y recién después se cuenta la
// interacción: así el primer toque al volver no reinicia el contador.
import axios from 'axios'

export const IDLE_TIMEOUT_MS = 15 * 60 * 1000 // 15 minutos sin actividad o fuera de la pestaña
const ACTIVITY_KEY = 'cbm_last_activity'

// Identifica la sesión sin guardar el token completo una segunda vez
function fingerprint(session) {
  return String(session || '').slice(-12)
}

export function currentSession(store) {
  return (store && store.state && store.state.session) || localStorage.getItem('session') || null
}

export function readLastActivity(session) {
  try {
    const rec = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || 'null')
    if (!rec || rec.s !== fingerprint(session)) return null
    const t = Number(rec.t)
    return Number.isFinite(t) ? t : null
  } catch (e) {
    return null
  }
}

export function writeLastActivity(session, t = Date.now()) {
  try {
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify({ s: fingerprint(session), t }))
  } catch (e) {
    // sin almacenamiento disponible: el servidor sigue aplicando el límite
  }
}

export function clearLastActivity() {
  try { localStorage.removeItem(ACTIVITY_KEY) } catch (e) {}
}

/** true si la sesión lleva más de 15 min sin actividad (en esta o en otra pestaña). */
export function isIdleExpired(session, now = Date.now()) {
  const last = readLastActivity(session)
  if (last == null) return false // sesión nueva o sin registro: se registra en ese momento
  return now - last > IDLE_TIMEOUT_MS
}

/** Consulta al servidor si la sesión sigue siendo válida. */
export async function pingSession(session) {
  const { data } = await axios.get('/app/session-ping', { params: { session } })
  return !(data && data.error && data.msg === 'invalid session')
}

/**
 * Cierra la sesión del socio de forma completa y devuelve a dónde ir:
 * - borra la sesión en el servidor (si falla, igual vence sola a los 15 min),
 * - borra el token y los datos del socio de localStorage y de la memoria de la app,
 * - los usuarios de oficina vuelven a la pantalla de ingreso de su oficina.
 */
export function endSession(store) {
  const session = currentSession(store)

  const isOffice  = localStorage.getItem('office') === 'true'
  const office_id = localStorage.getItem('office_id')
  const path      = localStorage.getItem('path')
  const target    = isOffice && office_id ? `/login/${office_id}?path=${path || ''}` : '/login'

  if (session) axios.post('/auxi/logout', { session }).catch(() => {})

  localStorage.removeItem('session')
  localStorage.removeItem('office_id')
  clearLastActivity()
  if (store) store.commit('CLEAR_SESSION')

  return target
}

let interceptorInstalled = false

/** Cualquier respuesta "invalid session" de la API cierra la sesión en el navegador. */
export function installInvalidSessionInterceptor(onInvalid) {
  if (interceptorInstalled) return
  interceptorInstalled = true
  axios.interceptors.response.use((response) => {
    const data = response && response.data
    if (data && data.error === true && data.msg === 'invalid session' && localStorage.getItem('session')) {
      onInvalid()
    }
    return response
  })
}
