import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import LibraryView from '../views/LibraryView.vue'
import CdPlayerView from '../views/CdPlayerView.vue'
import UploadView from '../views/UploadView.vue'
import SettingsView from '../views/SettingsView.vue'
import PlaylistView from '../views/PlaylistView.vue'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/library'
  },
  {
    path: '/library',
    name: 'library',
    component: LibraryView
  },
  {
    path: '/cd',
    name: 'cd',
    component: CdPlayerView
  },
  {
    path: '/upload',
    name: 'upload',
    component: UploadView
  },
  {
    path: '/settings',
    name: 'settings',
    component: SettingsView
  },
  {
    path: '/playlist/:id',
    name: 'playlist',
    component: PlaylistView
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router
