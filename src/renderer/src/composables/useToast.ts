import { ref, type Ref } from 'vue'

export interface ToastItem {
  id: number
  message: string
  type: 'info' | 'success' | 'error'
}

const toasts = ref<ToastItem[]>([])
let nextId = 1

export interface UseToastReturn {
  toasts: Ref<ToastItem[]>
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void
}

export function useToast(): UseToastReturn {
  function showToast(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
    const id = nextId++
    toasts.value = [...toasts.value, { id, message, type }]
    setTimeout(() => {
      toasts.value = toasts.value.filter((item) => item.id !== id)
    }, 2600)
  }

  return {
    toasts,
    showToast
  }
}
