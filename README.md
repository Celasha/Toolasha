# Metz kernel

This branch holds one file Toolasha downloads: `metz-kernel.wasm`, the combat kernel behind the
[Metz Combat Simulator](https://metzlii.github.io/metz-combat-simulator/), built as plain WebAssembly.

Toolasha's Combat Simulator, Lab Sim, Upgrade Advisor, task estimates and Labyrinth clear rates run on it when
"Use the Metz kernel for combat sims" is on (it is by default). Turn the setting off and everything runs on
Toolasha's built-in simulator again.

- The file is a compiled binary. It is not built from this repository; Metz builds it and commits it here.
- Toolasha fetches it from jsDelivr at one exact commit of this branch and checks its SHA-256 before running it.
  The commit and the hash are in `src/features/combat-sim/kernel/kernel-pin.js` on `main`. A file that does not
  match is never run.
- It has no imports: it cannot reach the network, the page or anything else. A job goes in as JSON, a result
  comes out as JSON.
- `manifest.json` has the size, the SHA-256 and the game data it was built with. `NOTICE.md` has the licences.

To move Toolasha to a newer kernel: commit the new `metz-kernel.wasm` and `manifest.json` here, then put that
commit, the new SHA-256 and the size into `kernel-pin.js`. Old Toolasha versions keep the kernel they shipped with.
