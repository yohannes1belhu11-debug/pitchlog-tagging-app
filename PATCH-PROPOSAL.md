# PATCH-PROPOSAL.md — Task D2: Touchline End-Point UI Hooks

**For:** the architect (two-stage D2 model — register row D2)
**From:** the builder, branch `feature/D2-touchline-endpoint`
**Spec:** `docs/touchline-endlocation-specification.md` (`PitchLog-TOUCHLINE-ENDLOCATION-SPEC-v1.0`)
**Status:** every hunk below is byte-anchored, machine-applied to a disposable scratch worktree, and battery-verified there (evidence in §Delta inventory). The builder does NOT apply this patch to the branch — the architect applies it, reviews it, reruns the battery, and the owner merges.

---

## 0. What this patch does

Lifts the documented descope (README v0.2.0: "the touchline pitch stays
start-only") by wiring the pure helper module `src/touchline-endlocation.js`
(the builder-delivered file on this branch) into the three touchline-surface
hooks, mirroring the Stage 8 detail-panel/floating-dock integration:

1. **index.html** — one script tag: the module loads after
   `pass-endlocation.js`, before `renderer.js` (Stage 8 §18 precedent).
2. **renderer.js `enterTouchlineMode`** — the shared `pitchPointMode` resets
   to `'start'` on touchline entry (the panel-open law, third surface).
3. **renderer.js `renderTouchlineAll` (pitch block)** — the end layer:
   dashed segment + hollow end dot via the module's geometry (Stage 8
   classes), the readout hosts the Start/End chips + legend
   (`TouchlineEndLocation.legendText`) + Clear end when the click target is
   end-capable (the dock's law: flag OR existing end); plain zone readout
   otherwise (byte-same as today for non-capable targets).
4. **renderer.js touchline pitch click listener** — routes through the
   module's letterbox-aware mapping (`pointFromTouchlineClick`, byte-
   equivalent to the shared `pitchPointFromClick` — corrects the pre-D2 raw
   rect-fraction math) and the shared mode decides which point the click
   sets (the dock's routing line). Autosave marked; the detail panel
   refreshes when open on the same event (F1.1 coexistence).
5. **README.md** — the known-limits bullet: the touchline pitch joins the
   end-point-capable surfaces.

No schema change. No engine change (`pass-endlocation.js` already counts
both-point events, label-agnostically — a touchline-tagged Cross with an end
point now enters the measured families). No styles.css change (Stage 8
classes cover every new element). No touchline behavioral change for the
start-only workflow (same subject rule, same readout text, same click
target, same autosave law).

---

## 1. Hook diffs (apply these to the branch)

### 1.1 `src/index.html` — the script tag

```diff
diff --git a/src/index.html b/src/index.html
@@ -720,6 +720,16 @@
        the one index.html position that satisfies §7, the RFU-2d load-order
        pin (pre-existing, unmodified), and the season-csv dependency. -->
   <script src="pass-endlocation.js"></script>
+  <!-- Touchline End-Location Helper V1 (src/touchline-endlocation.js, task
+       D2): the pure law for the touchline pitch end-point lift — the
+       letterbox-aware 700x450 click mapping (byte-equivalent to the shared
+       pitchPointFromClick), the dot/dashed-segment geometry, the Start/End
+       mode machine, the capability law, and the legend string. Pure module:
+       no DOM, no engine/schema change (the measured engine already counts
+       both-point events, label-agnostically). Loaded AFTER
+       pass-endlocation.js (the engine family) and BEFORE renderer.js (whose
+       touchline hooks consume window.TouchlineEndLocation). -->
+  <script src="touchline-endlocation.js"></script>
   <!-- Season Player CSV export (PSD-V2, Phase E): pure presentation module
        for the Player & Season Core output — one row per player×match plus a
        SEASON_SUMMARY row per player, exact 63-column PSD-V2 layout. Consumes
```

### 1.2 `src/renderer.js` — hunk 1/3: mode reset on touchline entry

```diff
diff --git a/src/renderer.js b/src/renderer.js
@@ -8607,7 +8607,10 @@
   // were missing.
   const QUICK_TAGS = ['Possession','Shot','Chance','Cross','Key Pass','Press','Press Win','Turnover','Recovery','Interception','Duel','Positive Transition','Negative Transition','Goal','Card','Sub'];
 
-  function enterTouchlineMode() { touchlineMode = true; if (touchlineOverlay) touchlineOverlay.style.display = 'flex'; if (btnTouchlineToggle) btnTouchlineToggle.textContent = 'Desktop Mode'; renderTouchlineQuickTags(); renderTouchlineAll(); }
+  // D2 (touchline-endlocation spec §5): entering Touchline Mode resets the
+  // shared pitch-point mode to 'start' — the panel-open law, now on the
+  // third surface (the panel, the dock, and the touchline pitch).
+  function enterTouchlineMode() { touchlineMode = true; if (touchlineOverlay) touchlineOverlay.style.display = 'flex'; if (btnTouchlineToggle) btnTouchlineToggle.textContent = 'Desktop Mode'; pitchPointMode = 'start'; renderTouchlineQuickTags(); renderTouchlineAll(); }
   // F1.1: exiting Touchline Mode restores the detail panel's normal desktop
   // layering — the .touchline-detail class is touchline-only and is removed
   // here even if the panel is still open (it stays open, exactly as before,
```

### 1.3 `src/renderer.js` — hunk 2/3: the end layer + chips in renderTouchlineAll

```diff
diff --git a/src/renderer.js b/src/renderer.js
@@ -8904,7 +8907,47 @@
       }
     }
     const tlPitch=document.getElementById('touchlinePitchSvg'),tlReadout=document.getElementById('touchlinePitchReadout');
-    if(tlPitch){tlPitch.innerHTML=pitchMarkingsSvg();const last=[...events].reverse().find(e=>e.location);if(last&&last.location){tlPitch.innerHTML+=`<circle class="pitch-marker" cx="${(last.location.x*700).toFixed(1)}" cy="${(last.location.y*450).toFixed(1)}" r="8"/>`;if(tlReadout)tlReadout.textContent=locationZone(last.location.x,last.location.y);}else{if(tlReadout)tlReadout.textContent='No location set';}}
+    // D2 (touchline-endlocation spec §4/§6/§7): the touchline pitch gains
+    // the Stage 8 end-point layer — start dot + hollow end dot + dashed
+    // segment via the module's geometry (the same classes the panel and
+    // dock use; the segment draws under the dots), and the readout hosts
+    // the shared Start/End chips + legend + Clear end whenever the CLICK
+    // TARGET (lastLoggedEventId) is end-capable (flag OR existing end —
+    // the dock's law). The subject rule (latest located event) and the
+    // plain-text readout otherwise are unchanged.
+    if(tlPitch){
+      tlPitch.innerHTML=pitchMarkingsSvg();
+      const last=[...events].reverse().find(e=>e.location);
+      if(last&&last.location){
+        const tgt=events.find(x=>x.id===lastLoggedEventId);
+        const tgtTag=tgt?tags.find(t=>isActiveTag(t)&&t.label===tgt.label):null;
+        const seg=last.endLocation?TouchlineEndLocation.segmentGeometry(last.location,last.endLocation):null;
+        if(seg)tlPitch.innerHTML+=`<line class="${seg.className}" x1="${seg.x1}" y1="${seg.y1}" x2="${seg.x2}" y2="${seg.y2}"/>`;
+        tlPitch.innerHTML+=`<circle class="pitch-marker" cx="${(last.location.x*700).toFixed(1)}" cy="${(last.location.y*450).toFixed(1)}" r="8"/>`;
+        const ed=last.endLocation?TouchlineEndLocation.endDotGeometry(last.endLocation):null;
+        if(ed)tlPitch.innerHTML+=`<circle class="${ed.className}" cx="${ed.cx}" cy="${ed.cy}" r="${ed.r}"/>`;
+        if(tlReadout){
+          const zone=locationZone(last.location.x,last.location.y)+(last.endLocation?` → ${locationZone(last.endLocation.x,last.endLocation.y)} (end)`:'');
+          if(tgt&&TouchlineEndLocation.endCapable(tgtTag&&tgtTag.endPoint,tgt.endLocation)){
+            tlReadout.innerHTML=`<span class="pitch-dock-readout-text">${escapeHtml(zone)}</span>`+
+              `<span class="pitch-mode">`+
+              `<button type="button" class="chip pitch-mode-btn${pitchPointMode==='start'?' selected':''}" id="tlPitchModeStart">Start point</button>`+
+              `<button type="button" class="chip pitch-mode-btn${pitchPointMode==='end'?' selected':''}" id="tlPitchModeEnd">End point</button>`+
+              (tgt.endLocation?'<button type="button" class="chip pitch-clear-btn" id="tlClearEndLocation">Clear end</button>':'')+
+              `</span>`+
+              `<span class="pitch-mode-legend">${TouchlineEndLocation.legendText(pitchPointMode)}</span>`;
+            const tms=tlReadout.querySelector('#tlPitchModeStart'),tme=tlReadout.querySelector('#tlPitchModeEnd'),tmc=tlReadout.querySelector('#tlClearEndLocation');
+            if(tms)tms.addEventListener('click',(cl)=>{cl.stopPropagation();pitchPointMode='start';renderTouchlineAll();if(activeDetailEvent)renderDetailPanel();renderPitchDock();});
+            if(tme)tme.addEventListener('click',(cl)=>{cl.stopPropagation();pitchPointMode='end';renderTouchlineAll();if(activeDetailEvent)renderDetailPanel();renderPitchDock();});
+            if(tmc)tmc.addEventListener('click',(cl)=>{cl.stopPropagation();if(!tgt)return;tgt.endLocation=null;markAutosaveDirty();renderTouchlineAll();if(activeDetailEvent===tgt)renderDetailPanel();renderPitchDock();renderEventList();});
+          } else {
+            tlReadout.textContent=zone;
+          }
+        }
+      } else {
+        if(tlReadout)tlReadout.textContent='No location set';
+      }
+    }
   }
 
   if (btnTouchlineToggle) btnTouchlineToggle.addEventListener('click', toggleTouchlineMode);
```

### 1.4 `src/renderer.js` — hunk 3/3: the click routes by mode via the module

```diff
diff --git a/src/renderer.js b/src/renderer.js
@@ -8922,7 +8965,14 @@
   if(tlBtnEndSeq)tlBtnEndSeq.addEventListener('click',()=>{endSequence();renderTouchlineAll();});
   if(tlBtnUndo)tlBtnUndo.addEventListener('click',()=>{undoLastTag();renderTouchlineAll();});
   const tlPitchSvg=document.getElementById('touchlinePitchSvg');
-  if(tlPitchSvg)tlPitchSvg.addEventListener('click',(e)=>{if(!lastLoggedEventId)return;const ev=events.find(x=>x.id===lastLoggedEventId);if(!ev)return;const rect=tlPitchSvg.getBoundingClientRect();ev.location={x:clamp01((e.clientX-rect.left)/rect.width),y:clamp01((e.clientY-rect.top)/rect.height)};markAutosaveDirty();renderTouchlineAll();});
+  // D2 (touchline-endlocation spec §3/§5): the click maps through the
+  // module's letterbox-aware law (byte-equivalent to pitchPointFromClick on
+  // this 700x450 viewBox — no second mapping methodology; corrects the raw
+  // rect-fraction math on non-700:450 boxes), and the shared mode decides
+  // which point it sets (the dock's routing law). Setting either point
+  // marks the autosave; the detail panel refreshes when it is open on the
+  // same event (F1.1: both surfaces can be visible at once).
+  if(tlPitchSvg)tlPitchSvg.addEventListener('click',(e)=>{if(!lastLoggedEventId)return;const ev=events.find(x=>x.id===lastLoggedEventId);if(!ev)return;const rect=tlPitchSvg.getBoundingClientRect();const pt=TouchlineEndLocation.pointFromTouchlineClick(e.clientX,e.clientY,{left:rect.left,top:rect.top,width:rect.width,height:rect.height});if(pitchPointMode==='end')ev.endLocation=pt; else ev.location=pt;markAutosaveDirty();if(activeDetailEvent===ev)renderDetailPanel();renderTouchlineAll();});
 
   // ---------- Wire up open-video buttons ----------
```

### 1.5 `README.md` — the known-limits bullet

```diff
diff --git a/README.md b/README.md
@@ -121,9 +121,10 @@ that's the file to extend.
 ## Known limits of v0.2.0 (by design, not bugs)
 
 - No multi-angle video sync
-- End points are capturable on the detail-panel pitch and the floating
-  pitch dock only — the touchline pitch stays start-only (stated in its
-  legend); no ball-position timeline, no positional tracking
+- End points are capturable on the detail-panel pitch, the floating
+  pitch dock, and the touchline pitch (D2 — the same Start/End mode chips
+  and legend on all three surfaces); no ball-position timeline, no
+  positional tracking
 - Progressive Passes / Switches / Final-Third Entries are the MEASURED
   family over events carrying both a start and an end location — they
   never replace the analyst-judgment subtype counts (metric spec §1.3),
```

---

## 2. §19 delta inventory — VERIFIED (not predicted)

The packet predicted "3 touchline suites + README ¶". The prediction is
**superseded by measurement** (the packet's own instruction for tripped
suites): the patch was applied to a disposable scratch worktree
(`git worktree add` at the branch head, never pushed, already discarded) and
the full battery was run there twice.

### 2.1 Battery WITHOUT the deltas (hooks only): 41/43 GREEN, 2 FAILED

```
FAIL tests/matchday-sim.js            — T9 pitch tap (readout stuck at
                                        "No location set" — the touchline
                                        click dereferences
                                        window.TouchlineEndLocation, absent
                                        from this suite's 5-script eval
                                        chain) + D-T6 (the S6 stress-test
                                        pitch clicks at i%7===3 likewise
                                        never set locations)
FAIL tests/matchday-squad-ui-check.js — MS-W1: script chain pinned as a
                                        9-entry array; the new tag makes
                                        10 (85/86 checks passed)
REGRESSION BATTERY: 41/43 suites GREEN, 2 FAILED  (284s total)
```

**All five `touchline-*` suites stayed GREEN** — their boots never
dereference the module (no located subjects, no touchline-pitch clicks, no
end-capable last-logged events), so no eval-chain delta is needed for them.

### 2.2 Battery WITH the two deltas below: 43/43 GREEN (285s)

```
REGRESSION BATTERY: 43/43 suites GREEN  (285s total)
```

and the D2 suite flipped exactly as designed:

```
integration points: 0 EXPECTED-RED (pending patch), 6 GREEN (present), 0 DRIFT
---- touchline-endlocation check: 78 passed, 0 failed ----
```

### 2.3 Delta 1 — `tests/matchday-squad-ui-check.js` (MS-W1, one-line + comment)

The Stage 8 §18 precedent, applied once more:

```diff
diff --git a/tests/matchday-squad-ui-check.js b/tests/matchday-squad-ui-check.js
@@ -318,8 +318,11 @@ SESSION_OPP_EVENT_REF.events = [
     // Stage 8 V1.1 one-line delta (spec §18, 2026-12-08): 'pass-endlocation.js'
     // joins the chain between recent-form.js and season-csv.js per the spec's
     // §7 script-tag mandate; behavior of this check otherwise unchanged.
-    ok('MS-W1: script chain unchanged (integrity → roster → analytics → player-season → recent-form → pass-endlocation → season-csv → match-analysis → renderer)',
-      JSON.stringify(srcScripts) === JSON.stringify(['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js', 'pass-endlocation.js', 'season-csv.js', 'match-analysis.js', 'renderer.js']),
+    // D2 one-line delta (touchline-endlocation spec §13, 2026-12-15):
+    // 'touchline-endlocation.js' joins the chain between pass-endlocation.js
+    // and season-csv.js per PATCH-PROPOSAL.md; behavior otherwise unchanged.
+    ok('MS-W1: script chain unchanged (integrity → roster → analytics → player-season → recent-form → pass-endlocation → touchline-endlocation → season-csv → match-analysis → renderer)',
+      JSON.stringify(srcScripts) === JSON.stringify(['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js', 'pass-endlocation.js', 'touchline-endlocation.js', 'season-csv.js', 'match-analysis.js', 'renderer.js']),
       srcScripts.join(','));
     ok('MS-W2: renderer never assigns roster status directly (statuses only via matchRosterApi mutators; === comparisons allowed)',
       !/\.status\s*=(?!=)/.test(rendererSrc));
```

### 2.4 Delta 2 — `tests/matchday-sim.js` (boot chain, one read + one eval)

```diff
diff --git a/tests/matchday-sim.js b/tests/matchday-sim.js
@@ -53,6 +53,8 @@ const integritySrc = fs.readFileSync(path.join(srcDir, 'integrity.js'), 'utf-8')
 const rosterSrc = fs.readFileSync(path.join(srcDir, 'roster.js'), 'utf-8');
 const analyticsSrc = fs.readFileSync(path.join(srcDir, 'analytics.js'), 'utf-8');
 const playerSeasonSrc = fs.readFileSync(path.join(srcDir, 'player-season.js'), 'utf-8');
+// D2 §19 delta: the touchline hooks consume window.TouchlineEndLocation.
+const touchlineEndlocationSrc = fs.readFileSync(path.join(srcDir, 'touchline-endlocation.js'), 'utf-8');
 const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
 
 const results = [];
@@ -127,6 +129,7 @@ function boot(initial) {
   win.eval(rosterSrc);
   win.eval(analyticsSrc);
   win.eval(playerSeasonSrc);
+  win.eval(touchlineEndlocationSrc); // D2 §19 delta: before renderer.js
   win.eval(rendererSrc);
   return { dom, win, doc: win.document, stub };
 }
```

With this delta the sim's stubbed 700x450 rect exercises the letterbox law on
its exact-aspect path (byte-identical to the old raw math there — the sim's
own `e.location = { x: cx/700, y: cy/450 }` ledger expectations hold), and
T9 + D-T6 pass again (`ALL MATCHDAY SIM CHECKS PASSED`, zero jsdom errors).

### 2.5 Delta 3 — `README.md` ¶

Part of the patch itself (§1.5 above).

### 2.6 Non-blocking proposal — WD7 title refresh (cosmetic)

`tests/pass-endlocation-ui-check.js` WD7 ("touchline block sets no
endLocation (start-only in v1, stated in the legend/README)") still passes
after the patch — its slice is the top-of-file default-tags comment block,
which the patch never touches — but its title's "start-only in v1" wording
becomes stale in the D2 world. One-line title/comment refresh proposed for
the architect's ruling (assertion unchanged):

```diff
-  ok('WD7 touchline block sets no endLocation (start-only in v1, stated in the legend/README)',
+  ok('WD7 touchline block sets no endLocation (the default-tags comment block; the D2 touchline end-point lift lives in the touchline pitch hooks)',
```

---

## 3. Application protocol (architect)

1. On the PR branch (post-merge of nothing — this PR only), apply §1's five
   hunks and §2.3/§2.4's two deltas (§2.6 at your ruling). A byte-anchored
   application script exists in the builder's verification workspace; the
   hunks above are the same bytes and can be applied by hand or by
   `git apply` with the anchors as context.
2. Run `npm test` — expect **43/43 GREEN** and the D2 suite reporting
   `0 EXPECTED-RED, 6 GREEN (present), 0 DRIFT` (the IP1–IP6 flip; DRIFT
   would mean an implementation other than the proposed patch landed).
3. Review scope: the hook diff is renderer.js (3 hunks) + index.html
   (1 hunk) + README.md (1 hunk); the delta diff is 2 test files (+1
   optional cosmetic). Nothing else changes (verified in the scratch run:
   `git diff --stat` = 3 files +75/−8 for the hooks).
4. PUSH-GATE your delta/hook commits as usual; then the owner merges, and
   T-00-style manual QA (spec §12.4) closes D2.

## 4. What the architect should specifically review

- The letterbox correction (§1.4): on non-700:450 element boxes the
  touchline mapping CHANGES (bug fix per spec §3.3). The old math was only
  exact at the 700:450 aspect (every jsdom boot stubs exactly that rect, so
  no test output changes).
- The chips' cross-rendering: a touchline chip tap re-renders the touchline
  pitch AND the detail panel (when open) AND the dock — all three surfaces
  share `pitchPointMode`, so their legends can never disagree (spec §5).
- Clear end from the touchline pitch marks the autosave dirty and syncs
  every surface (the dock's Clear-end semantics, mirrored).
- No existing touchline behavior regressed: T1–T17 (matchday-sim S5), the
  five touchline suites, workspace-ui WS-T7/T7b, r1-outcome BOOT 2,
  tag-set BOOT T2, tag-library TL-T2, f2-f3 R4 all stayed green in the
  patched scratch run without any delta.
