import { ref, onMounted } from 'vue'

export type Theme = 'dark' | 'light'

const STORAGE_KEY = 'gitgraph-theme'
const theme = ref<Theme>('dark')

function applyTheme(next: Theme) {
  theme.value = next
  const root = document.documentElement
  if (next === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // ignore storage errors in restricted environments
  }
}

export function useTheme() {
  onMounted(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as Theme | null
      if (saved === 'light' || saved === 'dark') {
        applyTheme(saved)
        return
      }
    } catch {
      // ignore
    }
    applyTheme('dark')
  })

  function toggleTheme() {
    applyTheme(theme.value === 'dark' ? 'light' : 'dark')
  }

  return {
    theme,
    toggleTheme,
    setTheme: applyTheme,
  }
}
