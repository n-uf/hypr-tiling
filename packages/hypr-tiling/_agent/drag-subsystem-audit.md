# Drag interaction + presentation subsystem — audit

> **Superseded for presentation (2026-11, the held drag).** The ghost
> (`DragPaneOverlay`), its reservation seat and hop-in FLIP, the compact chip
> and the cancel fly-back are gone: the real pane is lifted out of the tree and
> held 1:1 under the pointer by leaf motion, with a drop indicator or a snap
> preview (`dragPreview`), and a cancel settles every pane home. The FSM, the
> resolver, the stable hit footprints, the input driver and the recovery
> watchdog described below still hold; read the presentation sections as
> history. See `CHANGELOG.md` (Unreleased) and `engine/drag-landing.ts`.

Scope: the live-drag rearrange pipeline of `@hypr-tiling` — the drag FSM
(`drag-machine.ts`), geometry seams (`survivor-reflow.ts`, `ghost-transit.ts`,
`leaf-geometry.ts`, `drop-intent-resolver.ts`), the presentation resolver
(`drag-presentation.ts`), and the renderer orchestration that consumes them
(`dynamic-tiling-renderer.tsx`).

The audit was performed by reading the FSM / geometry modules in full and the
~7200-line renderer in targeted ranges around the drag / presentation / FLIP
code paths (never the whole file at once).

---

## 0. CONTENT-AGNOSTIC DRAG CORRECTION (canonical model)

> This section SUPERSEDES every content-conditioned drag rule that earlier
> revisions of this doc taught (the "empty-mode" special-casing). It is the only
> rule. Sections below have been brought into line with it; where an older
> passage still describes content-branching drag, this section wins.

The top-bar `CONTENT` checkbox (`isPaneContentVisible`) is a **simple,
drag-INDEPENDENT toggle of whether a pane renders content INSIDE its body**:

- `CONTENT` ON  → pane body renders its content.
- `CONTENT` OFF → pane body renders **empty** (no content, no placeholder text),
  but the pane **frame + header/title chrome stay shown**. Only the BODY is
  emptied.

This ONE rule is applied **uniformly to every representation of a pane**:
in-tree panes at rest, the drag **source** slot, the **hop-in / ghost-seat**
slot, AND the portaled drag **ghost**. It lives in exactly one pure function,
`resolvePaneBodyRenderMode(isGhostSeatReservation, isPaneContentVisible)`:

```
resolvePaneBodyRenderMode(isGhostSeatReservation, isPaneContentVisible)
   reservation  if isGhostSeatReservation         // drag mechanic, content-agnostic
   content      if isPaneContentVisible            // the uniform CONTENT rule
   empty        otherwise                          // frame+header kept, body empty
```

**Drag presentation is content-agnostic.** `resolveDragPresentation` has **no
`isPaneContentVisible` input** — its output (the ghost-seat reservation flag, the
pickup-origin / ghost-seat role flags, the drop chrome zone) is identical whether
content is shown or hidden. The ghost, the source slot, and the ghost-seat
(hop-in) slot behave **identically regardless of `CONTENT` state**; the only
delta is whether the pane body happens to paint content — the same delta a
resting pane already has, produced solely by `resolvePaneBodyRenderMode`.

The **ghost body** honors `isPaneContentVisible` exactly like an in-tree pane
body: `renderDragPaneShell` paints the captured snapshot content iff content is
visible, else an empty-bodied ghost frame. There is NO drag-specific content
branch anywhere.

**Reservation mechanic kept (orthogonal to content).** The single portaled ghost
+ the content-less ghost-seat reservation it hops into is a **drag mechanic** —
the "exactly one painted instance of the dragged pane" invariant. It is
preserved unchanged; the reservation is content-less by drag mechanic (so the
ghost is the only instance), and whatever content that single instance shows is
governed solely by the uniform `CONTENT` rule.

### Content-OFF body decision (flagged for the operator)

When `CONTENT` is OFF the pane body renders **empty** — no content and no
"CONTENT HIDDEN" / "Pane N" placeholder text — preserving the pane frame +
header/title chrome. The header (title) is left as-is; only the BODY is emptied.
If a labeled placeholder is wanted instead, that is a one-line change in
`DefaultTilingTile`'s body branch (and the matching ghost branch).

### What was ROLLED BACK from the older content-conditioned model

- "pickup-origin never shows content in empty mode" — removed.
- "ghost is the sole content carrier in empty mode" — removed (ghost now follows
  the uniform rule; in empty mode the ghost is an empty-bodied frame).
- empty-mode hop-in content reveal — removed.
- `isPreviewDragSourceReveal` (preview-mode empty content reveal) — removed;
  preview-mode panes honor `CONTENT` uniformly like any pane.
- the **I2 invariant** ("pickup-origin never paints content in empty live mode")
  and all tests asserting content-checkbox-conditioned drag/ghost/source/hop-in
  behavior — removed/replaced.
- `resolveDragPresentation` no longer takes `isPaneContentVisible`.
- the dead `suppressSourceContentInEmptyMode` hit-log telemetry field — removed.

---

## 0.1 `slotHopInEnabled` toggle + the `cc23956` seat-measurement regression

The dragged pane has TWO drag-presentation behaviors, selected by the typed
library capability `TilingInteractionCapabilities.slotHopInEnabled` (resolved in
`interaction-capabilities.ts`, **default `true`**). The capability is surfaced as
the **"slot hop-in"** checkbox in the control panel
(`tiling-observability-panel.tsx`, gated to `dragMode: "live"` + `rearrange`).

- **`slotHopInEnabled === true` (default, ORIGINAL single-instance hop-in):** the
  single content-honoring ghost (`DragPaneOverlay`) HOPS INTO and FILLS the
  resolved slot — the seat-rect `useLayoutEffect` measures the ghost-seat leaf's
  reservation rect (`seatFootprint`), so the ghost seats as the single instance
  and no separate empty reservation lingers beside a free-following ghost.
- **`slotHopInEnabled === false` (AFFECTED-TODAY duality):** the seat measurement
  is deliberately skipped (`setSeatFootprint(null)`), so the ghost free-follows
  the cursor and the in-tree content-less `DragSourceSlotReservation` slot stays
  shown — the reservation-plus-ghost duality.

The **render model is identical in both modes** and identical to the correct
≈2026-06-26 state (`fb27ebe`): the ghost-seat slot is always painted as a
content-less reservation (`isGhostSeatReservation` → `render-reservation`) and the
single portaled ghost is the only content carrier. The ONLY divergence is whether
the seat is MEASURED (hop) or not (free-follow). The uniform, content-agnostic
body rule (`resolvePaneBodyRenderMode`, `410b6e2`) is unchanged in both modes.

### The `cc23956` regression that `slotHopInEnabled === true` also FIXES

Commit `cc23956 (drag: wire presentation policy, scoped seat measure, edge chrome
guard)` scoped the seat-rect selector to
`[data-leaf-id="${ghostSeatLeafId}"] [data-drag-source-reservation]`
(now centralized as `dragSourceReservationSelector` in `drag-presentation.ts`).
This descendant selector can **never match**: a reserved slot renders
`DragSourceSlotReservation` (carries `data-drag-source-reservation`, **no
`data-leaf-id`**) INSTEAD of `DefaultTilingTile` (the sole emitter of
`data-leaf-id={leafId}`, on its own article — not an ancestor of the reservation).
So `reservationElement == null` → `setSeatFootprint(null)` → the ghost never
hopped and the empty reservation lingered beside the free-following ghost — the
operator's symptom, present on `main` for EVERY drag regardless of any toggle.

**Fix (option (a), per-leaf scoping preserved):** the reserved-leaf wrapper `<div>`
now emits `data-leaf-id={node.id}` (only on the reserved leaf, so non-reserved
leaves keep their single article-level `data-leaf-id` — no duplicate-id
collection in `survivor-reflow`'s `querySelectorAll("[data-leaf-id]")`). The
scoped `dragSourceReservationSelector` now resolves, the ghost hops into the seat,
single-instance, no lingering reservation. Guarded by
`__tests__/seat-reservation-selector.test.ts` (the scoped selector matches the
reserved slot iff the wrapper carries `data-leaf-id`).

---

## 1. Subfolders / module structure

```
packages/hypr-tiling/
├── drag-machine.ts            FSM (idle/armed/dragging/settling), candidate-tree
│                              derivation, ghost-seat resolution, commit/seat
│                              selectors, touch disambiguation, frame coalescer.
│                              PURE — no DOM, no React. Heavily unit-tested.
├── drag-presentation.ts       resolveDragPresentation() — the presentation SSOT;
│                              resolvePaneBodyRenderMode() — a legacy adapter.
├── survivor-reflow.ts         PURE FLIP geometry for the displaced (survivor)
│                              panes: invert transform, animate gate, First
│                              retarget, fast-flick settle-commit snap gate.
├── ghost-transit.ts           PURE ghost morph geometry + easing: pickup box,
│                              FLIP invert, hop First retarget, magnetic ease,
│                              swap-bounce ease, coherent-transit dip.
├── drag-easing.ts             animation-speed → duration knob math.
├── drag-cursor.ts             custom-cursor arrow/validity presentation.
├── drop-intent-resolver.ts    pointer → TilingDropIntentState (zone/action/edge)
│                              + hysteresis. The resolver the FSM stores verbatim.
├── leaf-geometry.ts           footprint collection (client rects per leaf).
├── projected-layout.ts        PLACEMENT_BY_DROP_ZONE + preview-mode projection.
├── state.ts                   pure tree reducers (swap/insert/remove/group).
├── dynamic-tiling-renderer.tsx  the orchestrator (DOM + React glue).
└── __tests__/                 drag-machine, drag-presentation, survivor-reflow,
                               fast-flick, ghost-content-snapshot, live-render-
                               invariant, live-drag-cleanup, ... (pure-layer first).
```

The renderer's drag-relevant regions (line anchors at `cc23956`):

| Region | Lines | Responsibility |
|---|---|---|
| `DragSourceSlotReservation` | 905–934 | content-less seat the ghost hops into |
| `DragPaneOverlay` (the ghost) | 1000–1260 | single painted instance + hop FLIP |
| `CancelFlyBack` overlay | 1500–1560 | revert glide on cancel |
| FSM selectors / refs | 3445–3460, 3409–3442 | read the single FSM state |
| candidate / display layout | 3732–3812 | `deriveCandidateTree`, settling hold |
| seat-rect measure effect | 3865–3924 | measure reservation → `seatFootprint` |
| survivor-reflow FLIP effect | 3934–4165 | survivors glide on candidate change |
| stable hit footprints | 4174–4193 | frozen geometry for target resolution |
| input layer (coalescer/release) | 5567–6059 | pointer→FSM, fast-flick release |
| settle teardown effect | 6068–6126 | commit XOR cancel, then `SETTLE_DONE` |
| per-leaf render branch | 6287–6589 | `resolveDragPresentation` per leaf |

---

## 2. Components diagram

### 2.1 Data flow (live drag, one pointer-move frame)

```
pointermove (window, captured)
   │
   ▼
processPointerSample(client)                 [renderer input layer]
   │  resolvePointerTarget → TilingDropState  (against STABLE hit footprints)
   │  shouldReresolveSeatedTarget   (move samples only — slot-commitment policy)
   │  committableSeatRef ← deriveCommittableSeat(nextTarget)  (SSOT, every sample)
   │  RELEASE sample: SKIP re-resolution, dispatch committableSeatRef verbatim
   ▼
dispatchDrag(POINTER_MOVE / TARGET_RESOLVED) [coalesced ≤1 / animation frame]
   │
   ▼
dragMachineReducer  ──►  DragMachineState { phase:"dragging", resolvedTarget }
   │
   ├─► deriveCandidateTree(layout, source, target) ─► displayLayout (React render)
   │        │                                              │
   │        │                                              ▼
   │        │                                   survivor-reflow FLIP effect
   │        │                                   (survivors glide First→Last)
   │        ▼
   ├─► resolveDragGhostSeatLeafId(source, target) ─► ghostSeatLeafId
   │        │
   │        ▼
   │   seat-rect measure effect: querySelector([data-drag-source-reservation])
   │        getBoundingClientRect ─► seatFootprint
   │        │
   │        ▼
   ├─► dragVisualState { activeFootprint, seatFootprint, snapshot }
   │        │
   │        ▼
   │   DragPaneOverlay (the single ghost) — free-follow OR hop into seatFootprint
   │
   └─► resolveDragPresentation(per leaf) ─► isGhostSeatReservation (drag mechanic)
            │
            ▼
       resolvePaneBodyRenderMode(isGhostSeatReservation, isPaneContentVisible)
            render-reservation | render-content | render-empty   (uniform rule)
```

### 2.2 Presentation derivation (single leaf) — content-agnostic

```
resolveDragPresentation(input)            [drag-presentation.ts]  ← NO content input
   ├─ isDragPresentationActive(phase, settlingOutcome)   ← timing extension
   ├─ isPickupOriginLeaf       = leafId === pickupOriginLeafId
   ├─ isGhostSeatLeaf          = leafId === ghostSeatLeafId
   ├─ isGhostSeatReservation   = live && active && isGhostSeatLeaf   ← drag mechanic
   └─ dropChromeZone           = resolveDropChromeZone(input)

resolvePaneBodyRenderMode(isGhostSeatReservation, isPaneContentVisible)  ← the ONE
   reservation  if isGhostSeatReservation                content rule, applied at
   content      if isPaneContentVisible                  every surface (in-tree
   empty        otherwise                                pane, source slot, hop-in
                                                          slot, AND the ghost)
```

The renderer composes the two: the per-leaf branch calls
`resolvePaneBodyRenderMode(leafPresentation.isGhostSeatReservation,
isPaneContentVisible)`; the ghost shell calls
`resolvePaneBodyRenderMode(false, isPaneContentVisible)` (the ghost is never a
seat). Same rule, every surface.

---

## 3. Drag FSM map (`drag-machine.ts`)

### 3.1 States

| State | Carried data | Meaning |
|---|---|---|
| `idle` | — | no drag in flight |
| `armed` | pointerId, pointerType, touchDrag, sourceLeafId, anchorFootprint, pointerAnchorOffset, originClient | pointer down, pickup threshold not yet crossed |
| `dragging` | armed data − originClient + ghostFootprint, resolvedTarget | threshold crossed, pointer captured, ghost follows |
| `settling` | outcome, sourceLeafId, resolvedTarget, fromFootprint, toFootprint | terminal event fired; commit XOR cancel pending |

### 3.2 Events

`POINTER_DOWN`, `POINTER_MOVE`, `LONG_PRESS`, `TARGET_RESOLVED`, `POINTER_UP`,
`POINTER_CANCEL`, `ESCAPE`, `BLUR`, `VISIBILITY_HIDDEN`, `SETTLE_DONE`.

### 3.3 Transition table

| From \ Event | POINTER_DOWN | POINTER_MOVE | LONG_PRESS | TARGET_RESOLVED | POINTER_UP | CANCEL/ESC/BLUR/HIDDEN | SETTLE_DONE |
|---|---|---|---|---|---|---|---|
| idle | →armed | — | — | — | — | — | — |
| armed | →armed (re-arm) | →dragging (threshold) / →idle (scroll-escape) / hold | →dragging (touch) | — | →idle | →idle | — |
| dragging | — | →dragging (ghost move) | — | →dragging (target) | →settling(commit\|cancel) | →settling(cancel) | — |
| settling | →armed (preempt) | — | — | — | — | — | →idle |

### 3.4 Selectors

`activeDragSourceLeafId`, `activeResolvedTarget` (dragging only);
`presentationDragSourceLeafId`, `presentationResolvedTarget` (dragging **+
settling-commit**); `deriveCandidateTree`, `resolveDragGhostSeatLeafId`,
`isCommittableTarget`, `resolveCommitEdgeZone`, `shouldReserveDragSourceSlot`,
`shouldReresolveSeatedTarget`, `deriveCommittableSeat`,
`previousZoneSeed`.

### 3.5 Verdict on the FSM: minimal + complete, KEEP AS-IS

- **State set is minimal.** Four phases, each with ≥1 enumerated edge back to
  `idle`; no "stuck/parked" state is reachable (every interruption is an
  enumerated cancel edge → `settling(cancel)` → `idle`).
- **No impossible/duplicate states.** The discriminated union forbids
  ill-formed combinations at compile time (e.g. a `resolvedTarget` cannot exist
  in `armed`).
- **No duplicate resolution path.** `DragResolvedTarget = TilingDropIntentState`
  — the FSM stores the resolver output verbatim, and commit + candidate derive
  from the SAME object the preview reads.
- The two presentation selectors (`presentation*`) that extend through
  `settling-commit` are the FSM's one concession to a presentation timing
  problem (see §7) — defensible, but they are the seam where the presentation
  concern leaked into the core selectors.

The candidate-tree core (`deriveCandidateTree`, `resolveDragGhostSeatLeafId`)
is correct and is the linchpin of the single-instance invariant: the preview
tree is byte-identical to the commit because both run the same pure reducers.

---

## 4. Geometry seams

| Seam | Owner | Mechanism | Health |
|---|---|---|---|
| Hit footprints | `resolveStableDragHitFootprints` (renderer) + `leaf-geometry.ts` | live mode resolves against the **gap-closed** tree, frozen per source (no `dropState` dep) → reflow cannot move a hit zone | Solid. Encoded in `live-render-invariant.test.ts` (geometry byte-identical regardless of resolved target). |
| Candidate tree | `deriveCandidateTree` | always from ORIGINAL `layout` → no drift accumulation; same reducers as commit | Solid. |
| Seat measurement | seat-rect layout effect (renderer 3865–3924) | `querySelector([data-drag-source-reservation])` → `getBoundingClientRect` → `seatFootprint`; off-viewport/degenerate clears it | Works, but DOM-query-by-selector coupling (see §6.4). |
| Ghost hop FLIP | `DragPaneOverlay` + `ghost-transit.ts` | fixed-position node, FLIP invert→identity, First retarget for interrupt | Solid, well-factored (pure math in `ghost-transit.ts`). |
| Survivor reflow FLIP | survivor-reflow effect + `survivor-reflow.ts` | per-leaf FLIP on candidate change; interruptible First; off-viewport clamp; coherent dip | Solid, well-factored. |
| Ghost portal | `OverlayPortal` → `overlayPortalContainer` (default `document.body`) | fixed coords immune to ancestor containing-block (transform/filter/contain) when the host itself has none | Solid — default body portal eliminates ghost↔seat drift; a redirected container must not sit under a containing-block ancestor. |

All five geometry seams are principled and individually well-tested. The drift
risk that historically plagued the ghost (ancestor `backdrop-filter` creating a
containing block) is closed structurally by the overlay portal (default
`document.body`; redirect via `TilingRendererProps.overlayPortalContainer`).

---

## 5. The presentation matrix (content-agnostic)

The matrix has TWO independent axes that were previously (wrongly) entangled:

1. **Drag-mechanic axis** — `resolveDragPresentation`, decided WITHOUT content.
   Gives `isGhostSeatReservation` (+ role flags + chrome zone) per surface.
2. **Content axis** — `resolvePaneBodyRenderMode`, the uniform `CONTENT` rule.
   Maps `(isGhostSeatReservation, isPaneContentVisible)` → body render mode.

Inputs: `live` = `liveDragModeEnabled`. Phase is `dragging` unless noted.
Surfaces: **origin** = pickup-origin leaf; **seat** = ghost-seat leaf
(swap→target, edge-insert→source); **other** = uninvolved leaf.

### 5.1 Drag-mechanic axis (live mode, `live = true`) — content NOT an input

| Scenario | origin `isGhostSeatReservation` | seat `isGhostSeatReservation` | other | Ghost | In tree? |
|---|---|---|---|---|---|
| swap | false (gap-closed; carries displaced target content) | **true** | false | yes | origin gap-closed; seat=target reserved |
| edge-insert | **true** (origin IS the seat) | **true** (= origin) | false | yes | seat=origin (source rides in) |
| no target / gap | (gap-closed: origin absent) | — | false | yes (free-follow) | origin removed from tree |
| group-merge | false | **true** | false | yes | seat=target (member) |
| settling-commit | held via `settlingCommitCandidate` | **true** (active extends) | false | **none** | committed tree held one frame |
| settling-cancel | false (layout restored) | — | false | fly-back overlay | original layout |

For swap, the **origin** leaf in the candidate tree carries the *displaced*
target content and is NOT a reservation — only the **seat** (target) is. For
edge-insert/group-merge the **origin** IS the seat. `resolveDragGhostSeatLeafId`
disambiguates which leaf is the seat. **None of this references content.**

Preview mode (`live = false`): no ghost, so `isGhostSeatReservation` is `false`
for every surface — there are no reservations at all.

### 5.2 Content axis — the uniform `resolvePaneBodyRenderMode` rule

Applied identically to EVERY surface (in-tree pane, source slot, hop-in slot,
ghost), at both `live` modes:

| `isGhostSeatReservation` | `isPaneContentVisible` | body render mode |
|---|---|---|
| true | (either) | `render-reservation` (content-less seat) |
| false | true | `render-content` |
| false | false | `render-empty` (frame+header kept, body empty) |

The ghost passes `isGhostSeatReservation = false` (it is the single instance,
never a seat), so the ghost paints content iff `isPaneContentVisible` — exactly
like a resting pane. Content presence is the ONLY delta between `CONTENT` on and
off, and it is the same delta a resting pane has.

### 5.3 Remaining type-hygiene note

**Closed-union over-width.** `TilingDropAction` includes
`split-container-insert`, which the drag resolver never produces and which
`deriveCandidateTree` / `resolveDragGhostSeatLeafId` / `isCommittableTarget`
silently treat as gap-close. Unreachable at the drag layer — a closed-union
hygiene gap, not a live bug.

---

## 6. Invariants

| # | Invariant | Enforced by | Tested |
|---|---|---|---|
| I1 | Live mode: exactly ONE painted instance of the dragged pane (the ghost); its in-tree ghost-seat slot is a content-less reservation | `isGhostSeatReservation` → `render-reservation` overrides any `renderTile`; ghost is the only painted instance. Content-agnostic. | yes (`drag-presentation.test.ts`: exactly one reservation across surfaces, for `CONTENT` on AND off; `live-render-invariant.test.ts`) |
| I1c | The CONTENT rule is uniform across all surfaces (in-tree, source slot, hop-in slot, ghost) and is the ONLY content delta | single pure `resolvePaneBodyRenderMode`; renderer + ghost shell both call it | yes (`drag-presentation.test.ts` (a)/(b)/(c)) |
| I3 | Ghost seated rect == target seat rect (no drift) | seat-rect effect measures the reservation rect; overlay portal container (default `document.body`, see `overlayPortalContainer`) removes ancestor-frame drift when the container has no containing-block ancestor | NOT directly tested (DOM measurement) |
| I4 | Seated release on a committable target commits there (incl. pointer-over-gap, AND incl. a deliberate multi-frame dwell-then-release) | `committableSeatRef` SSOT (renderer) written each sample via `deriveCommittableSeat`; release path commits it verbatim, never re-resolves | yes (`drag-machine.test.ts` — "committable-seat SSOT + atomic seated-release commit" describe) |
| I5 | Fast flick with no painted dragging frame → instant commit, no origin→target glide | `shouldSnapSurvivorReflowOnSettleCommit` + same-task release resolve in input layer | yes (`fast-flick-survivor-reflow.test.ts`) |
| I6 | Candidate tree == committed tree (no release-time jump) | both run `deriveCandidateTree` with identical args | yes (`live-render-invariant.test.ts`) |
| I7 | When the ghost DOES paint a body (CONTENT on), it paints the live pane's rich `content` slot (not rows-only) | `buildDragPaneSnapshot` always captures `tile.content`; `renderDragPaneShell` paints it iff `isPaneContentVisible` (the uniform rule) | yes (`ghost-content-snapshot.test.ts`) |

Note: the snapshot ALWAYS captures the content slot regardless of the `CONTENT`
toggle (sourcing is content-agnostic); whether the ghost renders that content is
the uniform `CONTENT` rule applied to the ghost shell. When `CONTENT` is off the
ghost is an empty-bodied frame, matching every in-tree pane.

Gap: I3 (ghost seated rect == target seat rect) has NO direct test (it is a DOM
`getBoundingClientRect` measurement). I1 / I1c are now pinned at the resolver +
uniform-rule layer (`drag-presentation.test.ts`).

---

## 7. Timing / one-frame-desync analysis

1. **rAF coalescer** (`createFrameCoalescer`): collapses a burst of
   `pointermove` to ≤1 target-resolution + candidate recompute per frame.
   `cancel()` drops both the pending frame and the buffered payload, so a frame
   can never fire after settle. Correct.

2. **Fast-flick same-task release** (input layer 5980–6001): a release that
   batches `armed → settling(commit)` in one task (before the coalescer flushes)
   would otherwise be dropped by `coalescer.cancel()`, leaving the FSM `armed`
   and settling as a click. The renderer cancels the buffered frame and
   processes the release coords inline (`POINTER_MOVE → TARGET_RESOLVED →
   POINTER_UP`). This is the `0ba901e` fix and it is necessary + correct.

3. **Settling-commit reservation hold** (`isDragPresentationActive` extends
   through `settling+commit`; `settlingCommitCandidate` holds the committed tree
   one frame). On commit the FSM leaves `dragging` (so `dragSourceLeafId` →
   null) BEFORE `onLayoutChange` lands. Without the hold, `displayLayout` would
   revert to the original layout for one frame → survivors snap back then
   forward. The hold makes the committed tree == the last dragging frame. This
   is the `1c68c5f`/`cc23956` mechanism — **necessary**, but implemented by
   threading a presentation concern (`settling+commit`) through THREE places:
   the FSM selectors (`presentation*`), the resolver
   (`isDragPresentationActive`), and the renderer (`settlingCommitCandidate`,
   seat effect's `isPresentationDragging`). One concept, three call sites = the
   over-patch smell.

4. **Ghost disappearance on commit frame.** During `settling+commit`,
   `dragVisualState` is null (ghost gone) while the seat reservation is still
   painted content-less for one frame, covered by the fact that the committed
   layout lands same-frame and the reservation slot becomes a real pane (whose
   body then follows the uniform `CONTENT` rule). This works in practice but is
   the fragile seam: it depends on React applying `onLayoutChange` synchronously
   enough that no empty-reservation frame is visible. No test guards it.

5. **Seat measure is a layout effect** keyed on the resolve triple +
   `displayLayout` + viewport (NOT per cursor move). Runs after candidate DOM
   mutation, before paint. Correct ordering; the `getBoundingClientRect` read is
   post-reflow.

No *unfixed* one-frame desync was found. The three timing fixes
(`0ba901e`, `7ed9307`, `1c68c5f`/`cc23956`) are each individually correct; the
cost is that the "presentation is active through settling-commit" concept is
duplicated across the FSM, the resolver, and the renderer instead of being named
once.

---

## 8. Per-patch classification

| Commit | What it did | Class | Rationale |
|---|---|---|---|
| `8840952` coalescer release-resolve | resolve target on release before flush | **KEEP** | structural correctness for fast release |
| `0ba901e` fast-flick survivor snap | `shouldSnapSurvivorReflowOnSettleCommit` + same-task inline resolve | **KEEP** | encodes I5; well-tested pure gate |
| `72560e0` empty-mode hop-in reveal | `showInTreeHopIn`/`hopInLeafId` in-tree content reveal | **REMOVE** | reverted in product; left dead fields in the resolver struct + tests |
| `7ed9307` seated-target preserve on gap release | `shouldPreserveSeatedTargetOnRelease` | **SUPERSEDED** | encoded I4 only for the gap-release sub-case by re-resolving release coords and comparing freshTarget-vs-seatedTarget; it could not catch the **dwell-then-release** case (see §8.1) because by release time the move-sample policy had already clobbered `current.resolvedTarget`. Replaced by the `committableSeatRef` SSOT + `deriveCommittableSeat`. |
| `1c68c5f` presentation resolver | `resolveDragPresentation` + settling-commit selectors | **FOLD** | the SSOT idea is right; trim to consumed fields + absorb the chrome-zone decision |
| `cc23956` wire policy + scoped seat + edge chrome guard | wired resolver into render branch; scoped seat measure; edge chrome | **FOLD + FIX** | keep the wiring; the scoped seat selector `[data-leaf-id] [data-drag-source-reservation]` never matched (reserved slot emits no `data-leaf-id`) → ghost never hopped; fixed by emitting `data-leaf-id` on the reserved wrapper (see §0.1) |

### Patches that fought each other (now resolved)

- `72560e0` (hop-in reveal) and the broader "empty-mode" content special-casing
  fought the single-instance + content-toggle semantics: they conditioned
  drag/ghost/source/hop-in presentation on `isPaneContentVisible`. This entire
  class of branching was **rolled back** in the content-agnostic correction
  (§0). Drag presentation no longer reads content; the body-content decision is
  the uniform `resolvePaneBodyRenderMode` rule applied at every surface.
- `cc23956`'s edge-chrome guard was folded into `dropChromeZone` inside the
  resolver (the SSOT), so the chrome-zone decision no longer lives at the call
  site.

---

## 8.1 Dwell-then-release snap-back — diagnosis + committable-seat SSOT redesign

### Symptom

A deliberate (non-flick) drag seats the dragged pane in a valid target slot; the
ghost hops in and DWELLS there for ~0.6 s (multiple painted frames) with the
seat indicator centered, yet `pointerup` REVERTS the layout instead of
committing the swap. Distinct from the fast-flick visual glide (`0ba901e`, I5)
and the coalescer dropped-frame race (`8840952`).

### Root cause — architectural, not a localized bug

The commit/cancel outcome was derived from **release-time re-resolution of the
raw `pointerup` coordinates**, not from a single authoritative record of the
slot the user was shown hopped into. Two compounding seams in
`dynamic-tiling-renderer.tsx`'s `processPointerSample` dragging branch:

1. The release path ran the SAME `resolvePointerTarget(client.x, client.y, …)`
   used by move samples, then dispatched the result. Over a layout gap or off
   the **gap-closed** hit footprint (hit-testing runs on the source-removed
   reflowed tree, which differs from the displayed candidate layout), the raw
   release point can resolve `null` or a different, non-committable target.
2. The `shouldPreserveSeatedTargetOnRelease` guard (`7ed9307`) tried to rescue
   this by comparing the freshly-resolved release target against
   `current.resolvedTarget` (the "seated" target). But `current.resolvedTarget`
   is the FSM state read back through `dragStateRef`, and during a long dwell
   the move-sample slot-commitment policy (`shouldReresolveSeatedTarget` →
   `delta-responsive`) can already have re-resolved the seat to a different /
   null target on a sub-pixel cursor drift BEFORE release. The guard's notion of
   "seated" was therefore not guaranteed to be the committable slot last painted.

Invariant violated: **I4 — a release while seated on a committable target must
commit there.** There was no single source of truth for "the committable seat";
the commit decision raced release-time re-resolution against a
possibly-already-clobbered FSM target.

### Redesign — `committableSeatRef` single source of truth + atomic release commit

- `drag-machine.ts`: `shouldPreserveSeatedTargetOnRelease` (the re-resolve-and-
  compare guard) is removed; replaced by the pure `deriveCommittableSeat(target,
  sourceLeafId)` → returns the target verbatim iff `isCommittableTarget`, else
  `null`. One rule, no release/move-sample branching.
- `dynamic-tiling-renderer.tsx`: a renderer-scoped `committableSeatRef`
  (`React.useRef<TilingDropState | null>`) is written **synchronously on every
  processed sample** (armed-promotion pickup, touch long-press promotion, and
  each dragging move sample) to `deriveCommittableSeat(nextTarget, …)`. Being a
  ref written in the sample task, it carries no passive-effect lag (unlike
  `dragStateRef`). Cleared at settle.
- The RELEASE sample short-circuits: it dispatches `POINTER_MOVE` (to land the
  ghost at the release point) then `TARGET_RESOLVED` with `committableSeatRef`
  **verbatim**, and returns early — it never re-resolves the release
  coordinates. `POINTER_UP` then commits the seat (or cancels iff it is `null`,
  i.e. the user genuinely dwelled over a non-committable position).

This makes the commit atomic with respect to what was last painted: the slot the
ghost visibly occupied IS the slot committed. FLIP direction is unaffected — it
already derives from committed candidate data (I6), not transient transform
state.

### Invariant → test mapping (new)

`drag-machine.test.ts` describe "committable-seat SSOT + atomic seated-release
commit (dwell-then-release snap-back regression)":
- `deriveCommittableSeat` captures committable swap / edge-insert / group-merge
  verbatim; returns `null` for null / non-committable / edge-without-zone /
  self-target.
- dwell-then-release: the captured seat commits even though release-time
  re-resolution would have resolved `null` over a gap (I4).
- release over a genuinely non-committable position (no captured seat) settles
  as cancel (I4 negative case — the SSOT does not over-commit).

---

## 8.2 Throttling snap-back — commit latch + input-grounded watchdog

### Symptom

A pane seats correctly during the drag but SNAPS BACK on mouse release,
intermittently, with no correlation to user behavior. Distinct from §8.1: the
committable-seat SSOT (`committableSeatRef`) is correct but **insufficient** —
this is a RACE/TIMING defect under rAF starvation / CPU throttling, not a
release-time re-resolve bug.

### Root cause — three race surfaces around the release

1. **M3 watchdog cancels a LIVE drag under rAF starvation.** The watchdog was
   re-armed (`progress()`) only by the M3 `useEffect` re-running on `dragState`
   changes — i.e. driven by the rAF coalescer flushing. Under CPU throttling the
   coalescer can fail to flush for ≥ `maxDraggingIdleMs` (≈5100ms) while raw
   `pointermove`s still arrive, so the monotonic idle budget expires and
   `onExpire` fires `POINTER_CANCEL` on a drag the user is actively moving.
2. **Competing cancel sources bypass commit (first-terminal-event-wins).**
   `lostpointercapture`, `blur`, `visibilitychange` each dispatched a cancel with
   no commit awareness; whichever terminal event reached `dragging` first won, so
   a transient capture loss / focus change at release reverted a seated drop.
3. **Last-move clears the seat (tertiary).** The final coalesced move can
   re-resolve to a non-committable position (sub-pixel / footprint-edge jitter)
   and null `committableSeatRef` right before release, so the release dispatched
   `TARGET_RESOLVED(null)` → cancel.

Invariant exposure: **a committed-as-of-the-last-painted-frame seat must win
over any late/competing cancel; the watchdog must measure REAL input idleness,
not frame-flush idleness.**

### Fix A — commit latch at `pointerup` + competing-cancel suppression (core)

Pure logic in `drag-machine.ts`:

- `resolveReleaseCommitSeat(currentSeat, fallback)` — the seat the release
  latches: the live seat captured on the final sample, else the decaying
  last-committable-seat fallback (tertiary close), else `null` (correct cancel).
- `shouldSuppressCompetingCancel(releaseCommitLatched, committableSeat)` — `true`
  iff a release commit is latched OR a committable seat exists; the watchdog's
  self-heal cancel survives ONLY the genuinely-stuck case (no latch AND no seat).
- `foldCommittableSeatFallback(prev, currentSeat)` + `CommittableSeatFallback` —
  the DECAYING fallback: a single null seat (transient final-move clear)
  preserves the prior seat; a sustained null run (`SUSTAINED_NULL_SEAT_THRESHOLD`
  = 2) drops it so a genuine leave cancels (no stale commit).

Renderer wiring (`dynamic-tiling-renderer.tsx`):

- `watchdogRef` holds the live M3 handle so `handlePointerUp` cancels it
  SYNCHRONOUSLY (outside the effect cleanup). At the very start of
  `handlePointerUp`: `coalescer.cancel()` then `watchdogRef.current?.cancel()`,
  then latch `releaseCommitLatchedRef` = `resolveReleaseCommitSeat(...)` and write
  it back into `committableSeatRef` so the release sample dispatches the latched
  seat verbatim — not a ref a trailing callback could mutate.
- The watchdog `onExpire`, `handleLostPointerCapture`, `handleBlur`,
  `handleVisibilityChange` cancel paths each NO-OP when
  `shouldSuppressCompetingCancel` is true. (`pointercancel` and `Escape` are NOT
  suppressed — a genuine hard cancel / explicit user cancel always reverts.)
- `committableSeatFallbackRef` is folded on every processed sample; both it and
  `releaseCommitLatchedRef` reset at settle.

### Fix B — input-grounded watchdog (hardening)

`handlePointerMove` calls `watchdogRef.current?.progress()` from RAW pointer
input (in addition to the effect re-runs), so a moving-but-frame-starved drag
keeps the watchdog alive; it trips only when input genuinely stops. `progress()`
is single-armed and cheap (clear + re-arm one timer).

### Invariant → test mapping (new) — INV-R5

`drag-machine.test.ts` describe "commit latch wins over competing cancel
(throttling snap-back race)":
- `foldCommittableSeatFallback` decay (refresh / single-null kept / sustained-null
  dropped); `resolveReleaseCommitSeat` (prefer live / fallback on transient clear
  / null when empty); `shouldSuppressCompetingCancel` truth table.
- (1) a cancel after a commit is latched is suppressed → commit wins; the same
  cancel WITHOUT a latch (no seat) still reverts (self-heal preserved).
- (3) a final move that transiently clears the seat still commits the last
  committable seat; a sustained leave decays the fallback → cancel.
- (4) with no committable seat ever, release cancels (no false commit).

`drag-recovery.test.ts` describe "M3 watchdog input-grounded keep-alive (Fix B)":
- (2) raw pointer-move `progress()` keeps a frame-starved drag alive (wall time
  past the idle budget, no expiry while moves arrive) and expires only after
  input stops; each `progress()` keeps exactly one armed timer.

### Residual edge (intentional)

A drag holding a committable seat whose `pointerup` is NEVER delivered AND whose
tab is hidden is left `dragging` (the watchdog self-heal is suppressed while a
seat exists, by design — Fix A prioritizes commit over self-heal). In practice
`pointerup` fires even while hidden (window listener stays live) and a fresh
`POINTER_DOWN` preempts a residual drag, so this is a pathological-only wedge,
not a snap-back. Genuine hard cancels (`pointercancel`) and `Escape` are never
suppressed.

A second residual edge follows from INV-R2: the watchdog no longer ends a drag
whose root still holds pointer capture, because a drag held still with the
button down is live. So a terminal event lost WHILE capture is still held (an
OS gesture steal, devtools, a wedged compositor) is no longer healed by the
timer; the drag ends on the next `pointerup` (which commits at the current
seat), a `pointercancel` or Escape. Browsers drop capture after any `pointerup` /
`pointercancel` they deliver, so a drag whose terminal event the browser sent
but the page missed has no capture and still self-heals.

---

## 9. Verdict — content-agnostic drag (correction landed)

The FSM, candidate-tree core, and all five geometry seams are principled,
minimal, and well-tested, and were left **untouched** by this correction. The
work was confined to the drag **presentation** layer.

### What the correction did

1. **`resolveDragPresentation` is now content-agnostic.** Removed
   `isPaneContentVisible` from `DragPresentationInput`. Its output is
   `{ isGhostSeatReservation, isPickupOriginLeaf, isGhostSeatLeaf, dropChromeZone }`
   — pure drag mechanics, identical whether content is shown or hidden.
2. **One uniform body-content rule.** `resolvePaneBodyRenderMode(
   isGhostSeatReservation, isPaneContentVisible)` is the single function that
   maps to `render-reservation` / `render-content` / `render-empty`. The
   renderer's per-leaf branch and the ghost shell BOTH call it — same rule, every
   surface (in-tree pane, source slot, hop-in slot, ghost).
3. **Ghost honors `CONTENT`.** `renderDragPaneShell` takes `isPaneContentVisible`
   and paints the captured snapshot content iff visible, else an empty-bodied
   ghost frame — no drag-specific branch.
4. **Content-OFF body is empty** (no content, no placeholder/"content hidden"
   text), frame + header chrome preserved. Renamed the body mode
   `render-placeholder` → `render-empty` to match.
5. **Removed dead/contradictory state.** `isPreviewDragSourceReveal`,
   the `suppressSourceContentInEmptyMode` hit-log telemetry field, and the I2
   invariant + its tests are gone. The reservation + single-portaled-ghost
   mechanism and the "exactly one painted instance" invariant are KEPT (a drag
   mechanic, orthogonal to content).
6. **Tests** assert: (a) drag presentation identical for `CONTENT` on vs off;
   (b) ghost honors `CONTENT`; (c) the no-double-paint single-reservation
   invariant; the seated quick-release / fast-flick / candidate==commit suites
   (`drag-machine.test.ts`, `fast-flick-survivor-reflow.test.ts`,
   `live-render-invariant.test.ts`) are content-independent and unchanged.

### Remaining type-hygiene follow-up (not blocking)

`split-container-insert` stays in `TilingDropAction` though the drag resolver
never produces it — an explicit exhaustive `never` guard would document the
unreachable union member at compile time. Tracked, not done here.

---

## 10. Drag / transition self-healing recovery layer

The FSM (§3) structurally eliminates a "stuck on a logical event" drag: every
interruption is an enumerated cancel edge to `idle`. It does **not** by itself
defend against two *physical* failure modes that live entirely in the renderer's
animation plumbing, below the FSM:

1. **A starved animation frame.** The ghost morph (§4) and the survivor reflow
   (§4) both arm their play-to-identity transition write inside a bare
   `requestAnimationFrame`. When the tab is backgrounded (rAF suspended) or the
   main thread is under heavy CPU throttling, that callback can be deferred
   indefinitely. The element is left frozen at its inverted FLIP *First* (a
   visible offset/scale), and — for the survivors — the timer-only clip-mask
   close at `survivorReflowDurationMs + 60` fires meanwhile and re-clips them
   while still transformed.
2. **A drag that never receives its terminal event.** A dropped `pointercancel`
   (OS gesture steal, devtools, a wedged compositor) can leave the FSM parked in
   `armed`/`dragging` with pointer capture held and transient inline styles on
   the leaves, with no event arriving to drive the existing cancel edge.

The recovery layer is a **pure module** (`drag-recovery.ts`, DOM-less, injected
clock + scheduler) plus thin renderer wiring. It adds **no new FSM phase or
event** — the watchdog force-reconciles by feeding the *existing* `POINTER_CANCEL`
edge, so the entire core (§3) is untouched.

### 10.1 Primitives (`drag-recovery.ts`)

| Primitive | Mechanism | Failure mode it closes |
|---|---|---|
| `scheduleFrameOrTimeout(scheduler, frameDeadlineMs, cb)` (M1) | races `requestAnimationFrame` against `setTimeout(frameDeadlineMs)`, first-wins, runs `cb` exactly once, returns a `RacedFrameHandle` whose `cancel()` drops both arms | starved frame freezes a FLIP at its inverted First |
| `onTransitionSettled({ target, durationMs, transitionSlackMs, scheduler, onSettled })` (M2) | resolves on `transitionend` OR a `durationMs + transitionSlackMs` timeout, whichever first, exactly once | a `transitionend` that never fires (interrupted/again-throttled) strands a cleanup |
| `createDragWatchdog({ maxIdleMs, now, scheduler, onExpire })` (M3) | monotonic idle timer; `progress()` records `now()` and re-arms; on fire it re-checks `now() - lastProgress` against `maxIdleMs` and either expires or re-arms for the remainder (robust to timer coalescing) | a drag parked past the idle budget with no terminal event |
| `stripTransientDragStyles({ ghost, leaves, animations, racedHandles })` (M4) | idempotent clear of `transform` / `transition` / `transform-origin` / `will-change` / `contain` to identity + `cancel()` of every tracked WAAPI animation and raced handle | residual inline transforms / live animations after any exit path |

All four operate on **minimal typed style-target interfaces**
(`TransientDragStyleTarget` mirrors the existing `SurvivorReflowLeafStyleTarget`
shape — only the `style` fields touched), so the module never imports the DOM
lib and is unit-tested with a fake scheduler + injected clock. M5 (visibility
reconcile) is not a primitive — it is the renderer routing a `visibilitychange`
into the existing cancel edge + M4.

### 10.2 Typed capability + non-ad-hoc defaults

`TilingDragRecoveryCapability` (consumer-facing, all-optional) resolves to
`ResolvedTilingDragRecoveryCapability` in `interaction-capabilities.ts` via the
same nested-resolve pattern as `slotCommitment` / `touchDrag` (`??`, never `||`;
numeric fields clamped `Math.max(0, …)`). Defaults live as named constants in
`drag-recovery.ts`, **derived from the renderer's own motion budget rather than
hand-picked**:

| Field | Default | Derivation (why non-ad-hoc) |
|---|---|---|
| `enable` | `true` | recovery is a backstop, on by default; flips off the watchdog (M3) + explicit teardown (M4) + visibility reconcile (M5). M1 stays on regardless — it cannot alter the happy path |
| `maxDraggingIdleMs` | `30 * BASELINE_DRAG_HOP_DURATION_MS` = `5100` | the budget is expressed in *hop durations*, not a magic millisecond count: a drag idle for 30× the baseline hop animation is unambiguously hung, and the budget tracks the motion constant if it changes. `BASELINE_HOP_DURATION_MS` is mirrored locally in `drag-recovery.ts` to avoid a renderer→capabilities import cycle |
| `frameDeadlineMs` | `32` | ≈ two 60 Hz frames; the rAF arm wins under normal load, the timeout fires only when the frame is genuinely starved |
| `transitionSlackMs` | `60` | matches the renderer's existing survivor clip-mask tail (`+ 60`), so the M2 fallback and the legacy mask-close agree |

### 10.3 Renderer wiring (anchored by symbol)

All four edits were re-anchored on **symbols** (not line numbers) since
`dynamic-tiling-renderer.tsx` is a contested file:

1. **Ghost morph FLIP** (`DragPaneOverlay` morph `useLayoutEffect`): the bare
   `rafRef.current = window.requestAnimationFrame(…)` arm → `scheduleFrameOrTimeout(
   WINDOW_FRAME_OR_TIMEOUT_SCHEDULER, frameDeadlineMs, …)`; `rafRef` retyped to
   `RacedFrameHandle | null`; `cancelInFlight` calls `rafRef.current.cancel()`.
2. **Survivor reflow FLIP** (survivor-reflow effect): the
   `survivorFlipRafRef.current = window.requestAnimationFrame(…)` arm → the same
   M1 race; `survivorFlipRafRef` retyped to `RacedFrameHandle | null`; cleanup
   calls `.cancel()`.
3. **Idle watchdog** (`useEffect` keyed on `dragState`): armed only while the
   phase is `armed`/`dragging` and `dragRecovery.enable`; `progress()` on mount,
   and because the effect lists `dragState` in its deps every FSM transition
   (each coalesced move, target resolve) re-runs it → re-arms (idle reset). On
   expiry it `dispatchDrag({ type: "POINTER_CANCEL" })` (existing edge) +
   `stripSurvivorTransientStyles()`.
4. **M4 teardown routed into every exit path** via the `stripSurvivorTransientStyles`
   callback (clears all `[data-leaf-id]` leaves + cancels tracked dips + the
   raced handle): the settle teardown effect (after `capturedPointerIdRef.current
   = null`), the watchdog expiry, and `handleVisibilityChange` (hidden). The WAAPI
   coherent-dip `onfinish` pins (ghost dip + survivor dip) are routed through
   `stripTransientDragStyles` so a dip that finishes *after* a mid-flight cancel
   (its `fill:none` reverts to the inverted base) still lands clean.
5. **Survivor clip-mask close via M2** (survivor-reflow effect): the bare
   `survivorReflowEndTimerRef = window.setTimeout(…, survivorReflowDurationMs +
   60)` → `onTransitionSettled({ target: playableElements[last], durationMs:
   survivorReflowDurationMs, transitionSlackMs: dragRecovery.transitionSlackMs,
   scheduler: WINDOW_TIMER_SCHEDULER, onSettled })`; the ref is retyped to
   `TransitionSettledHandle | null`, cancelled + re-armed per reflow batch and on
   unmount. The mask now closes on the survivor's real `transitionend` OR the
   `duration + transitionSlackMs` starvation backstop, whichever first; in
   coherent-dip mode (WAAPI, no `transitionend`) the timeout backstop closes it —
   identical to the historical `+60`. This is the gap-closure that wires M2 (it
   was implemented + unit-tested but previously unconsumed) and reads the resolved
   `transitionSlackMs` capability (previously resolved but unread). The `onSettled`
   now ALSO runs `stripSurvivorTransientStyles()` so the normal (non-throttled)
   settle path guarantees transform teardown too — idempotent with the M2b guard
   (#6) + the settle-phase strip.
6. **Survivor transform-settle self-heal via M2b** (survivor-reflow effect): the
   `survivorTransformSettleGuardRef = armTransformSettleGuard({ readComputed
   Transforms: () => playableElements.map(el => getComputedStyle(el).transform),
   durationMs: survivorReflowDurationMs, transitionSlackMs, scheduler:
   WINDOW_TIMER_SCHEDULER, forceSettle: () => stripSurvivorTransientStyles() })`,
   armed right after M2, cancelled + re-armed per reflow batch (mirrors M2) and on
   unmount + settle teardown. Closes the **seated mid-FLIP transform-completion /
   teardown gap**: M1 guarantees the play-to-identity *write* (inline → `"none"`),
   but the compositor transition that animates to identity can stall under
   throttle (inline `"none"`, COMPUTED still mid-flight) — or a WAAPI coherent dip
   can strand (`fill:none` leaves inline at the inverted First, no `onfinish`) —
   and Fix A (`shouldSuppressCompetingCancel`) deliberately removes the M3
   watchdog's strip path while a committable seat is latched, so nothing
   force-settles the stuck visual until `pointerup`/settle. M2b fires past the
   slack window, reads the COMPUTED transform (the only signal that distinguishes
   a stalled transition from a settled one), and force-strips to identity ONLY if
   non-identity — **even when `committableSeatRef` is set**. It is DISTINCT from
   the M3 watchdog: NO `POINTER_CANCEL`, NO FSM transition, NO snap-back — its
   surface is a single `forceSettle` callback (no cancel-dispatch channel), so it
   can never revert a seated drop. The COMPUTED-transform check also means it
   never fights a legitimate in-flight transition (which has reached identity by
   the deadline), and it is idempotent with the M2 mask-close strip + the
   settle-phase strip.

### 10.4 Invariants → tests

| # | Invariant | Enforced by | Tested |
|---|---|---|---|
| INV-R1 | No `[data-leaf-id]` leaf or ghost retains a non-identity inline `transform`/`transition` once the FSM is `idle` | M4 routed into settle teardown + dip `onfinish`; idempotent | `drag-recovery.test.ts` (M4 clears all fields, idempotent on repeat); `drag-recovery-dom.test.ts` (jsdom: real `[data-leaf-id]` element resolves to identity via the M1 timeout fallback when rAF never fires; M3 expiry strips real inline `transform`/`transition`) |
| INV-R2 | An `armed`/`dragging` drag idle (monotonic) past `maxDraggingIdleMs` whose root NO LONGER holds pointer capture reconciles to `idle` (unless a drop is seated or latched); a drag whose root still holds capture (the button is down) is never ended by the deadline, and a lost capture with the button down is taken back once between two moves instead of ending the drag (a take-back that throws ends it) | M3 watchdog → `resolveIdleExpiry` → existing `POINTER_CANCEL` edge or re-arm; `lostpointercapture` → `resolveLostCapture` | `drag-recovery.test.ts` (expiry after `maxIdleMs`, re-arm on `progress()`, never trips when progress recent, re-arm from `onExpire`, both verdicts' truth tables); `drag-machine.test.ts` (watchdog-driven `POINTER_CANCEL` drives `dragging → settling(cancel) → idle`); `drag-held-ends.test.tsx` (renderer: held still past the deadline stays live, a drag with no capture still ends, a seated drop survives the expiry, a lost capture taken back / ignored / bounded / throwing, Escape and a touch pointercancel still end); `workspace-spring-load-wiring.test.tsx` (a spring-load carry held still on the tab stays live). See §8.2's second residual edge. |
| INV-R3 | Each FLIP play-to-identity write runs **exactly once and always** | M1 first-wins race + idempotent single run | `drag-recovery.test.ts` (M1 fires once whether the rAF or the timeout wins; `cancel()` drops both); `drag-recovery-dom.test.ts` (jsdom: rAF-starved survivor still reaches identity; a late frame after the timeout-won play is a no-op — no transform thrash) |
| INV-R4 | A hidden→shown tab leaves the FSM `idle` with styles stripped | M5: `visibilitychange` hidden → `VISIBILITY_HIDDEN` (existing cancel edge) + M4 | covered by the FSM `VISIBILITY_HIDDEN` cancel edge (`drag-machine.test.ts`) + M4 idempotence (`drag-recovery.test.ts`); live manual repro: `_agent/drag-recovery-cdp-throttle.md` §5 (CDP `Page.setWebLifecycleState` hidden→active under CPU throttle) |
| INV-R5 | A latched release commit / seated committable drop WINS over any competing cancel (M3 `onExpire`, `lostpointercapture`, `blur`, `visibilitychange`); the watchdog measures REAL input idleness, not frame-flush idleness | Fix A: synchronous `watchdog.cancel()` + `releaseCommitLatchedRef` at `pointerup`, `shouldSuppressCompetingCancel` gating every competing cancel, decaying `committableSeatFallbackRef` for the last-move-clears-seat tertiary. Fix B: `handlePointerMove` → `watchdog.progress()` (input-grounded) | `drag-machine.test.ts` ("commit latch wins over competing cancel": latch-suppresses-cancel, transient-clear-still-commits, sustained-leave-cancels, never-committable-cancels); `drag-recovery.test.ts` ("input-grounded keep-alive": raw-move progress keeps a frame-starved drag alive, trips only after input stops, single-armed). See §8.2. |
| INV-R6 | A seated mid-FLIP survivor whose COMPUTED transform is stuck non-identity past `survivorReflowDurationMs + transitionSlackMs` (a stalled compositor transition with inline already `"none"`, or a stranded WAAPI `fill:none` dip) is FORCE-SETTLED to its committed identity box WITHIN the slack window — WITHOUT any FSM cancel / snap-back, EVEN while a committable seat is latched (where Fix A removes the M3 strip path) | M2b: `armTransformSettleGuard` armed per reflow batch after M1, reading COMPUTED transform (not inline); `forceSettle` → `stripSurvivorTransientStyles` (idempotent with the M2 mask-close strip + settle strip); single `forceSettle` surface, no cancel-dispatch channel → structurally cannot snap back | `drag-recovery.test.ts` ("M2b armTransformSettleGuard": force-settles a non-identity computed transform past the slack window, does NOT fight a settled transition, cancels on batch re-arm, idempotent, no cancel/FSM channel); `drag-recovery-dom.test.ts` ("M2b transform-settle self-heal": real `[data-leaf-id]` element force-stripped + tracked dip cancelled WITHOUT a phase change, no-op once legitimately settled, idempotent with a settle strip, stale guard cancelled on re-arm); live manual repro: `_agent/drag-recovery-cdp-throttle.md` §6b (Scenario C2: seated stall under throttle, pointer held). |

INV-R1..INV-R4 + INV-R6 also have a LIVE manual validation recipe under CPU
throttling + frame starvation + mid-drag tab-hide + long-task injection at
`_agent/drag-recovery-cdp-throttle.md` (headless-Chrome `Emulation.setCPUThrottlingRate`
+ `Input.dispatchMouseEvent` + `Page.setWebLifecycleState`), for confirming the
WIRED renderer behavior against a real compositor that neither the `node`
unit-tests nor the jsdom integration test can reproduce. The recipe's
`snapshotRecoveryState` helper now asserts on the COMPUTED transform (not inline)
— the inline-gated filter false-negatived the seated mid-FLIP stall (INV-R6),
where inline reads `"none"` but the compositor transition is still mid-flight;
Scenario C2 exercises the seated-stall-with-held-seat case end-to-end.

> `drag-recovery-dom.test.ts`, cited in the INV-R1, INV-R3 and INV-R6 rows and
> below, no longer exists; its pure cases live in `drag-recovery.test.ts`, and
> the renderer's own wiring of the watchdog and the lost capture is covered by
> `drag-held-ends.test.tsx`, which mounts the full `TilingRenderer` with stubbed
> geometry and pointer capture.
>
> jsdom scoping note (historical): `drag-recovery-dom.test.ts` did NOT mount the full
> `TilingRenderer` — under jsdom `viewportSize` (from `ResizeObserver`) and
> all drag geometry (`getBoundingClientRect`) are unavailable/zero, so a
> pointer-driven drag cannot reach `dragging`. It mounts the smallest harness that
> arms the SAME exported recovery primitives through real React effects against
> real `[data-leaf-id]` DOM nodes; the renderer's own wiring of those primitives
> is covered by typecheck + the existing renderer effects.

### 10.5 Verdict

The recovery layer is **additive and core-preserving**: the FSM, candidate /
geometry core, and the content-agnostic presentation rule (§0) are untouched.
The watchdog reuses the existing `POINTER_CANCEL` edge rather than introducing a
parked-recovery state, M1 is a pure backstop that cannot perturb the happy path,
and M4 is idempotent so it is safe on every (possibly overlapping) exit path. The
defaults are derived from the renderer's motion budget (hop-duration multiples,
frame counts) rather than magic numbers, so they track the animation constants.

---

## 11. Themeable drag chrome (`dragChrome`) + stable pane identity (26.9.0)

Trigger: a square-cornered, flat, slate-bordered host (DashAI) observed that
the drag state looked "neon" regardless of its theme, and that its pane
content re-initialized after every drop. Both were audited against the code;
the findings and the fix are recorded here.

### 11.1 Findings — five consumer claims vs the renderer

| # | Claim | Verdict | Where it actually lived |
|---|---|---|---|
| C1 | Ghost wrapper hardcodes `scale-[1.01]`, `opacity-95`, a slate-950 shadow, a `bg-slate-800/40` tint; the `ghost` slot only styles the inner surface | **Confirmed** for scale / opacity / shadow (`DragPaneOverlay` wrapper `<div>` — `opacity-90 shadow-[0_30px_60px_rgba(2,6,23,0.72)]` lifted, `opacity-95 shadow-[0_22px_44px_rgba(2,6,23,0.62)]` seated, `scale-[1.01]` both). **Refuted** for the tint: `bg-slate-800/40` is `clean-flat`'s own `paneShell.surface`, painted by the host's `renderTile` / default tile, not by the wrapper | ghost wrapper, inline |
| C2 | `DragSourceSlotReservation` hardcodes `rounded-xl` + a `border-cyan-200` ring from `resolveFocusFrame` | **Confirmed** for `rounded-xl` (inline). **Partly refuted** for the ring: the frame IS `theme.resolveFocusFrame(accent)` — a theme token, not a hardcode — so under `clean-flat` it is `border-cyan-200` (a recolor of the resting hairline, only visible because the seat had no border width of its own), under `neon-terminal` a box-shadow glow. What was NOT themeable was the seat's SURFACE (radius / border / bg / shadow) and the choice of frame | seat `<div>`, inline radius |
| C3 | Hop / cursor badge hardcodes colours + shape | **Confirmed** — `DragCursorOverlay`: `rounded-full border backdrop-blur-[1px]` + `dragCursorToneClassName` (cyan / rose / slate tones with glows). Note the "circular cyan affordance over the drop target" the host saw was also fed by the LIVE-drag observability layer (`dragTargetBorderEnabled: true` by default → cyan inline border / fill / inset shadow on the drop target; `dragSourceBorderEnabled: true` → pink seat tint + source border) | badge, inline; observability defaults |
| C4 | Source pane: title dimmed, content full opacity | **Refuted as stated, confirmed in effect.** The default tile applied `paneShell.dragSourceOpacity` to the WHOLE article (title + body). A custom `renderTile` received only `isDragSource` and dimmed whatever it chose (DashAI dims its header via CSS) — so for custom panes the dim was per-part by construction, because the library dimmed nothing and offered no whole-pane hook | `DefaultTilingTile` article class; `renderTile` contract |
| C5 | On drop / settle the pane remounts (key change) so host content re-initializes | **Confirmed, cause refined.** There is no key change — leaves have NO keys; the recursive split tree is reconciled POSITIONALLY, so an insert drop (leaf moves to another branch / depth) unmounts the pane and mounts a new instance; `swapLeafTiles` keeps both leaf nodes in place and swaps `tileId`, so the two slot-bound instances each receive the OTHER tile's props (content re-initializes for both). During the drag the source slot renders `DragSourceSlotReservation` (a different component type) so the in-slot instance is already gone by the time the drop lands | `renderBranch` (no leaf keys), `swapLeafTiles`, reservation type switch |

### 11.2 Fix A — `theme.dragChrome` (`TilingThemeDragChromeTokens`)

Every renderer-painted drag surface now reads a resolved token; the renderer
owns NO drag chrome literal. `resolveDragChrome(theme)` (in `theme.tsx`) fills
omitted tokens from a pane-shell-inheriting default. Token → surface map:

| Token | Surface (symbol) |
|---|---|
| `ghostLifted` / `ghostSeated` / `ghostTransition` | `DragPaneOverlay` wrapper `<div data-drag-ghost-wrapper>` (lifted = `!seated && !prefersReducedMotion`) |
| `cancelFlyBack` | `DragCancelOverlay` inner wrapper |
| `sourceReservation` + `resolveSeatFrame(accent)` | `DragSourceSlotReservation` (`[data-drag-source-reservation]`) |
| `sourcePane` | leaf wrapper in `renderBranch` when `isDragSourceSlot && !renderReservedDragSlot` (preview drag mode; live mode's source slot is the seat) — emits `data-drag-source-pane` |
| `dropTarget` | leaf wrapper when `isDropTargetLeaf` — emits `data-drop-target-pane` |
| `dropIntentLayer` | `DefaultTilingTile` drop-layer frame `<div>` |
| `cursorBadge` + `cursorBadgeValid/Invalid/Neutral` | `DragCursorOverlay` badge via `dragCursorToneClassName(dragChrome, tone)` |

Defaults (`resolveDragChrome` with no overrides): `sourceReservation =
paneShell.surface`; `resolveSeatFrame = resolveFocusFrame`; `ghostLifted =
"opacity-95 shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)]"`; `ghostSeated =
"opacity-100"`; `ghostTransition = "transition-[opacity,box-shadow]
duration-150"`; `cancelFlyBack = ""`; `sourcePane = "opacity-60"`;
`dropTarget = ""`; `dropIntentLayer = "rounded-lg border"`; `cursorBadge =
"rounded-full border backdrop-blur-[1px]"`; badge tones = the former inline
cyan / rose / slate strings. `neon-terminal` declares the former inline look
verbatim in its own `dragChrome` (host theme pixel-identical); `clean-flat` /
`mosaic` pass nothing and therefore drag with their own pane shell.

`paneShell.dragSourceOpacity` was REMOVED (moved to `dragChrome.sourcePane`,
applied by the renderer to the leaf wrapper). The two live-drag observability
enables (`dragSourceBorderEnabled`, `dragTargetBorderEnabled`) now default
`false` so the debug overlays no longer paint over `dragChrome`.

`dragChrome` tokens are literal class strings because Tailwind's JIT must
see them — that is **not** a portal constraint. Host CSS variables /
`data-theme` / scoped `dark` inherit only when the ghost mounts on the
overlay portal container (default `document.body`, see
`overlayPortalContainer`).

Invariant additions:

| # | Invariant | Enforced by | Tested |
|---|---|---|---|
| I8 | The renderer paints no drag-chrome literal; every drag surface reads `resolveDragChrome(theme)` | symbol map above | yes (`drag-focus-presentation.test.ts` "dragChrome slot" describe: square-host seat markup has no `rounded-xl` / neon glow; partial override leaves defaults; neon look lives in the slot) |
| I9 | A theme with no `dragChrome` drags with its own pane shell (seat = `paneShell.surface`, frame = `resolveFocusFrame`) | `resolveDragChrome` defaults | yes (same describe, all built-ins) |

### 11.3 Fix B — stable pane identity (`paneIdentity` prop)

Design space considered:

1. **Keying leaves by tile id** — insufficient: React keys only reconcile among
   SIBLINGS; a leaf moving to another branch / depth still remounts.
2. **Flat absolutely-positioned rendering** (every pane a keyed child of one
   container) — correct identity but a rewrite of the ~8.5k-line recursive
   renderer + all geometry seams (flex spine, static pins, groups, master
   stack). Rejected for blast radius.
3. **`createPortal` per pane into its slot** — React remounts the portal's
   children when the portal CONTAINER node changes (the slot element is a new
   node after a tree edit), so identity is lost exactly when needed. Rejected.
4. **Hidden tile-keyed pool + DOM relocation** (chosen) — panes render once
   under a hidden pool; a layout effect moves the pane's DOM node into the
   registered slot. React never re-parents; the fiber stays put.

Mechanics (`StablePanePool` / `StablePaneHost` / `resolvePaneIdentityMode` in
`tiling-renderer.tsx`; the pool order, `resolveStablePanePoolOrder`, in
`keep-order-keys.ts`):

```
render pass 1 (tree)                       render pass 2 (pool, later sibling of viewport)
renderBranch(leaf)                          StablePanePool
  ├─ registers slot: leaf wrapper             └─ StablePaneHost key=tileId  (append-only order)
  │   ref=registerStablePaneSlot(tileId)          ├─ <div display:contents data-hpt-pane>
  │   (NOT when the slot is the seat)             │     └─ renderTile(tileArgs) | DefaultTilingTile
  ├─ collects StablePaneEntry{tileArgs}           └─ useLayoutEffect (every commit):
  └─ renders seat | affordance only                    target = registry.get(tileId) ?? pool
                                                       if wrapper.parentNode !== target → target.insertBefore(wrapper, firstChild)
                                                       first real slot → setPlaced(true) → children mount IN the slot
                                                  └─ useLayoutEffect cleanup (unmount): pool.appendChild(wrapper)
                                                       BEFORE React's own removeChild(pool, wrapper)
```

Why the reconciler is never confused: (a) pool children are keyed by tile id
and ordered by FIRST APPEARANCE (append-only; departed ids drop) so React only
ever `appendChild`s new hosts and `removeChild`s departed ones — it never
`insertBefore`s against a sibling that has been relocated out of the pool;
(b) the unmount cleanup returns the node to the pool first; (c) the leaf
wrapper's React children (seat, move affordance) are inserted/removed relative
to React-known siblings, so a foreign first child is inert to them; (d) layout
work runs in tree order — the pool is a LATER sibling of the viewport, so every
slot ref has registered before any host's relocation effect runs, and refs use
React 19 callback-ref cleanups guarded by element identity so a stale cleanup
never evicts a newer registration (the swap case: the same slot element
re-registers under the other tile id in one commit).

Why nothing else breaks: React event delegation walks the FIBER tree, so pane
handlers fire normally and root `onPointerEnter/Leave` still sees relocated
panes (the pool is INSIDE the root). DOM-scoped concerns follow the node's DOM
position, which is the slot — `[data-leaf-id]` measurement (`rootRef`
`querySelector`, first match in document order → the in-tree node; the pool sits
AFTER the viewport), the survivor-reflow `[data-leaf-id]` sweep (viewport
scoped; parked panes are outside it), `pointer-events: none` on the viewport
during `dragging`, `select-none` / `cursor-none` on the root, theme CSS.

Live drag in stable mode: the seat slot registers nothing → the picked-up pane
PARKS in the `display:none` pool (still mounted, state intact); the single
ghost paints the pane via `renderTile(ghostTileArgs)` exactly as before (I1
holds: one painted instance in the tree — the seat — plus the ghost). On drop
the new slot registers under the tile id and the SAME node reseats. The ghost
remains a transient second render of the tile rather than the relocated node
because it is an overlay portal (the overlay portal container, default
`document.body`, see `overlayPortalContainer`) OUTSIDE every measurement
scope. Two independent reasons for the body default: (1) containing-block
immunity — `position: fixed` stays window-relative; (2) the ghost stays
outside the React root container's event-delegation scope. Redirecting the
DOM mount does **not** change (2): React still walks fibers, and
measurement selectors stay root/viewport-scoped. Moving the real node into
the portal would also make the pane's `[data-leaf-id]` disappear from the
tree while the seat needs it (`cc23956`). Cost: a host whose content is
expensive renders it twice during a drag (unchanged from slot mode).

Mode resolution: `"auto"` (default) locks on the FIRST render via
`useSyncExternalStore(noop, () => true, () => false)` — a hydration render
returns the server snapshot (`false`) → `"slot"` for the life of the mount
(switching later would remount every pane once); a client-only mount returns
`true` → `"stable"`. `"stable"` on an SSR host emits EMPTY slots in server
HTML (children mount after placement) — an explicit opt-in. `"slot"` is the
legacy in-place render.

Trade-offs accepted: (1) one extra synchronous render per pane at first mount
(`placed` gate — keeps a host's first layout-effect measurement out of the
`display:none` pool); (2) a parked pane's `ResizeObserver`s see a 0×0 box for
the duration of the drag; (3) DOM focus is dropped when the node relocates
(browsers blur a moved element) — parity with slot mode, where the remounted
node also lacked focus, and the commit-focus effect re-focuses the destination
leaf; (4) maximize still unmounts the non-maximized panes (only the maximized
leaf is rendered, so only its entry is collected) — parity with slot mode.

| # | Invariant | Enforced by | Tested |
|---|---|---|---|
| I10 | Stable mode: a pane's React instance + DOM node survive an insert drop, a swap drop, and any tree edit that keeps its tile | pool + relocation seam | yes (`stable-pane-identity.test.ts`: mount counter, `useRef` token, `useState` value, DOM node identity across `insertLeafAdjacent` + `swapLeafTiles`; StrictMode; CONTRAST case pins the `"slot"` remount) |
| I11 | Pool order is append-only (no reconciler `insertBefore` against a relocated sibling), recorded per commit (a discarded render leaves it as the last commit made it) | `resolveStablePanePoolOrder` through the kept-order record's `firstDrawnOrder` (`use-kept-order-keys.ts`) | yes (same file; the record in `use-kept-order-keys.test.tsx`) |
| I12 | `"auto"` → `"stable"` on the client; `"slot"` on the server and in the hydration render, then `"stable"` from inside the hydration commit | `resolvePaneIdentityMode` + a layout-effect switch in the hydration commit | yes (pure resolver, `pane-identity-hydration.test.tsx`, `pane-identity-server.test.tsx`, `dist-hydration.test.tsx`) |
| I13 | Stable mode: a scroller in a pane keeps its offset through every move of the pane's node (pool relocation, React deleting the container that holds it, React moving a keyed ancestor, a park in the pool); a commit that resets nothing writes nothing | `PaneScrollKeeper` (reads before the commit's DOM work, writes back only a reset offset, `scrollTo` instant) + `react/scroll-offsets.ts` | yes (`pane-scroll-memory-properties.test.ts` with its mutant arm, `stable-pane-scroll.test.tsx` on a scroll box model; in Chromium by hand: `pnpm --filter hypr-tiling-web scroll:spec`) |
