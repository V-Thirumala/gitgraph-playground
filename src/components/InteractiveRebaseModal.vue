<script setup lang="ts">
import { ref, watch } from 'vue'
import { GitCommit, X, GripVertical, ArrowUp, ArrowDown } from 'lucide-vue-next'
import type { InteractiveRebaseItem } from '../engine/commands/rebase'

const props = defineProps<{
  open: boolean
  targetRef: string
  items: InteractiveRebaseItem[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'apply', items: InteractiveRebaseItem[]): void
}>()

const draft = ref<InteractiveRebaseItem[]>([])
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

function moveItem(fromIdx: number, toIdx: number) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= draft.value.length || toIdx >= draft.value.length) {
    return
  }
  const copy = [...draft.value]
  const [moved] = copy.splice(fromIdx, 1)
  if (!moved) return
  copy.splice(toIdx, 0, moved)
  draft.value = copy
}

function onDragStart(idx: number) {
  dragIndex.value = idx
}

function onDragOver(idx: number) {
  dragOverIndex.value = idx
}

function onDrop(idx: number) {
  if (dragIndex.value !== null) {
    moveItem(dragIndex.value, idx)
  }
  dragIndex.value = null
  dragOverIndex.value = null
}

function onDragEnd() {
  dragIndex.value = null
  dragOverIndex.value = null
}

watch(
  () => props.items,
  (val) => {
    draft.value = val.map((item) => ({ ...item }))
    dragIndex.value = null
    dragOverIndex.value = null
  },
  { immediate: true },
)
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs" @click.self="emit('close')">
      <div class="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1223] shadow-2xl overflow-hidden">
        <div class="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div class="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <GitCommit class="w-4 h-4 text-emerald-500" />
            <span>Interactive Rebase onto <code class="font-mono text-emerald-600 dark:text-emerald-400">{{ targetRef }}</code></span>
          </div>
          <button type="button" class="p-1 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400" @click="emit('close')">
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-5 space-y-2.5 max-h-[60vh] overflow-y-auto">
          <div
            v-for="(item, idx) in draft"
            :key="item.id"
            data-rebase-row
            draggable="true"
            class="flex items-center gap-2 p-2 rounded-lg border transition-colors bg-slate-50 dark:bg-[#020617]/50"
            :class="
              dragOverIndex === idx && dragIndex !== idx
                ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                : 'border-slate-200 dark:border-slate-800'
            "
            @dragstart="onDragStart(idx)"
            @dragover.prevent="onDragOver(idx)"
            @drop.prevent="onDrop(idx)"
            @dragend="onDragEnd"
          >
            <span class="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-300" title="Drag to reorder">
              <GripVertical class="w-3.5 h-3.5" />
            </span>
            <select
              v-model="item.action"
              class="px-2 py-1 text-xs font-mono rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
            >
              <option value="pick">pick</option>
              <option value="reword">reword</option>
              <option value="squash">squash</option>
              <option value="drop">drop</option>
            </select>
            <span class="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">{{ item.id }}</span>
            <input
              v-model="item.message"
              :disabled="item.action === 'drop'"
              type="text"
              class="flex-1 px-2 py-1 text-xs rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-40"
            />
            <div class="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                :disabled="idx === 0"
                :aria-label="`Move ${item.id} up`"
                class="p-1 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
                @click="moveItem(idx, idx - 1)"
              >
                <ArrowUp class="w-3 h-3" />
              </button>
              <button
                type="button"
                :disabled="idx === draft.length - 1"
                :aria-label="`Move ${item.id} down`"
                class="p-1 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
                @click="moveItem(idx, idx + 1)"
              >
                <ArrowDown class="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#020617]/40">
          <button
            type="button"
            class="px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="button"
            class="px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            @click="emit('apply', draft)"
          >
            Apply Rebase
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
