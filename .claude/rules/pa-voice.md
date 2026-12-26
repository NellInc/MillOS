---
description: PA lines, their captions and the spoken voice
paths:
  - "src/audio/pa*"
  - "src/components/game/{PAAnnouncementSystem,shared,pa}*"
  - "src/stores/announcementsStore.ts"
---

## PA Voice

**Decision (2026-11-04, Nell, D-025):** PA lines are spoken as well as captioned, by Gradium's
Phonon 40M models running on the device (`phonon-webgpu`, pinned to a commit tarball).
`HUMAN_PRESENCE_POLICY.humanVoiceAudio` is `true` and `validate:community` requires it; host
`speechSynthesis` and the retired worker and radio voices stay banned by name.

- `src/audio/paVoice.ts` loads one model per language (`phonon-40m-en`, `phonon-40m-pt`, about
  54 MB each, cached by the browser) when it is likely to be heard (`src/audio/paVoicePolicy.ts`):
  at once if the browser holds it, otherwise at the first machine warning, a stop or drill, or
  after five minutes of play with sound on. It never loads by itself on data saving or a slow
  connection, never while muted, and never in benchmark runs. A sample played in Settings always
  loads it. A line that arrives before its model is ready is shown, not spoken.
- `src/audio/paSpeechText.ts` writes numbers, `%`, `£` and clock times as words in the active
  language; Phonon cannot. Test new kinds of PA copy there.
- The player picks a voice per language in Settings (`src/audio/paVoiceCatalog.ts`, the catalogue
  at Phonon's pinned revision; `voiceNames` in the PA store). Defaults: Lottie, Débora (D-061); Settings offers Lottie or Edwin.
- PA copy is spoken, so keep each line to one short breath (about 50 characters in English):
  one fact, or a fact and its consequence, worded as a person on the tannoy would say it (no
  menu names or colons). The caption is the spoken text. `shared.messages.ts` is the main corpus.
- The PA speaks only problems and pertinent updates (D-054): faults and recoveries, drills and
  stops, shift ends, the running programme delivered (D-094; the old daily target is gone), the
  on-device AI's incident notices. Nothing is said on a timer; `shared.test.ts` pins a nominal
  hour at zero lines.
- `PAAnnouncementSystem.tsx` speaks each new line once, holds the caption until the voice ends,
  and stops the voice when the line leaves or audio is muted. Playback goes through
  `audioManager.playPAVoice` (tannoy band-pass, under master volume), and the music drops to a
  third while a line speaks or the stop alarm sounds (`src/audio/musicLevel.ts`).
- Mute silences sound only (D-098; D-070 records the same rule). A muted line is still filed, captioned, kept in the
  transcript and read to screen readers. A paused or muted plant builds no urgency (D-061): a
  muted fault is captioned once and is not repeated in rising terms until the sound is back.
  The voice neither loads nor speaks, a line speaking when mute is pressed stops at once and
  keeps its caption for its reading time (`captionShowMs`), and unmuting replays nothing.
- **The weights are CC BY-NC 4.0.** MillOS may use them only while non-commercial. The About
  dialog carries the credit; keep it.

