import { createRouter, createWebHistory } from 'vue-router'
import { BoardView } from './views.js'
import { PlayView } from './play.js'
import { AdminView } from './admin/index.js'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', component: BoardView },
    { path: '/p/:pageId', component: BoardView },
    { path: '/play', component: PlayView },
    { path: '/admin/:section?', component: AdminView },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})
