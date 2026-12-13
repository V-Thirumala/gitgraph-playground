<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'

export interface TourStep {
  targetId: string
  title: string
  description: string
}

const props = defineProps<{
  open: boolean
  steps: TourStep[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const currentIndex = ref(0)
const rect = ref<{ top: number; left: number; width: number; height: number } | null>(null)

const currentStep = computed(() => props.steps[currentIndex.value])

function updateRect() {
  if (!props.open || !currentStep.value) {
    rect.value = null
    return
  }
  const el = document.querySelector(`[data-tour="${currentStep.value.targetId}"]`)
  if (!el) {
    rect.value = null
    return
  }
  const r = el.getBoundingClientRect()
  const top = Math.max(4, r.top - 4)
  const left = Math.max(4, r.left - 4)
  const right = Math.min(window.innerWidth - 4, r.right + 4)
  const bottom = Math.min(window.innerHeight - 4, r.bottom + 4)
  rect.value = {
    top,
    left,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  }
}

const cardStyle = computed(() => {
  if (!rect.value) {
    return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
  }
  const pad = 12
  const cardWidth = 300
  const vw = window.innerWidth
  const vh = window.innerHeight

  let top = rect.value.top + rect.value.height + pad
  if (top + 160 > vh) {
    top = Math.max(pad, rect.value.top - 165)
  }

  let left = Math.max(pad, rect.value.left + 12)
  if (left + cardWidth > vw - pad) {
    left = Math.max(pad, vw - cardWidth - pad)
  }

  return {
    top: `${top}px`,
    left: `${left}px`,
    width: `${cardWidth}px`,
  }
})

function next() {
  if (currentIndex.value < props.steps.length - 1) {
    currentIndex.value += 1
  } else {
    emit('close')
  }
}

function prev() {
  if (currentIndex.value > 0) {
    currentIndex.value -= 1
  }
}

watch(
  () => [props.open, currentIndex.value],
  async () => {
    if (props.open && currentIndex.value >= props.steps.length) {
      currentIndex.value = 0
    }
    await nextTick()
    updateRect()
  },
)

watch(
  () => props.open,
  (val) => {
    if (val) currentIndex.value = 0
  },
)

onMounted(() => {
  window.addEventListener('resize', updateRect)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateRect)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open && currentStep" class="fixed inset-0 z-50 pointer-events-auto">
      <!-- Clickable backdrop -->
      <div class="absolute inset-0" @click="emit('close')" />

      <!-- Spotlight Cutout -->
      <div
        v-if="rect"
        class="fixed rounded-lg border-2 border-emerald-400 pointer-events-none transition-all duration-200"
        :style="{
          top: `${rect.top}px`,
          left: `${rect.left}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.72)',
        }"
      />

      <!-- Popover Card -->
      <div
        class="fixed z-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1223] shadow-2xl p-4 space-y-2.5 transition-all duration-200"
        :style="cardStyle"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              :disabled="currentIndex === 0"
              aria-label="Previous step"
              class="p-1 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              @click="prev"
            >
              <ChevronLeft class="w-4 h-4" />
            </button>
            <span class="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
              {{ currentIndex + 1 }}/{{ steps.length }}
            </span>
            <button
              type="button"
              aria-label="Next step"
              class="p-1 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              @click="next"
            >
              <ChevronRight class="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            aria-label="Close tour"
            class="p-1 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
            @click="emit('close')"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div>
          <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {{ currentStep.title }}
          </h3>
          <p class="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            {{ currentStep.description }}
          </p>
        </div>

        <div class="flex items-center justify-between pt-1">
          <button
            type="button"
            class="text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            @click="emit('close')"
          >
            Skip tour
          </button>
          <button
            type="button"
            class="px-3 py-1 text-xs font-semibold rounded-md cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            @click="next"
          >
            {{ currentIndex === steps.length - 1 ? 'Done' : 'Next' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
