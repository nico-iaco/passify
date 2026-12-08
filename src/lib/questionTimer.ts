export interface ForegroundTimerState {
  activeStartedAt: number | null
  accumulatedMs: number
}

export function isPageForeground(): boolean {
  if (typeof document === 'undefined') return true
  const visible = document.visibilityState !== 'hidden'
  const focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true
  return visible && focused
}

export function createForegroundTimer(isForeground: boolean, now = Date.now()): ForegroundTimerState {
  return {
    activeStartedAt: isForeground ? now : null,
    accumulatedMs: 0,
  }
}

export function pauseForegroundTimer(state: ForegroundTimerState, now = Date.now()): ForegroundTimerState {
  if (state.activeStartedAt === null) return state
  return {
    activeStartedAt: null,
    accumulatedMs: state.accumulatedMs + Math.max(0, now - state.activeStartedAt),
  }
}

export function resumeForegroundTimer(state: ForegroundTimerState, now = Date.now()): ForegroundTimerState {
  if (state.activeStartedAt !== null) return state
  return {
    activeStartedAt: now,
    accumulatedMs: state.accumulatedMs,
  }
}

export function syncForegroundTimer(
  state: ForegroundTimerState,
  isForeground: boolean,
  now = Date.now(),
): ForegroundTimerState {
  return isForeground
    ? resumeForegroundTimer(state, now)
    : pauseForegroundTimer(state, now)
}

export function readForegroundElapsed(state: ForegroundTimerState, now = Date.now()): number {
  const running = state.activeStartedAt !== null ? Math.max(0, now - state.activeStartedAt) : 0
  return state.accumulatedMs + running
}
