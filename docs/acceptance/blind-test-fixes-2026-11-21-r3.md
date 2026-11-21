# Blind test fixes, 21 November 2026, round 3

Resumed the existing changes on `fix-r3`. Read all seven files in `.kiro/steering` and only the HauntMap sections of the two reports. Viewed all 26 HauntMap screenshots in contact sheets. No deploy, commit, branch change, package addition, or Kiro log entry.

The earlier document claimed full verification passed. That claim was not supported by this run and has been removed.

B means `tests/e2e/blind-test-r3.spec.ts`. U means `tests/ui/blind-test-r3.test.tsx`. Browser checks used headless Chromium with software rendering. Added `--mute-audio` to `playwright.config.ts` for explicit sound muting. The app has no sound.

| Tester | Problem | State and observation | Test name | Fix | Files |
| --- | --- | --- | --- | --- | --- |
| gem1, gem3 | Phone Legend runs off the right edge and cuts off the arrow and later labels. | REPRODUCED at both 360 x 640 and 390 x 844 without the fix. Item 2 ended at 579.25 px. With the fix, each item and the footer can be scrolled fully into a normal viewport. | B `at 360 x 640: legend wraps onto more lines and every item is fully on screen`; B equivalent at 390 x 844 | Kept the earlier phone card layout with wrapped entries. Removed the inner horizontal scroll and its extra Tab stop. | `src/styles/app.css`, `src/components/Legend.tsx` |
| gem1, gem3 | A done tour step still says Do it and offers Skip. | REPRODUCED without the fix. Completing Follow a dependency left both old buttons present. With the fix, Replay appears and Skip is absent. Replay works. | U `shows Replay instead of Do it once a step is done, and removes Skip`; B `after a tour step is done its button says Replay rather than Do it, and Skip is removed` | Kept the earlier Replay label for done steps and Skip only for steps still to do. | `src/components/DemoSteps.tsx` |
| gem1 | Escape does not dismiss the unmatched search popup or blur or clear the input. | NOT REPRODUCED for dismissal. With each tester query, Escape removed the popup at 360 x 640, 390 x 844 and 1920 x 1080. It kept focus and the query, as the existing search test requires. | B `at <size>: unmatched search and normal viewport layout audit`, search assertions passed before later audit errors; existing `Escape closes the list and keeps the query` | None | None |
| gem1, gem3 | Enter with an unmatched search query does nothing. | TASTE. Reproduced the observation in all three sizes: Enter retains the no match message and query. There is no result to select and no promise of submission. | B layout audit, search assertions passed | None | None |
| gem1 | Map is about 250 px high on a phone and cramped. | NOT REPRODUCED for the stated height. The map height check of at least 280 px passed at both phone sizes and desktop. | B layout audit, map height assertion passed | None | None |
| gem1, gem3 | Stacked phone cards require scrolling between the map and tour actions. | TASTE. The phone layout uses page scrolling. After Follow a dependency, the next Do it button received focus in all three sizes. The map need not stay on screen while reading the next step. | B layout audit, next step focus assertion passed | None | None |
| gem1 | Add full screen map mode with a floating collapsible sheet. | TASTE. A requested alternate layout. | None | None | None |
| gem3 | Replace completed steps with a static checkmark and move focus to the next step. | TASTE for the static checkmark. The misleading action label is fixed above. Next step focus already works in all three sizes. | B layout audit, next step focus assertion passed | None beyond Replay fix | `src/components/DemoSteps.tsx` |

The GitHub warning is not a fault. gem1 explicitly did not submit it because of the tester's own restrictions. It is excluded from the problem list as requested. Neither HauntMap section reports an overlap, an unknown word, a false promise, a wrong analysis result, or a page error beyond the items above. Claims about other apps were not used.

## Tests that failed first

Temporarily saved the three changed product files under ignored `.hauntmap/r3-backup`, replaced only their working copies with the `HEAD` contents using read only `git show`, and ran the new tests. Then put the saved changes back. No Git restore or checkout command was used.

| Test | Failure without its fix | Result with its fix |
| --- | --- | --- |
| U Replay and Skip | Expected 1 button, got 2 | Passed, exit 0 |
| B Replay and Skip | Replay button not found within 5000 ms | Passed |
| B Legend at 360 x 640 | Expected right edge <= 345, received 579.25 | Passed |
| B Legend at 390 x 844 | Expected right edge <= 375, received 579.25 | Passed |

The last focused browser run had 4 passed and 2 failed, exit 1. The four passing cases were the three original browser cases and the desktop observation audit. The strengthened phone Legend cases also check each item and footer wholly inside the scrolled viewport.

## Stop condition and remaining work

The new observation audit failed twice. Stopped under the owner's explicit stop rule. This is unfinished work, not a passing acceptance result.

1. First run: both phone audits hit the 30000 ms test timeout. The phone design hides the Legend while an item is selected. The audit tried to scroll that hidden Legend into view. Added clearing selection through the map's Escape control before inspecting the Legend.
2. Second run: both phone audits reached the final overlap check and failed with the error below. The audit assumes desktop map controls exist on phones. No app repair was made for this test setup error. The broken audit remains visible for review; it was not skipped, deleted, or loosened.

```text
Error: page.evaluate: TypeError: Failed to execute 'getComputedStyle' on 'Window': parameter 1 is not of type 'Element'.
at tests/e2e/blind-test-r3.spec.ts:152:33
2 failed, 4 passed
exit code 1
```

Normal viewport screenshots were saved under `docs/acceptance/img/r3/`: `map-360.png`, `map-390.png`, `map-1920.png`, `steps-360.png`, `steps-390.png`, `steps-1920.png`, `legend-360.png`, `legend-390.png`, and `legend-1920.png`. These new screenshots have not had visual review. The desktop overlap assertion passed. The phone overlap audit is incomplete because of the error above.

## Full verify result

| Command | Result | Exit code |
| --- | --- | --- |
| `pnpm verify` | Not run: stop condition reached | None |
| `pnpm verify:e2e` | Not run: stop condition reached | None |

Both build commands passed during the focused browser checks. Their existing large chunk warnings remain. No claim is made that all prior tests still pass. No imports or module files were changed; compare was not run.
