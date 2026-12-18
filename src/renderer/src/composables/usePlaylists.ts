import { ref, type Ref } from 'vue'
import { createPlaylist, deletePlaylist, fetchPlaylists, renamePlaylist } from '../api/client'
import type { Playlist } from '../api/types'

const playlists = ref<Playlist[]>([])
const isLoading = ref(false)
const errorMessage = ref('')

export interface UsePlaylistsReturn {
  playlists: Ref<Playlist[]>
  isLoading: Ref<boolean>
  errorMessage: Ref<string>
  loadPlaylists: () => Promise<void>
  addPlaylist: (name: string) => Promise<Playlist>
  updatePlaylistName: (id: number, name: string) => Promise<Playlist>
  removePlaylist: (id: number) => Promise<void>
}

export function usePlaylists(): UsePlaylistsReturn {
  async function loadPlaylists(): Promise<void> {
    isLoading.value = true
    errorMessage.value = ''
    try {
      playlists.value = await fetchPlaylists()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '加载歌单失败'
    } finally {
      isLoading.value = false
    }
  }

  async function addPlaylist(name: string): Promise<Playlist> {
    const created = await createPlaylist(name.trim())
    playlists.value = [...playlists.value, created]
    return created
  }

  async function updatePlaylistName(id: number, name: string): Promise<Playlist> {
    const updated = await renamePlaylist(id, name.trim())
    playlists.value = playlists.value.map((item) => (item.id === id ? updated : item))
    return updated
  }

  async function removePlaylist(id: number): Promise<void> {
    await deletePlaylist(id)
    playlists.value = playlists.value.filter((item) => item.id !== id)
  }

  return {
    playlists,
    isLoading,
    errorMessage,
    loadPlaylists,
    addPlaylist,
    updatePlaylistName,
    removePlaylist
  }
}
