---
description: React hooks over outside state, where a one-frame lag shows
paths:
  - "src/audio/**"
  - "src/hooks/**"
  - "src/stores/**"
  - "src/components/game/**"
---

## React State Synchronization Patterns

### useSyncExternalStore Race Conditions (Fixed 2025-12-30)

**Symptom:** UI elements flash briefly, or a side effect fires, despite state checks. Original example (2025-12-30): PA announcements appearing momentarily when muted. Since D-098 (and D-070) mute silences sound only, so a muted PA line is meant to show; the pattern now guards the PA voice, which must never start while muted.

**Root Cause:** `useSyncExternalStore` notifications can lag behind direct property changes. When external state changes:

1. Property is set (e.g., `audioManager.muted = true`)
2. `notifyListeners()` is called
3. React schedules re-render
4. Meanwhile, other events trigger renders with stale hook values
5. Brief flash before updated value propagates

**The Pattern: Multi-Layer Defense**

When a React hook wraps external state and timing matters, use belt-and-suspenders:

```tsx
// Layer 1: PREVENTION - the producer refuses when the condition holds
// (src/audio/paVoice.ts loads no model and speaks nothing while muted)

// Layer 2: DERIVED GATE - Check BOTH hook AND direct property
const isMuted = useAudioMuted(); // Reactive hook
const voiceActive = voiceEnabled && !isMuted && !audioManager.muted; // Synchronous backup

// Layer 3: EFFECT GATE - Same dual check where the effect starts, and again
// when async work returns (the hook may have changed meanwhile)
useEffect(() => {
  if (!voiceActiveRef.current || isMutedRef.current || audioManager.muted) return;
  void speakPAVoice(text).then(() => {
    if (isMutedRef.current || audioManager.muted) stopPAVoice();
  });
}, [currentAnnouncement?.id]);

// Layer 4: CLEANUP - stop anything that slipped through
useEffect(() => {
  if (isMuted) stopPAVoice(); // the caption stays for its own reading time
}, [isMuted]);
```

**Key Files Using This Pattern:**

| File | Purpose |
|------|---------|
| `src/components/game/PAAnnouncementSystem.tsx` | Multi-layer muted checks on the voice; captions are never gated on mute |
| `src/audio/paVoice.ts` | Producer-side refusal: no model load or speech while muted |
| `src/components/game/shared.tsx` | The scheduler raises lines whether or not sound is on, and holds only a fault's rising repeats while muted (D-061) |

**When to Apply This Pattern:**

- External state (audio, WebSocket, localStorage) wrapped in React hooks
- UI that must respond immediately to state changes (no flicker tolerance)
- Time-sensitive features where even one-frame delays are noticeable

**When NOT Needed:**

- Pure React state (useState, useReducer) - already synchronous
- State where brief inconsistency is acceptable
- Read-only displays that don't need immediate sync

