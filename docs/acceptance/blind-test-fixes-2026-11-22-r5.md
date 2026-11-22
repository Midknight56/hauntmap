# Blind test fixes, 22 November 2026, round 5

Work on branch `fix-r5`. One open item from round 4: the minimap covers a room after the three tour steps at 1,280 x 720. Read all six files in `.kiro/steering` first. No commit, no branch change, no deploy, no package added. Browser checks used headless Chromium with sound muted and one worker.

B means `tests/e2e/blind-test-r4.spec.ts`. The picture of the fixed state is `docs/acceptance/img/r5/minimap-after-tour-1280.png` (1,280 x 720, after the three steps).

| Problem | State and observation | Test name | Fix | Files |
| --- | --- | --- | --- | --- |
| At 1,280 x 720, after the three tour steps, the minimap covers the room `src/orders/checkout.ts`, which the camera framed together with the changed door. | REPRODUCED, then FIXED. The comparison dock takes 224 px of the height, so the map is 351 px high (y 145 to 496). The minimap was 16 px above that lower edge (y 370 to 480) and `checkout.ts` lay at y 343 to 385, so 15 px of the room were under it. The test failed with `room src/orders/checkout.ts`. | B `at 1280 x 720: the minimap covers no room it frames in the changed door after the three steps` (it was a `test.fixme` in round 4; it is a normal test now). The five other cases of that loop (first view at 1,280, 1,440 and 1,920; after the steps at 1,440 and 1,920) still pass. | While a comparison is open (`.investigation[data-comparing]`) the minimap sits 16 px from the top edge of the map instead of 16 px from the bottom edge. The upper right corner is free of the framed rooms: at 1,280 x 720 the minimap is at x 764 to 944, y 161 to 271, and the nearest room starts at y 293. No room, wing or camera moves, so `snapshot-comparison` 6.1 and `tests/compare/e2e/compare.spec.ts` 6.3 ("rooms unmoved") hold. The minimap keeps its size, its look and its 16 px distance from the screen edge, and stays on desktop. On a phone it is still hidden, as before. | `src/styles/app.css`, `tests/e2e/blind-test-r4.spec.ts` (the `test.fixme` and its comment removed, nothing else) |

## Tests that failed first

On the unchanged app, with the fixme removed: B `at 1280 x 720: the minimap covers no room it frames in the changed door after the three steps` failed with `Received: ["room src/orders/checkout.ts"]`. The other five cases passed.

## Limits

The minimap hops to the upper right whenever a comparison is open, at every desktop size, not only at 1,280 x 720. It does that because the dock always shortens the map. After the comparison ends it returns to the lower right. A reader who pans or zooms after the tour may have other rooms under the minimap; that is unchanged and left as taste. The check ran in headless Chromium with software rendering on one PC. It is not a claim about other browsers or assistive technology. The map shows static import structure under the named preset; it is not a statement about correctness, safety or performance.
