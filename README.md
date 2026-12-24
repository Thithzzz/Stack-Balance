# Stack Balance

A small, dependency-free browser game about building a tower that stays balanced.

## Play locally

Open `index.html` in a modern browser. No installation or build step is needed.

## Controls

- Move the active block with the left/right arrow keys or A/D.
- Press Space, click or tap the **Drop Block** button to place it.
- Press R or use the Restart button to begin a fresh run.
- On touch screens, drag in the canvas to position a block and tap **Drop Block** to place it.
- The game exposes named controls and status updates for assistive technology.
- Use **Restart** at any time to start over.

## Saved progress

Completing Level 1 saves your score and Level 2 checkpoint in this browser. Reopen the game in the same browser profile and choose **Continue Level 2** to resume. Stable Level 2 placements are saved as you play. **Restart** clears the saved run.

## How to win

Level 1 has six blocks and teaches the balance rule. Level 2 has five blocks. Its first crosswind arrives after five seconds, then gusts push the active block for two seconds every ten seconds. The wind indicator counts down to each gust and points in its direction.

Blocks need enough overlap with the block or platform below. The center of mass of the blocks above each support must also stay within that support. A stable placement earns 100 points; a placement near the support's center earns 25 bonus points. Complete both levels to win.