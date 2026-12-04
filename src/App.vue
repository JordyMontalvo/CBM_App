<template>
  <div id="app">
    <router-view/>
  </div>
</template>

<script>
import {
  currentSession,
  writeLastActivity,
  readLastActivity,
  isIdleExpired,
  pingSession,
  installInvalidSessionInterceptor,
  endSession,
} from '@/sessionGuard'

const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'scroll', 'wheel', 'touchstart']
const ACTIVITY_WRITE_EVERY_MS = 5 * 1000     // registrar actividad como máximo cada 5 s
const SERVER_TOUCH_EVERY_MS   = 4 * 60 * 1000 // mantener viva la sesión en el servidor mientras hay actividad
const RETURN_CHECK_EVERY_MS   = 15 * 1000    // validar en el servidor al volver, como máximo cada 15 s
const IDLE_CHECK_EVERY_MS     = 20 * 1000    // revisión periódica con la pestaña abierta

export default {
  data() {
    return {
      idleInterval: null,
      lastActivityWrite: 0,
      lastServerTouch: 0,
      lastReturnCheck: 0,
      expiring: false,
    }
  },
  created() {
    console.log('App! ...')
    this.$store.commit('SET_SESSION', localStorage.getItem('session'))
    this.$store.commit('SET_OFFICE_ID', {
      office_id: localStorage.getItem('office_id'),
      path:      localStorage.getItem('path')
    })
  },
  mounted() {
    this.setupInactivityLogout()
  },
  watch: {
    // Al iniciar sesión (sin recargar la página) el contador arranca desde ese momento
    '$store.state.session'(session) {
      if (session && readLastActivity(session) == null) writeLastActivity(session)
    },
  },
  beforeDestroy() {
    this.clearInactivityLogout()
  },
  methods: {
    // Cierre automático de sesión: 15 min sin actividad, regreso a la pestaña tras
    // 15 min fuera y sesiones que el servidor ya no reconoce (ver src/sessionGuard.js).
    setupInactivityLogout() {
      this.onActivity   = this.onActivity.bind(this)
      this.onReturn     = this.onReturn.bind(this)
      this.onVisibility = this.onVisibility.bind(this)
      this.onStorage    = this.onStorage.bind(this)

      ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, this.onActivity, { passive: true }))
      document.addEventListener('visibilitychange', this.onVisibility)
      window.addEventListener('focus', this.onReturn)
      window.addEventListener('pageshow', this.onReturn)
      window.addEventListener('storage', this.onStorage)
      installInvalidSessionInterceptor(() => this.expireSession('closed'))

      this.idleInterval = setInterval(() => {
        const s = currentSession(this.$store)
        if (s && isIdleExpired(s)) this.expireSession('idle')
      }, IDLE_CHECK_EVERY_MS)

      const session = currentSession(this.$store)
      if (session && readLastActivity(session) == null) writeLastActivity(session)
      // Si ya venció mientras la app estaba cerrada, se cierra antes de usarla
      if (session && isIdleExpired(session)) this.expireSession('idle')
    },
    clearInactivityLogout() {
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, this.onActivity))
      document.removeEventListener('visibilitychange', this.onVisibility)
      window.removeEventListener('focus', this.onReturn)
      window.removeEventListener('pageshow', this.onReturn)
      window.removeEventListener('storage', this.onStorage)
      if (this.idleInterval) clearInterval(this.idleInterval)
    },
    onActivity() {
      const session = currentSession(this.$store)
      if (!session || this.expiring) return
      // Primero se mira cuánto tiempo pasó: el primer toque al volver no reinicia el contador
      if (isIdleExpired(session)) {
        this.expireSession('idle')
        return
      }
      const now = Date.now()
      if (now - this.lastActivityWrite > ACTIVITY_WRITE_EVERY_MS) {
        this.lastActivityWrite = now
        writeLastActivity(session, now)
      }
      // Mientras el socio está activo, el servidor también debe saberlo
      if (now - this.lastServerTouch > SERVER_TOUCH_EVERY_MS) {
        this.lastServerTouch = now
        this.checkWithServer(session)
      }
    },
    onVisibility() {
      if (document.visibilityState === 'visible') this.onReturn()
    },
    onReturn() {
      const session = currentSession(this.$store)
      if (!session || this.expiring) return
      if (isIdleExpired(session)) {
        this.expireSession('idle')
        return
      }
      const now = Date.now()
      if (now - this.lastReturnCheck > RETURN_CHECK_EVERY_MS) {
        this.lastReturnCheck = now
        this.checkWithServer(session)
      }
    },
    onStorage(e) {
      // Se cerró la sesión en otra pestaña: esta también sale
      if ((e.key === 'session' || e.key === null) && !localStorage.getItem('session') && this.$store.state.session) {
        const target = endSession(this.$store)
        if (!this.isPublicRoute()) this.goTo(target)
      }
    },
    async checkWithServer(session) {
      try {
        const valid = await pingSession(session)
        if (!valid) this.expireSession('closed')
      } catch (e) {
        // Sin conexión: se vuelve a intentar en la próxima actividad o regreso
      }
    },
    // Rutas que no exigen sesión (login, registro, recuperar clave…)
    isPublicRoute() {
      return !this.$route.matched.some((r) => r.meta && r.meta.requiresAuth)
    },
    goTo(target) {
      if (this.$route.fullPath !== target) this.$router.push(target).catch(() => {})
    },
    expireSession(reason) {
      if (this.expiring) return
      if (!currentSession(this.$store)) return
      this.expiring = true
      console.log('App: cierre automático de sesión:', reason)

      const target = endSession(this.$store)

      if (!this.isPublicRoute()) {
        alert(
          reason === 'idle'
            ? 'Tu sesión se cerró por inactividad. Por favor, vuelve a iniciar sesión.'
            : 'Tu sesión ha finalizado. Por favor, vuelve a iniciar sesión.'
        )
        this.goTo(target)
      }
      this.expiring = false
    },
  },
};
</script>

<style lang="stylus">

  @import 'assets/style/reset.styl'
  @import 'assets/style/vars.styl'

  @import url('https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,300;0,400;0,600;0,700;0,800;1,300;1,400;1,600;1,700;1,800&display=swap')

  #app
    font-family 'Open Sans', sans-serif
    // color c-gray
    // color c-main-red
    // color c-main-light-green
    color c-main-purple

  @import 'assets/style/elements/inputs.styl'
  @import 'assets/style/elements/icons.styl'
  @import 'assets/style/elements/buttons.styl'
  @import 'assets/style/elements/images.styl'
  @import 'assets/style/elements/texts.styl'

  @import 'assets/style/auth.styl'
  @import 'assets/style/app.styl'

</style>
