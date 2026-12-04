import Vue from 'vue'
import App from './App.vue'
import router from './router'
import store from './store'
import { endSession } from './sessionGuard'

Vue.config.productionTip = false

// Global Logout Mixin
// Ambos cierran la sesión por completo (servidor, localStorage y memoria de la
// app). logout() devuelve a los usuarios de oficina a la pantalla de su oficina.
Vue.mixin({
  methods: {
    logout() {
      const target = endSession(this.$store)
      this.$router.push(target).catch(() => {})
    },
    logout2() {
      endSession(this.$store)
      this.$router.push('/login').catch(() => {})
    },
  }
})

new Vue({
  router,
  store,
  render: h => h(App)
}).$mount('#app')
