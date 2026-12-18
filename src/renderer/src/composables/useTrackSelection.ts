import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { Track } from '../api/types'

export interface UseTrackSelectionReturn {
  selectedHashes: Ref<Set<string>>
  selectedCount: ComputedRef<number>
  selectedTracks: ComputedRef<Track[]>
  isAllSelected: ComputedRef<boolean>
  isSelected: (hash: string) => boolean
  clearSelection: () => void
  toggleOne: (hash: string, index: number, shiftKey?: boolean) => void
  toggleSelectAll: () => void
  resolveContextTargets: (track: Track) => Track[]
}

export function useTrackSelection(
  visibleTracks: Ref<Track[]> | ComputedRef<Track[]>
): UseTrackSelectionReturn {
  const selectedHashes = ref<Set<string>>(new Set())
  const anchorIndex = ref<number | null>(null)

  const selectedCount = computed(() => selectedHashes.value.size)

  const selectedTracks = computed(() => {
    if (selectedHashes.value.size === 0) return []
    return visibleTracks.value.filter((track) => selectedHashes.value.has(track.hash))
  })

  const isAllSelected = computed(() => {
    const list = visibleTracks.value
    if (list.length === 0) return false
    return list.every((track) => selectedHashes.value.has(track.hash))
  })

  function isSelected(hash: string): boolean {
    return selectedHashes.value.has(hash)
  }

  function clearSelection(): void {
    if (selectedHashes.value.size > 0) {
      selectedHashes.value = new Set()
    }
    anchorIndex.value = null
  }

  function toggleOne(hash: string, index: number, shiftKey = false): void {
    const list = visibleTracks.value
    if (shiftKey && anchorIndex.value !== null) {
      const start = Math.min(anchorIndex.value, index)
      const end = Math.max(anchorIndex.value, index)
      const next = new Set(selectedHashes.value)
      const shouldSelect = !selectedHashes.value.has(hash)
      for (let i = start; i <= end; i += 1) {
        const item = list[i]
        if (!item) continue
        if (shouldSelect) {
          next.add(item.hash)
        } else {
          next.delete(item.hash)
        }
      }
      selectedHashes.value = next
      anchorIndex.value = index
      return
    }

    const next = new Set(selectedHashes.value)
    if (next.has(hash)) {
      next.delete(hash)
    } else {
      next.add(hash)
    }
    selectedHashes.value = next
    anchorIndex.value = index
  }

  function toggleSelectAll(): void {
    const list = visibleTracks.value
    if (list.length === 0) return
    if (isAllSelected.value) {
      selectedHashes.value = new Set()
    } else {
      selectedHashes.value = new Set(list.map((track) => track.hash))
    }
    anchorIndex.value = null
  }

  function resolveContextTargets(track: Track): Track[] {
    if (selectedHashes.value.has(track.hash) && selectedHashes.value.size > 1) {
      return selectedTracks.value
    }
    return [track]
  }

  watch(visibleTracks, (list) => {
    if (selectedHashes.value.size === 0) return
    const valid = new Set(list.map((item) => item.hash))
    const pruned = new Set<string>()
    for (const hash of selectedHashes.value) {
      if (valid.has(hash)) {
        pruned.add(hash)
      }
    }
    if (pruned.size !== selectedHashes.value.size) {
      selectedHashes.value = pruned
    }
  })

  return {
    selectedHashes,
    selectedCount,
    selectedTracks,
    isAllSelected,
    isSelected,
    clearSelection,
    toggleOne,
    toggleSelectAll,
    resolveContextTargets
  }
}
