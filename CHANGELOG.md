# Changelog

## [3.44.2](https://github.com/Celasha/Toolasha/compare/v3.44.1...v3.44.2) (2027-01-02)


### Bug Fixes

* **combat-sim:** move the Metz kernel to a build that runs about 4% faster ([7a4cf4c](https://github.com/Celasha/Toolasha/commit/7a4cf4ced82d26c20d3ba4bba59f9b0117840477))
* **combat-sim:** move the Metz kernel to a build that runs about 4% faster ([bd7a70f](https://github.com/Celasha/Toolasha/commit/bd7a70ff33dc9f211e62ba53a8ea463f8f441950))

## [3.44.1](https://github.com/Celasha/Toolasha/compare/v3.44.0...v3.44.1) (2027-01-02)

### Bug Fixes

- apply Talisman Power and catch up remaining patch gaps ([dc73dd1](https://github.com/Celasha/Toolasha/commit/dc73dd12650dc156cc76831eaf8c20d5e732488d))
- **combat-sim:** add the December patch's Mayhem and Pierce bonuses on the last enemy to the built-in simulator ([7ce86b2](https://github.com/Celasha/Toolasha/commit/7ce86b270b0e03903db4a44a7c80ad6e5d09cc2d))
- **combat-sim:** draw a Labyrinth monster's first ability use at random in the built-in simulator ([338f252](https://github.com/Celasha/Toolasha/commit/338f252d1127fb958b8255c63789839fb84182ab))
- **combat-sim:** draw a Labyrinth monster's first ability use at random on the Metz kernel ([ce4c2d0](https://github.com/Celasha/Toolasha/commit/ce4c2d0238af1fc8f2f8b9fcc7d99fda6265543f))
- count skilling talisman effects in XP, profit and cost estimates ([cceae7c](https://github.com/Celasha/Toolasha/commit/cceae7cfc60283ad28cb9ea43fc9f0c564c9914b))
- show guild XP/h on the leaderboard and time it by the board's refreshes ([87ff8ca](https://github.com/Celasha/Toolasha/commit/87ff8cad51d559cbdd62ba2fae906227539d1394))

## [3.44.0](https://github.com/Celasha/Toolasha/compare/v3.43.2...v3.44.0) (2026-12-31)

### Features

- add buttons that step through the skilling and combat leaderboards ([a0f6560](https://github.com/Celasha/Toolasha/commit/a0f6560c5f4f171daade86bcd4262ab46776fb16))

### Bug Fixes

- correct the XP/h rates on the player leaderboards ([32b7a8a](https://github.com/Celasha/Toolasha/commit/32b7a8a0af3936ddfae105048a300872bd5de1ff))
- count your equipped item toward upgrades in the crafting plan ([a802e13](https://github.com/Celasha/Toolasha/commit/a802e1357946edbd904027f81f1dca5392ccf934))
- give the player their own XP/h on every leaderboard ([524d4fe](https://github.com/Celasha/Toolasha/commit/524d4fee9d701f4966974c86670d122e0f7fb887))
- keep the labyrinth skip level field visible while editing ([daa5db9](https://github.com/Celasha/Toolasha/commit/daa5db9beca69cf854c982c15a9bb1e03b7eca44))
- make the house and shrine popups usable on phones ([f3d0bc3](https://github.com/Celasha/Toolasha/commit/f3d0bc34417aadedf17ea2916371710f65965875))

## [3.43.2](https://github.com/Celasha/Toolasha/compare/v3.43.1...v3.43.2) (2026-12-30)

### Bug Fixes

- show the XP still to be earned on gathering and production task cards ([d78b152](https://github.com/Celasha/Toolasha/commit/d78b152949955c742aaf6db5e4334bb5e2a85be4))

## [3.43.1](https://github.com/Celasha/Toolasha/compare/v3.43.0...v3.43.1) (2026-12-29)

### Bug Fixes

- make queue times agree between the hover popup and the Queued Actions window ([deff51e](https://github.com/Celasha/Toolasha/commit/deff51ef87fe5441f46dfa43f19b8623540b13a7))

## [3.43.0](https://github.com/Celasha/Toolasha/compare/v3.42.8...v3.43.0) (2026-12-28)

### Features

- Metz export carries talismans, total level and the enhancing setup ([f7b8994](https://github.com/Celasha/Toolasha/commit/f7b899430a31afedbd47ae1bc94dbba47b09d508))
- show which party profiles are held for the Metz import in the profile window ([135782b](https://github.com/Celasha/Toolasha/commit/135782b7764138ac3001bfff50c788b0c6bd28f3))
- the party profile list shows each member's group loadout ([8b1a128](https://github.com/Celasha/Toolasha/commit/8b1a128ec665e3efc5147e5bf9f946e166a916d7))

### Bug Fixes

- speed up dungeon history expansion and keep task breakdowns open ([7444ec3](https://github.com/Celasha/Toolasha/commit/7444ec3a383f0373487a933cf35430d671fe2e49))

### Performance Improvements

- reduce repeated work during gameplay and dungeon history updates ([e305193](https://github.com/Celasha/Toolasha/commit/e30519384b52640666fa4a0d4d198c9393cab187))

### Tests

- add offline performance replays and measured results ([7b0ab82](https://github.com/Celasha/Toolasha/commit/7b0ab82c08f697b0cf7dff18f4fde04f256c686c))
- verify 500-run expansion and record paired CPU changes ([250f0ff](https://github.com/Celasha/Toolasha/commit/250f0fff3d7987de8938d8ac7ccdcc4a8d96c7d5))

## [3.42.8](https://github.com/Celasha/Toolasha/compare/v3.42.7...v3.42.8) (2026-12-28)

### Bug Fixes

- count Constellation Temple keys and tokens in dungeon profit ([bfa6aa5](https://github.com/Celasha/Toolasha/commit/bfa6aa5b67c7d03afd2dcdc1412a5a56e990bea5))
- count failed dungeon runs in daily income and key cost ([80cfc6e](https://github.com/Celasha/Toolasha/commit/80cfc6ea8519f14187971255da6cce6a8afa662e))
- keep the header the same height when the order totals wrap ([d4b49ea](https://github.com/Celasha/Toolasha/commit/d4b49ea891fb3a57760fed016d5c4e68ff68d0fe))
- leave the dungeon run in progress out of daily income and key cost ([c39cd99](https://github.com/Celasha/Toolasha/commit/c39cd994fe8244bf5862d601e2a75634908bfef0))
- show market tax on chests in Combat Statistics ([8acc308](https://github.com/Celasha/Toolasha/commit/8acc308f0184a0bf3371954cf17792d6754a8930))
- stop an open breakdown table widening its Combat Statistics card ([a3640f5](https://github.com/Celasha/Toolasha/commit/a3640f5799d8aa6ee2be251e2792cfdc78a022df))
- stop an open Drops list widening every Combat Statistics card ([89b9af3](https://github.com/Celasha/Toolasha/commit/89b9af39fcea2289c22e72f418974570bf16730f))
- take market tax off dungeon token value ([b43184c](https://github.com/Celasha/Toolasha/commit/b43184ca0d002be74651739ee112e7013cbf1bb1))

## [3.42.7](https://github.com/Celasha/Toolasha/compare/v3.42.6...v3.42.7) (2026-12-27)

### Bug Fixes

- **combat-sim:** move the Metz kernel to the build that draws Constellation Temple waves as the game does ([d4148da](https://github.com/Celasha/Toolasha/commit/d4148daac6d2396ead5cebdb70aa6799bd294bb5))
- **combat-sim:** move the Metz kernel to the build that draws Constellation Temple waves as the game does ([85b8662](https://github.com/Celasha/Toolasha/commit/85b866290c3f7035f2775efe38781c0c900ada15))
- count the new material on level 100 gathering tiles instead of the level 80 resource ([f83f6fe](https://github.com/Celasha/Toolasha/commit/f83f6fe1947036adeb62e821d5af6cfc9a24396a))
- read game numbers correctly in browsers that use a decimal comma ([26d0afb](https://github.com/Celasha/Toolasha/commit/26d0afb10bbf8d99f170dbed69c634464495cdbb))
- scale task badge speed by the enhancement multiplier ([237c730](https://github.com/Celasha/Toolasha/commit/237c730a35f292e3ac8b4ad5a836a7dfcb2dbbe7))
- show numbers in the browser's number format, as the game does ([7386566](https://github.com/Celasha/Toolasha/commit/7386566a0505ea9f34602b62dc9109d4185ed846))

## [3.42.6](https://github.com/Celasha/Toolasha/compare/v3.42.5...v3.42.6) (2026-12-27)

### Bug Fixes

- **combat-sim:** move the Metz kernel to the build where a miss costs Fury at once ([6770b0b](https://github.com/Celasha/Toolasha/commit/6770b0bc3e3242c210f3d2951046a538bb69e5a6))
- **combat-sim:** move the Metz kernel to the build where a miss costs Fury at once ([b4af9e0](https://github.com/Celasha/Toolasha/commit/b4af9e01f51936fd971bd2df770acac59bfb8b01))
- redraw Top Order Price after an order book visit and explain that it skips your own orders ([cafac18](https://github.com/Celasha/Toolasha/commit/cafac1858ee8cc0a3112aab75946093dc966452b))
- show time saved by the task badge and respect the minimum action time on task cards ([751c613](https://github.com/Celasha/Toolasha/commit/751c613e0328d9767ce3b21d70526fc629befdcc))

## [3.42.5](https://github.com/Celasha/Toolasha/compare/v3.42.4...v3.42.5) (2026-12-26)

### Bug Fixes

- show which crafting plan steps are done and how many are left ([df17db3](https://github.com/Celasha/Toolasha/commit/df17db306c7046bb14094ed97e6bd13995cc027d))

## [3.42.4](https://github.com/Celasha/Toolasha/compare/v3.42.3...v3.42.4) (2026-12-26)

### Bug Fixes

- let alchemy protection apply to enhanced equipment only ([2d1a743](https://github.com/Celasha/Toolasha/commit/2d1a743cc7a738ea932f0de3e97715c66cfcb2ba))
- show owned quantities and explain an empty Buy Missing Materials in the crafting plan ([fef455d](https://github.com/Celasha/Toolasha/commit/fef455d41f5188096beaa2412c10b044ef31c5b0))

## [3.42.3](https://github.com/Celasha/Toolasha/compare/v3.42.2...v3.42.3) (2026-12-26)

### Bug Fixes

- show the Provoke expose debuff on enemies that attack the caster ([3c33211](https://github.com/Celasha/Toolasha/commit/3c3321125b0385daa14b23c1f71f54ad42f4a79b))

## [3.42.2](https://github.com/Celasha/Toolasha/compare/v3.42.1...v3.42.2) (2026-12-25)

### Bug Fixes

- improve the combat statistics window layout and detail ([f5fcd5e](https://github.com/Celasha/Toolasha/commit/f5fcd5e709a75e0e2d69170557766d0436d6fe1a))

## [3.42.1](https://github.com/Celasha/Toolasha/compare/v3.42.0...v3.42.1) (2026-12-25)

### Bug Fixes

- keep newly revealed tasks at the top of a sorted task list ([715a717](https://github.com/Celasha/Toolasha/commit/715a71752aa25919e29d0bfdf244129d41debcc6))
- let players be hidden in the combat statistics window, and let it be resized ([3c346fb](https://github.com/Celasha/Toolasha/commit/3c346fb37a35f1cfe9aeee07af25c4cf974ceceb))
- show rare drop totals for the level-100 actions and add them to matching output totals ([e4517ff](https://github.com/Celasha/Toolasha/commit/e4517ff82533e44eab8c8e70c043c7e0dd2fa164))
- show the DPS badge on the leftmost player when the players area is pinned ([2b63031](https://github.com/Celasha/Toolasha/commit/2b63031efa1a0dea95f3162f80c2bda518a4d161))

## [3.42.0](https://github.com/Celasha/Toolasha/compare/v3.41.2...v3.42.0) (2026-12-25)

### Features

- make the combat statistics window movable and update it live ([566ee57](https://github.com/Celasha/Toolasha/commit/566ee57d132b250555d70fc4c84db33a5ccee564))

## [3.41.2](https://github.com/Celasha/Toolasha/compare/v3.41.1...v3.41.2) (2026-12-24)

### Bug Fixes

- add a support line with a Send a Gift button to Toolasha settings ([cec93d1](https://github.com/Celasha/Toolasha/commit/cec93d1eda10eb16e9acee167d6db3758ad2bf40))
- **combat-sim:** move the Metz kernel to the build that carries the December 2026 patch as its own data ([e098b53](https://github.com/Celasha/Toolasha/commit/e098b53c91ccfa516b322cebe8da84a55b6f745f))
- **combat-sim:** move the Metz kernel to the build with the December 2026 patch as its own data ([eb26193](https://github.com/Celasha/Toolasha/commit/eb26193c605e5327b7fa946dd28e7c399f186987))

## [3.41.1](https://github.com/Celasha/Toolasha/compare/v3.41.0...v3.41.1) (2026-12-24)

### Bug Fixes

- load sprite files from the running game build after a patch ([765d472](https://github.com/Celasha/Toolasha/commit/765d4728ffd78b9e8b9af69ca915bf81d65850d2))

## [3.41.0](https://github.com/Celasha/Toolasha/compare/v3.40.6...v3.41.0) (2026-12-24)

### Features

- run combat sims on the Metz kernel, with the built-in simulator as fallback ([ac4f839](https://github.com/Celasha/Toolasha/commit/ac4f8399f4236c891cbda023f7413355697c202c))
- run combat sims on the Metz kernel, with the built-in simulator as fallback ([b04f053](https://github.com/Celasha/Toolasha/commit/b04f053713be4cb702d3d02837bde43cd34a66dd))

### Bug Fixes

- **combat-sim:** run sims on the Metz kernel on a patched game ([cd14d3d](https://github.com/Celasha/Toolasha/commit/cd14d3d2ed940f8d794f59f2f4a3e05355320771))
- **combat-sim:** run sims on the Metz kernel on a patched game ([1aa2762](https://github.com/Celasha/Toolasha/commit/1aa2762bcacdc64bfa5f699c17a098eb5b3d8abc))
- keep talisman updates that share the same message prefix ([094799f](https://github.com/Celasha/Toolasha/commit/094799f028e06a4a82045f0fd7f11b886909c1eb))
- recognise items added by a game patch without a second reload ([e6d34f6](https://github.com/Celasha/Toolasha/commit/e6d34f6f5a9c1f934d48438377890e7616e73b1b))
- update experience, labyrinth and processing calculations for the new patch ([143f3cb](https://github.com/Celasha/Toolasha/commit/143f3cb1b24e0aba9387138fac9fc6a32fb521fb))

## [3.40.6](https://github.com/Celasha/Toolasha/compare/v3.40.5...v3.40.6) (2026-12-15)

### Bug Fixes

- find task icons for skilling tasks that still carry a stale zone badge ([9cddfc0](https://github.com/Celasha/Toolasha/commit/9cddfc09e84655ae410d432bffa7184f0016f96f))

## [3.40.5](https://github.com/Celasha/Toolasha/compare/v3.40.4...v3.40.5) (2026-12-13)

### Bug Fixes

- log why a task card ends up without an icon ([6ba12c5](https://github.com/Celasha/Toolasha/commit/6ba12c5ce02efc6c9433cb13fb95d52e0c199a83))

## [3.40.4](https://github.com/Celasha/Toolasha/compare/v3.40.3...v3.40.4) (2026-12-13)

### Bug Fixes

- add a close button to the openable analytics side panel ([e081e9a](https://github.com/Celasha/Toolasha/commit/e081e9acaeb23507c1dfe28025917677e33d0042))

## [3.40.3](https://github.com/Celasha/Toolasha/compare/v3.40.2...v3.40.3) (2026-12-07)

### Bug Fixes

- honor the exclude sell tax setting in alchemy profit ([14e15de](https://github.com/Celasha/Toolasha/commit/14e15de426fcfaee8e4a031d184a3c06c7a3f3f5))

## [3.40.2](https://github.com/Celasha/Toolasha/compare/v3.40.1...v3.40.2) (2026-12-04)

### Bug Fixes

- stop counting guild shrine and achievement cast speed twice in ability timings ([090a0a2](https://github.com/Celasha/Toolasha/commit/090a0a2f665cb420fa3714cb04856eaaffda38f4))

## [3.40.1](https://github.com/Celasha/Toolasha/compare/v3.40.0...v3.40.1) (2026-12-03)

### Bug Fixes

- join the wishlist price history points and dash the stretches with no recorded data ([98ff254](https://github.com/Celasha/Toolasha/commit/98ff254924fa6a9b7dad75bca620aed563cf2396))

### Performance Improvements

- rewrite the combat sim snapshot only when something the sim reads changed ([2a9200b](https://github.com/Celasha/Toolasha/commit/2a9200b3a0ab0cf556e9b7cfcd12602477c80fb5))
- run one task profit pass for a burst of task cards instead of one per card ([00de317](https://github.com/Celasha/Toolasha/commit/00de317fd171c3cf320b30dac5f49a113254942c))
- stop the task zone indices from re-triggering themselves on every card ([11fcad2](https://github.com/Celasha/Toolasha/commit/11fcad2f085800984eab88e1c8713c05b2eccdff))

## [3.40.0](https://github.com/Celasha/Toolasha/compare/v3.39.7...v3.40.0) (2026-12-02)

### Features

- show character-wide Luck and how many sigma it is across all openable containers ([d6c7165](https://github.com/Celasha/Toolasha/commit/d6c7165817ca23ed23f6da173cef74db7c72d17d))

## [3.39.7](https://github.com/Celasha/Toolasha/compare/v3.39.6...v3.39.7) (2026-12-01)

### Bug Fixes

- hide the sort bar's Collapse all while custom inventory tabs are active ([c0c7480](https://github.com/Celasha/Toolasha/commit/c0c748056bb85a86a76f879b2783d5ce5d2cde16))

## [3.39.6](https://github.com/Celasha/Toolasha/compare/v3.39.5...v3.39.6) (2026-11-30)

### Performance Improvements

- stop the listing navigators searching the page on every DOM change ([b589697](https://github.com/Celasha/Toolasha/commit/b58969783da759c95b1f772e9a98f58b37421246))
- stop the skilling simulator tab watcher searching the page on every DOM change ([84c5297](https://github.com/Celasha/Toolasha/commit/84c52972ce1afcdb280d4790cd241544ddaea125))
- wake the alchemy tab watchers only when a tab list is added ([77285bd](https://github.com/Celasha/Toolasha/commit/77285bd9008cc3fbb1156091b58eb6ae983b6fcb))

## [3.39.5](https://github.com/Celasha/Toolasha/compare/v3.39.4...v3.39.5) (2026-11-30)

### Miscellaneous Chores

- make per-handler DOM timing in the efficiency probe opt-in ([4a47041](https://github.com/Celasha/Toolasha/commit/4a47041226cfbf258d5cadddd8065aff9aa8b0b2))
- name watcher-helper observers after the feature that registered them ([b7bf85b](https://github.com/Celasha/Toolasha/commit/b7bf85ba73191b8a65cb01bb2c2c46406fbac407))

## [3.39.4](https://github.com/Celasha/Toolasha/compare/v3.39.3...v3.39.4) (2026-11-29)

### Miscellaneous Chores

- add an efficiency probe and replay harness for measuring script time ([81dcf9d](https://github.com/Celasha/Toolasha/commit/81dcf9d373f8a4b3dcdd7ab87b826bd88b59cc66))

## [3.39.3](https://github.com/Celasha/Toolasha/compare/v3.39.2...v3.39.3) (2026-11-29)

### Bug Fixes

- show charms' missing materials as one tab with the combined amount ([dcc5ccd](https://github.com/Celasha/Toolasha/commit/dcc5ccdadaafe44ab537c5edb128b02534b034f1))

### Tests

- stop settings-cache-lifecycle from racing a real-time wait ([b13bbd2](https://github.com/Celasha/Toolasha/commit/b13bbd218be14b062e89c9b7297c7be12cad740d))

## [3.39.2](https://github.com/Celasha/Toolasha/compare/v3.39.1...v3.39.2) (2026-11-29)

### Bug Fixes

- stop settings tab clicks from deselecting every tab in the game ([c1c0f2a](https://github.com/Celasha/Toolasha/commit/c1c0f2a3d7e7685a29fe9a6d047a71afd0e01601))
- stop the Wishlist tab from ending missing-materials sessions ([27d1527](https://github.com/Celasha/Toolasha/commit/27d152747bda38cc48947e7a622f33a3759d6e76))

## [3.39.1](https://github.com/Celasha/Toolasha/compare/v3.39.0...v3.39.1) (2026-11-28)

### Bug Fixes

- report when the queue uses up an item it was sized to exactly cover ([dc7aaf1](https://github.com/Celasha/Toolasha/commit/dc7aaf10cfe890e9ed9c93df3497e57d42f7b576))

## [3.39.0](https://github.com/Celasha/Toolasha/compare/v3.38.1...v3.39.0) (2026-11-28)

### Features

- show how long an item lasts in its tooltip ([9fc41be](https://github.com/Celasha/Toolasha/commit/9fc41bef7b20f845f897cc8a019c3d7270a77e0e))
- show how long dungeon entry keys last in their tooltip ([26a8d6b](https://github.com/Celasha/Toolasha/commit/26a8d6b5ac26b8a4187ea35e4c072299888a6b4c))

### Bug Fixes

- stop hide-gathering-prompts from blocking the whole sidebar ([611f465](https://github.com/Celasha/Toolasha/commit/611f465737966ff380d05ebb3afd52cfcc36007d))
- stop the item run-out tooltip bundling private copies of combat services ([70a456b](https://github.com/Celasha/Toolasha/commit/70a456b03a7ebcfab2d68b0a862012eb1947b0d0))

### Miscellaneous Chores

- default the item run-out tooltip setting to off ([8f427d1](https://github.com/Celasha/Toolasha/commit/8f427d1a411c6f0da1c1a3d47dd79044b19e6626))

## [3.38.1](https://github.com/Celasha/Toolasha/compare/v3.38.0...v3.38.1) (2026-11-28)

### Code Refactoring

- share one marketplace tab host between Market History and Wishlist ([5c9a282](https://github.com/Celasha/Toolasha/commit/5c9a282e469091f52bbd3086c55b8fca8ca1dd9e))

### Miscellaneous Chores

- remove the temporary [ToolashaDiag] consumable tracking logs ([cbbce4e](https://github.com/Celasha/Toolasha/commit/cbbce4e53f6714d06ef25e0a3e5974ba3b3b76d2))

## [3.38.0](https://github.com/Celasha/Toolasha/compare/v3.37.0...v3.38.0) (2026-11-27)

### Features

- add a price history chart to the Wishlist ([fc16555](https://github.com/Celasha/Toolasha/commit/fc1655571950b236471a392b6db95a107ea16e0d))
- add a Wishlist tab to the Marketplace ([a4c69b9](https://github.com/Celasha/Toolasha/commit/a4c69b9be625ff149ea756d53ce570e46809defb))

### Bug Fixes

- explain every ⚠ with a hover tooltip ([78f105c](https://github.com/Celasha/Toolasha/commit/78f105c3bbbea8e6a964a29286b875d2c873367b))
- make tooltip shrink-to-fit work on every display and for every tooltip ([8af4e4d](https://github.com/Celasha/Toolasha/commit/8af4e4d4fb7e9a54af607a36c599c215bea09df7))

## [3.37.0](https://github.com/Celasha/Toolasha/compare/v3.36.0...v3.37.0) (2026-11-27)

### Features

- add a setting for where the Abilities & Triggers box opens ([e277e56](https://github.com/Celasha/Toolasha/commit/e277e56bf5b5e9a61a08cfff395a57fba6c80d9b))
- price Opened Loot drops with no bid at their ask ([6be24ed](https://github.com/Celasha/Toolasha/commit/6be24ed74e2290f76eb2e7f9d4b553b4d01ff34d))

### Bug Fixes

- also remove the glow and block clicks on gathering skills for NGIC characters ([e7639c0](https://github.com/Celasha/Toolasha/commit/e7639c054a12a5ebd421b7c7ebc3e400e0f18780))
- clear the Labyrinth attempt counter when the run ends or another action is current ([e8bc1f4](https://github.com/Celasha/Toolasha/commit/e8bc1f45b01cfaecc22249caae2c30b28ce283e4))
- shrink tall tooltips to fit the screen instead of capping them for scrolling ([4fc0f15](https://github.com/Celasha/Toolasha/commit/4fc0f15939b3f7da22d8501c7ac35585dead1a34))

### Documentation

- credit Metzli in the code for the Opened Loot and abilities position changes ([0c34a46](https://github.com/Celasha/Toolasha/commit/0c34a4633e9dd7d14c04152b68ae146ff0a54dc1))

## [3.36.0](https://github.com/Celasha/Toolasha/compare/v3.35.2...v3.36.0) (2026-11-27)

### Features

- add a setting to hide gathering prompts for Non-Gathering Iron Cows ([382e272](https://github.com/Celasha/Toolasha/commit/382e272d7bbd3e60a2c83e9f2982d1bae88081e7))

### Bug Fixes

- cut Net Worth main-thread stalls and cache Guild Credit values ([#864](https://github.com/Celasha/Toolasha/issues/864)) ([d214537](https://github.com/Celasha/Toolasha/commit/d214537e17ee05d2f3ab4725d8c75146fb7639a6))
- defer dungeon tracker chart rendering until visible ([#863](https://github.com/Celasha/Toolasha/issues/863)) ([339bcf8](https://github.com/Celasha/Toolasha/commit/339bcf8e3fe365c9239f4ca2e99df931c3748622))
- flag loadout items that will not get their saved enhancement level ([d46cecc](https://github.com/Celasha/Toolasha/commit/d46ceccb2bd5ceaa5d9a6ea4ac309af2818c00b5))
- index inventory once during LoadoutState resolution ([#865](https://github.com/Celasha/Toolasha/issues/865)) ([fb21049](https://github.com/Celasha/Toolasha/commit/fb21049cfc5cd75d6c8f29d95e35eb1466336515))
- share DOM class scans and batch listing history writes ([#866](https://github.com/Celasha/Toolasha/issues/866)) ([220b8dd](https://github.com/Celasha/Toolasha/commit/220b8dd9d59e8e7bf7447efd75c80df0e810d729))
- show the weaken debuff on monsters in Combat Live ([cd8362a](https://github.com/Celasha/Toolasha/commit/cd8362aef02ef4afb636a147fa3e3c532344a990))

## [3.35.2](https://github.com/Celasha/Toolasha/compare/v3.35.1...v3.35.2) (2026-11-24)

### Bug Fixes

- price protection copies of the item at crafting cost when that option is on ([f3f6638](https://github.com/Celasha/Toolasha/commit/f3f6638975b08393d2c442c47cd7aecc6ae1fb8a))
- show the enhancement level each loadout has saved on the loadout panel ([98c3580](https://github.com/Celasha/Toolasha/commit/98c3580c41f090e3d67c346d51c414efb096be0a))

### Documentation

- add Metzli to userscript credits ([9038b18](https://github.com/Celasha/Toolasha/commit/9038b1833924133a53bf5568e8b60787793e0f01))

## [3.35.1](https://github.com/Celasha/Toolasha/compare/v3.35.0...v3.35.1) (2026-11-22)

### Bug Fixes

- rank Alchemy Best Items with the saved alchemy loadout ([320dd1b](https://github.com/Celasha/Toolasha/commit/320dd1bc7dc354cd06fc51b182ae49bed3139555))

## [3.35.0](https://github.com/Celasha/Toolasha/compare/v3.34.1...v3.35.0) (2026-11-20)

### Features

- export the group combat loadout to Metz as the player's baseline ([418d352](https://github.com/Celasha/Toolasha/commit/418d3524944fb80c1b1df8899b6c9f9412225350))

## [3.34.1](https://github.com/Celasha/Toolasha/compare/v3.34.0...v3.34.1) (2026-11-20)

### Bug Fixes

- save a partymate's viewed loadout for the Metz import when it loads ([70abfce](https://github.com/Celasha/Toolasha/commit/70abfce4fea6e69860fddf926441c4400571ec14))
- stop the Metz import buttons from moving past another script's button ([455c2a4](https://github.com/Celasha/Toolasha/commit/455c2a46032a8e7e3f34b1dfeaf0697d5bdf4255))

## [3.34.0](https://github.com/Celasha/Toolasha/compare/v3.33.0...v3.34.0) (2026-11-20)

### Features

- keep loadouts viewed in a partymate's window for the Metz import ([bd5d616](https://github.com/Celasha/Toolasha/commit/bd5d61665f47998e8b108c6025caa8b1118018db))

## [3.33.0](https://github.com/Celasha/Toolasha/compare/v3.32.2...v3.33.0) (2026-11-20)

### Features

- add Metz export to a party member's View Loadout window ([7dd61b9](https://github.com/Celasha/Toolasha/commit/7dd61b96e9972cd42bda512ea50e06b922ee8367))

## [3.32.2](https://github.com/Celasha/Toolasha/compare/v3.32.1...v3.32.2) (2026-11-18)

### Bug Fixes

- say which limit stops Labyrinth Recommend, and that win rate and max time both apply ([024bd06](https://github.com/Celasha/Toolasha/commit/024bd0601d4302898b15fb92cee46f4227572ff7))

## [3.32.1](https://github.com/Celasha/Toolasha/compare/v3.32.0...v3.32.1) (2026-11-17)

### Bug Fixes

- show savings per hour of crafting in the Best Crafting Plan savings block ([616d68e](https://github.com/Celasha/Toolasha/commit/616d68e8e35706b83be3175588c5d9845b2dc5ef))

## [3.32.0](https://github.com/Celasha/Toolasha/compare/v3.31.0...v3.32.0) (2026-11-16)

### Features

- add a max clear time and per-room offsets to Labyrinth Recommend ([4c98955](https://github.com/Celasha/Toolasha/commit/4c98955f6dfaf18d23b49acf7bc4cb5196401325))

### Bug Fixes

- let stale characters be removed from the Copy Settings dialog ([23af3cb](https://github.com/Celasha/Toolasha/commit/23af3cb960b6e96039a546c249c262679418667f))
- save the Labyrinth Target Win % box and keep the recommend bar above the game's table header ([d23968e](https://github.com/Celasha/Toolasha/commit/d23968ee3c4d399cf1197ea9861dc122a226e80b))
- stop the game's loot chips from stretching the combat HP/MP bars ([90a944f](https://github.com/Celasha/Toolasha/commit/90a944fa53811d0e6d676ea6960e246140f82ac2))
- wrap the Buy Now / Sell Now gap line inside the dialog instead of widening it ([10f041d](https://github.com/Celasha/Toolasha/commit/10f041de8f36bf97365257871209792f5eecec18))

## [3.31.0](https://github.com/Celasha/Toolasha/compare/v3.30.11...v3.31.0) (2026-11-14)

### Features

- add a Collapse all / Expand all button to the inventory sort bar ([49b8448](https://github.com/Celasha/Toolasha/commit/49b8448cc0ae1ab0b64a6f8772c01057b72194dc))
- show how much crafting saves versus buying in the Best Crafting Plan ([bbb2507](https://github.com/Celasha/Toolasha/commit/bbb25079ea96686d52bf3bf39ddc7c1a435599ca))
- warn in Buy Now and Sell Now when the best offers are more than one price step apart ([cd1706d](https://github.com/Celasha/Toolasha/commit/cd1706df0f701f0f497e1e3b31d3e8ff48b855f8))

### Bug Fixes

- put Combat Live enemy effect icons in their own row under the card like players' ([f26de54](https://github.com/Celasha/Toolasha/commit/f26de543f6cb3bd9e43d6118a2a879b52fa82826))
- sort Combat Live effects with auras first and statuses last, longest-lasting leading ([f13e62b](https://github.com/Celasha/Toolasha/commit/f13e62bb9e6f662cc815f7449f8296c063a0bc3f))
- wrap the BO/SO totals so they stay clear of the Queued Actions box ([84c283a](https://github.com/Celasha/Toolasha/commit/84c283a6fb3d3c65a1229746d00272fd0b6ee2d2))

## [3.30.11](https://github.com/Celasha/Toolasha/compare/v3.30.10...v3.30.11) (2026-11-11)

### Bug Fixes

- show the inventory sort buttons on every inventory copy in the page ([3a0cd47](https://github.com/Celasha/Toolasha/commit/3a0cd4741bf56917b283bbdd5a7b3b95a3940773))

### Miscellaneous Chores

- remove the Shykai/Szerra combat simulator import button and matches ([ac5fd85](https://github.com/Celasha/Toolasha/commit/ac5fd8506e1ba1658f9f27bc247b9a39c72ff570))

## [3.30.10](https://github.com/Celasha/Toolasha/compare/v3.30.9...v3.30.10) (2026-11-11)

### Bug Fixes

- save the game's client data for the combat sim exports on every load ([a027a9f](https://github.com/Celasha/Toolasha/commit/a027a9f1bf4921f5057d2b644338ec1d47e52162))

## [3.30.9](https://github.com/Celasha/Toolasha/compare/v3.30.8...v3.30.9) (2026-11-09)

### Bug Fixes

- price enhancement upgrades as the cheaper of buying the target or enhancing ([953c4b3](https://github.com/Celasha/Toolasha/commit/953c4b314f03b5b40c30a9028c75f8fc1cd992f8))

## [3.30.8](https://github.com/Celasha/Toolasha/compare/v3.30.7...v3.30.8) (2026-11-07)

### Bug Fixes

- make the Curse skull in Combat Live readable with a white colour ([c0347de](https://github.com/Celasha/Toolasha/commit/c0347de20500f413e9866b9a26587f1cf02f8c77))

## [3.30.7](https://github.com/Celasha/Toolasha/compare/v3.30.6...v3.30.7) (2026-11-07)

### Bug Fixes

- format My Listings Top Order and Total price columns like the game's Price column ([5689971](https://github.com/Celasha/Toolasha/commit/56899715c8b10c353112a47f049cfafdfb0b150e))

## [3.30.6](https://github.com/Celasha/Toolasha/compare/v3.30.5...v3.30.6) (2026-11-07)

### Bug Fixes

- read Combat Live icon size, effect filters and player colours as values, not booleans ([7950eff](https://github.com/Celasha/Toolasha/commit/7950effee201fcf35106dc3f9c185c3076563fa5))

## [3.30.5](https://github.com/Celasha/Toolasha/compare/v3.30.4...v3.30.5) (2026-11-07)

### Bug Fixes

- restyle Combat Live unit badges, add icon size, effect filters, covered check, player colours ([191f6c2](https://github.com/Celasha/Toolasha/commit/191f6c21b922361f366b1133c5ab2be78fd0a8f4))

## [3.30.4](https://github.com/Celasha/Toolasha/compare/v3.30.3...v3.30.4) (2026-11-07)

### Bug Fixes

- show an estimated Curse stack count on monsters in Combat Live from landed hits ([f46791d](https://github.com/Celasha/Toolasha/commit/f46791d917a70bfb07e7e27598e31efeae179103))

## [3.30.3](https://github.com/Celasha/Toolasha/compare/v3.30.2...v3.30.3) (2026-11-06)

### Bug Fixes

- record each player's curse stat in Combat Live recordings ([42c52f2](https://github.com/Celasha/Toolasha/commit/42c52f283e8427ef03ca708f5a0ff5943c33d068))

## [3.30.2](https://github.com/Celasha/Toolasha/compare/v3.30.1...v3.30.2) (2026-11-06)

### Bug Fixes

- show a value total on the custom tabs Unorganized section ([17c70a3](https://github.com/Celasha/Toolasha/commit/17c70a3be2c9d9956e75a1b143790610c786bed8))
- value Labyrinth tokens and scrolls in inventory totals and net worth, behind a setting ([6569ced](https://github.com/Celasha/Toolasha/commit/6569cedfaf00a825061863bbd859054db5f38f98))

## [3.30.1](https://github.com/Celasha/Toolasha/compare/v3.30.0...v3.30.1) (2026-11-06)

### Bug Fixes

- make custom tab section totals follow the category totals setting, not the badge settings ([eab6a31](https://github.com/Celasha/Toolasha/commit/eab6a31333d42b80c6f02e21628a7d6c337c147b))

## [3.30.0](https://github.com/Celasha/Toolasha/compare/v3.29.4...v3.30.0) (2026-11-05)

### Features

- add a Combat Live setting to show only your own damage numbers on the monster cards ([0e21ef4](https://github.com/Celasha/Toolasha/commit/0e21ef433b48f9839f2d8afd45c8a3fbf13b7b34))

### Bug Fixes

- hide Combat Live badges and icons for units scrolled out of view in windowed mode ([79273bb](https://github.com/Celasha/Toolasha/commit/79273bb17fb3b0af8fcb31eb9e6b4ed49429748f))

## [3.29.4](https://github.com/Celasha/Toolasha/compare/v3.29.3...v3.29.4) (2026-11-05)

### Bug Fixes

- record opened unit panels in Combat Live recordings so debuffs like curse can be inspected ([ce0b0e6](https://github.com/Celasha/Toolasha/commit/ce0b0e689b46bd4a60b4da8e92cbf502124bed7d))

## [3.29.3](https://github.com/Celasha/Toolasha/compare/v3.29.2...v3.29.3) (2026-11-05)

### Bug Fixes

- put Combat Live badges and buff icons inside the empty status row instead of below it ([54c1c5c](https://github.com/Celasha/Toolasha/commit/54c1c5c1305b7a53a8f7f8b7692e0284afc7fba4))

## [3.29.2](https://github.com/Celasha/Toolasha/compare/v3.29.1...v3.29.2) (2026-11-05)

### Bug Fixes

- record monster buff maps in Combat Live recordings so debuffs like curse can be inspected ([c60a630](https://github.com/Celasha/Toolasha/commit/c60a63003fcb24ca624d2c2ab966bffd44cc2477))
- smooth the Combat Live DPS badge, show it full width with one decimal ([6ef1bb7](https://github.com/Celasha/Toolasha/commit/6ef1bb77cb1c2b80459a8f05ca5dc6c6f142f536))

## [3.29.1](https://github.com/Celasha/Toolasha/compare/v3.29.0...v3.29.1) (2026-11-04)

### Bug Fixes

- show one buff icon per ability instead of one per effect in Combat Live ([cf232fc](https://github.com/Celasha/Toolasha/commit/cf232fcc5151ef41c094f896572978a0ff5c4db5))

## [3.29.0](https://github.com/Celasha/Toolasha/compare/v3.28.10...v3.29.0) (2026-11-04)

### Features

- add a Dungeon tab to the Combat Sim for what-if dungeon run profit ([cb12901](https://github.com/Celasha/Toolasha/commit/cb129011f9c787a361a66fc3a759f057a0534bed))
- add a mana food optimizer to the Combat Live mana tab ([900c799](https://github.com/Celasha/Toolasha/commit/900c799530834070924769f9f95c0ee7f8cfc8e3))
- show buff and debuff icons and DPS badges under combat units in Combat Live ([fafc919](https://github.com/Celasha/Toolasha/commit/fafc919cfe69f8e317b90df78bc093fbb7ddc97f))

### Bug Fixes

- add a five-minute DPS graph with party lines, gridlines and boss bands to Combat Live ([d211b05](https://github.com/Celasha/Toolasha/commit/d211b053e6d5700c59c692f617d96f76e22f6c63))
- add a Healing tab to Combat Live with healing done and HPS per player and ability ([dc3b8f4](https://github.com/Celasha/Toolasha/commit/dc3b8f44057b70a60b631b176826424445c59bc8))
- make tea timers use the shorter tea duration that drink concentration gives ([3dfb79c](https://github.com/Celasha/Toolasha/commit/3dfb79ce1cfbfaa7f3e6e9d7757276434979f0d4))
- price dungeon keys in the Combat Sim with the key pricing setting ([19ddb0f](https://github.com/Celasha/Toolasha/commit/19ddb0f4925dbbaa605fded35a5691dc08d6fdbc))
- rank the party as colored bars on the Combat Live damage, healing and taken tabs ([dd3db1f](https://github.com/Celasha/Toolasha/commit/dd3db1fca7e53c1c170e3170e5a5bf47433514ea))
- restart Combat Live for a new combat and keep past runs with copy-as-text results ([07ef40d](https://github.com/Celasha/Toolasha/commit/07ef40da534f527f1cdfecc7f2a2aee9854ee5a7))
- show session average DPS and a smoothed five-minute DPS line in the Combat Live bar ([36a0e20](https://github.com/Celasha/Toolasha/commit/36a0e20b57b1e2781fd7224a64604c1ae1aca9f8))
- stop logging a missing skill for special actions such as Party Ready ([25e59e4](https://github.com/Celasha/Toolasha/commit/25e59e41e8f51384af25e5f067367e71c957de81))

## [3.28.10](https://github.com/Celasha/Toolasha/compare/v3.28.9...v3.28.10) (2026-11-03)

### Bug Fixes

- call touchesSelector on the DOM observer so the split libraries can reach it ([9b26995](https://github.com/Celasha/Toolasha/commit/9b269952e11dc90d3c3c35c95f3a4a3a373c15d2))
- shorten the Combat Live bar sparkline so it fits beside the buttons ([f52f3ed](https://github.com/Celasha/Toolasha/commit/f52f3ed421bacb40523145e9f0309ca6975c4050))
- show your DPS, its trend and a sparkline in the Combat Live bar instead of the party total ([355606d](https://github.com/Celasha/Toolasha/commit/355606d2538d9621541cf8be992c91ec55ca9efd))

## [3.28.9](https://github.com/Celasha/Toolasha/compare/v3.28.8...v3.28.9) (2026-11-03)

### Bug Fixes

- count casts refused for lack of mana per player and ability on the Combat Live mana tab ([b549b46](https://github.com/Celasha/Toolasha/commit/b549b467682544ec80e933b1d9fc5f33ad1f7e68))
- put the Combat Live panel on the HUD layer so it stays under game popups ([12345f7](https://github.com/Celasha/Toolasha/commit/12345f7cf9f1c9baae7fd5b9743734c37139a6b4))
- split the Combat Live mana column into spent and gained so it stops wrapping ([e3da8d0](https://github.com/Celasha/Toolasha/commit/e3da8d0b297e250a1d91e228799e55509239f029))

## [3.28.8](https://github.com/Celasha/Toolasha/compare/v3.28.7...v3.28.8) (2026-11-03)

### Bug Fixes

- measure Combat Live message handling and panel refresh in the performance monitor ([fff91d6](https://github.com/Celasha/Toolasha/commit/fff91d6fa7a5934a4d4db482fc5f17245609f0ec))
- only wake zone indices, loadout and equipment level displays for relevant DOM changes ([4f9bbda](https://github.com/Celasha/Toolasha/commit/4f9bbdae58e1432d2fa4187537a7c71238518890))
- value unpriced Task shop chests by their expected value in the shop value labels ([45995b8](https://github.com/Celasha/Toolasha/commit/45995b8e4e90cae3b1a7b7308493c9c9d52a1221))

## [3.28.7](https://github.com/Celasha/Toolasha/compare/v3.28.6...v3.28.7) (2026-11-03)

### Bug Fixes

- credit ambiguous reflected damage to the only known reflecter, marked as an estimate ([fe52f38](https://github.com/Celasha/Toolasha/commit/fe52f389c11e1e36092e9e3df4e69f0acc9a0ec9))
- credit Combat Live damage-over-time ticks to the player whose ability is running ([67a2bc8](https://github.com/Celasha/Toolasha/commit/67a2bc85737e12d657196de61604b04ba261f439))
- credit reflected damage to the player the monster struck in Combat Live ([9ac09f4](https://github.com/Celasha/Toolasha/commit/9ac09f4ed9cfd2ec6d306be4860f01f25a280a94))

## [3.28.6](https://github.com/Celasha/Toolasha/compare/v3.28.5...v3.28.6) (2026-11-03)

### Bug Fixes

- give each party member their own foldable chart on the Combat Live panel ([8d802a2](https://github.com/Celasha/Toolasha/commit/8d802a26fb02f81b4b2665b5b2d3205052ee893b))
- mention the Task shop in the Chinese shop token value setting text ([1882bee](https://github.com/Celasha/Toolasha/commit/1882beef975f37197d67723766dcb69fa4dcebe1))
- move the Combat Live attribution explanation behind a click-to-open info button ([21531d0](https://github.com/Celasha/Toolasha/commit/21531d0cbc8fdadbad740c02f8b48295f45154a9))
- show value per token and the best redemption in the Task shop too ([cf3ac64](https://github.com/Celasha/Toolasha/commit/cf3ac64ac6cb3cf8e5c74c20e80e86434326f9ac))

## [3.28.5](https://github.com/Celasha/Toolasha/compare/v3.28.4...v3.28.5) (2026-11-02)

### Bug Fixes

- show party members on the Combat Live chart, with foldable players and hideable columns ([63c5387](https://github.com/Celasha/Toolasha/commit/63c5387c2c9d7104c7c1bb8d7da9a6c636c5403a))

## [3.28.4](https://github.com/Celasha/Toolasha/compare/v3.28.3...v3.28.4) (2026-11-02)

### Bug Fixes

- show DPS per player and per ability in the Combat Live damage tables ([b3a8060](https://github.com/Celasha/Toolasha/commit/b3a8060a3480d271d9042978027bad54a1e18f4f))

## [3.28.3](https://github.com/Celasha/Toolasha/compare/v3.28.2...v3.28.3) (2026-11-02)

### Bug Fixes

- hide empty Combat Live table columns until data arrives and call it session time ([54bdcf4](https://github.com/Celasha/Toolasha/commit/54bdcf480e1973fdabf4c5095e280f6647f7005d))

## [3.28.2](https://github.com/Celasha/Toolasha/compare/v3.28.1...v3.28.2) (2026-11-02)

### Bug Fixes

- add DPS and kill time per enemy to the Combat Live enemies table ([598ba7d](https://github.com/Celasha/Toolasha/commit/598ba7d4756c7a73c9fdd5ce306d097acf662a9f))

## [3.28.1](https://github.com/Celasha/Toolasha/compare/v3.28.0...v3.28.1) (2026-11-02)

### Bug Fixes

- make the Combat Live hit tape bars thicker so they read at a glance ([6b03fcc](https://github.com/Celasha/Toolasha/commit/6b03fcccba1feea36917e0a436292cbfed47cbcb))

## [3.28.0](https://github.com/Celasha/Toolasha/compare/v3.27.0...v3.28.0) (2026-11-02)

### Features

- make Combat Live sections collapsible and remember which are folded ([11aa92f](https://github.com/Celasha/Toolasha/commit/11aa92fbe50707c5371acc9221055d676357874b))

## [3.27.0](https://github.com/Celasha/Toolasha/compare/v3.26.1...v3.27.0) (2026-11-02)

### Features

- add a hit tape and ability bar DPS chart to the Combat Live damage tab ([9d6bc7c](https://github.com/Celasha/Toolasha/commit/9d6bc7ca030b451427cfecd07bde51507d5608c8))

## [3.26.1](https://github.com/Celasha/Toolasha/compare/v3.26.0...v3.26.1) (2026-11-02)

### Bug Fixes

- record new_battle baselines and label an unknown prepared ability as unknown ([d11b8dd](https://github.com/Celasha/Toolasha/commit/d11b8dd3d36cd358e705d27638bd62215bb56292))

## [3.26.0](https://github.com/Celasha/Toolasha/compare/v3.25.4...v3.26.0) (2026-11-02)

### Features

- add Combat Live panel with party damage, damage taken and mana meters ([71f9dd0](https://github.com/Celasha/Toolasha/commit/71f9dd071bf5ce614ef72078e486aafe263015fa))

### Bug Fixes

- attribute Combat Live damage and mana by the ability that actually ran ([6b242e8](https://github.com/Celasha/Toolasha/commit/6b242e8283e00f117c82b3a507754e7856ad9a64))
- move Combat Live into the UI2 bundle to keep the Combat library under the [@require](https://github.com/require) cap ([2cae696](https://github.com/Celasha/Toolasha/commit/2cae6967970746fd1b0844d5388b875b527c6438))
- split the combat simulator into its own library to keep bundles under the [@require](https://github.com/require) cap ([2df46c0](https://github.com/Celasha/Toolasha/commit/2df46c09a2cbacecde3f828811d6c2bc04618e7a))
- stop dropping battle_updated messages in the WebSocket dedup ([f1706bb](https://github.com/Celasha/Toolasha/commit/f1706bb21181362c16dff109f475e856b432f78d))

### Code Refactoring

- move shared dungeon key and shrine tables out of the combat sim adapter ([3e3faee](https://github.com/Celasha/Toolasha/commit/3e3faee1bcb67f73fe571bcdc1ab1142a8cd2ca1))

## [3.25.4](https://github.com/Celasha/Toolasha/compare/v3.25.3...v3.25.4) (2026-10-31)

### Bug Fixes

- add untradable cloaks, editable item costs and a catalyst choice to the Philo Gamba calculator ([d70765d](https://github.com/Celasha/Toolasha/commit/d70765d20610b1a5753ffd707686a42baa3be3c7))
- cache untradable cape enhancement values so net worth recalculation stops stuttering ([1eaef35](https://github.com/Celasha/Toolasha/commit/1eaef35aa4adf730de8f66c77a4cef6f72da2917))

## [3.25.3](https://github.com/Celasha/Toolasha/compare/v3.25.2...v3.25.3) (2026-10-30)

### Bug Fixes

- stop opening the Marketplace for untradable items ([8f62639](https://github.com/Celasha/Toolasha/commit/8f626392b79d7291f4afb59aa8883ef48228247b))

## [3.25.2](https://github.com/Celasha/Toolasha/compare/v3.25.1...v3.25.2) (2026-10-29)

### Bug Fixes

- include the guild shrine speed in the quick-input panel's speed total and base time ([35d1d66](https://github.com/Celasha/Toolasha/commit/35d1d66dbb60ec778633e83f19020e37d747f4fa))

## [3.25.1](https://github.com/Celasha/Toolasha/compare/v3.25.0...v3.25.1) (2026-10-29)

### Bug Fixes

- include saved combat loadouts in the Metz simulator export ([6f4942d](https://github.com/Celasha/Toolasha/commit/6f4942d5796bfe745d594d45eadf179d765fdbe7))
- use the saved loadout for the quick-input panel's speed, efficiency and queue sizing ([03c2e55](https://github.com/Celasha/Toolasha/commit/03c2e55c819388f141fa9f5bbd01c992da9066fc))

## [3.25.0](https://github.com/Celasha/Toolasha/compare/v3.24.5...v3.25.0) (2026-10-29)

### Features

- add Scroll Planner to plan and step through opening Labyrinth scrolls ([bc0c9ce](https://github.com/Celasha/Toolasha/commit/bc0c9ce5e5a268c6765262a822328c9f77577011))
- show value per token and the best redemption in the Dungeon and Labyrinth shops ([c8aa801](https://github.com/Celasha/Toolasha/commit/c8aa801d8a28cd8297395136cd599e9a069b471b))

### Bug Fixes

- render the sell-order header icon as a color emoji instead of a grey text glyph ([a971e1c](https://github.com/Celasha/Toolasha/commit/a971e1c82b6d818b77ced1b132aea0735b9d3670))
- show the offline limit for queues that end in infinite combat ([b3506e9](https://github.com/Celasha/Toolasha/commit/b3506e9d4b9e594adde88386a7a7d33a8aee198c))
- treat the Chimerical Quiver and Enchanted Cloak as untradable capes ([ef52458](https://github.com/Celasha/Toolasha/commit/ef524589a518fc6ad2f7b5795e4d0b0d9b3dbca5))
- value untradable capes in alchemy, enhancement, networth and chests ([b440259](https://github.com/Celasha/Toolasha/commit/b440259cd2fd44b2db79e66ae44629c84ede07b8))

## [3.24.5](https://github.com/Celasha/Toolasha/compare/v3.24.4...v3.24.5) (2026-10-26)

### Bug Fixes

- match item tooltip table precision to the enhancement tooltip and compact large counts ([0b90457](https://github.com/Celasha/Toolasha/commit/0b9045747661a577fd7617142ddcc2b5249dc2e8))

## [3.24.4](https://github.com/Celasha/Toolasha/compare/v3.24.3...v3.24.4) (2026-10-25)

### Bug Fixes

- add a help hint explaining the Loot Luck rating ([9d980f7](https://github.com/Celasha/Toolasha/commit/9d980f7c1832276adcb5523888de76bcfe73b816))
- stop rewriting unchanged action tile stats and re-attaching sorted tiles ([f83d881](https://github.com/Celasha/Toolasha/commit/f83d88104b47cc188886ce7d35b007c3c3eb1d8e))

## [3.24.3](https://github.com/Celasha/Toolasha/compare/v3.24.2...v3.24.3) (2026-10-24)

### Bug Fixes

- let tooltip craft cost include crafting sub-materials, with a setting ([6a2f113](https://github.com/Celasha/Toolasha/commit/6a2f113cc31a452b58277b12772602d938d1d202))
- price Combat Stats with the profit pricing mode; key pricing mode only prices keys ([94fee1e](https://github.com/Celasha/Toolasha/commit/94fee1eebef2ecdea0d9c27fa318a814ca695161))
- show market tax in Combat Stats and drop the duplicate Actual Profit/day ([f0de4aa](https://github.com/Celasha/Toolasha/commit/f0de4aa0718744207957dd08b06367c1f12c16ce))
- use the item tooltip's craft cost for the enhancement path base item ([3d869ac](https://github.com/Celasha/Toolasha/commit/3d869ac170181fb07fb98f9e1e43769c72038176))

## [3.24.2](https://github.com/Celasha/Toolasha/compare/v3.24.1...v3.24.2) (2026-10-24)

### Bug Fixes

- honor the enhancement path base item crafting cost setting ([61675ed](https://github.com/Celasha/Toolasha/commit/61675ed87f5be1c6d471e55dd616e1ca9c6e0b79))
- move Labyrinth Buy Supplies button onto the Supplies label row ([e9945fe](https://github.com/Celasha/Toolasha/commit/e9945fee1017b029fbe14acfffa2a1d0377b10fa))

## [3.24.1](https://github.com/Celasha/Toolasha/compare/v3.24.0...v3.24.1) (2026-10-24)

### Bug Fixes

- show Labyrinth attempt number in skilling rooms ([8a6262f](https://github.com/Celasha/Toolasha/commit/8a6262ff7fddb4da5e1df9e3352697931e97131e))

## [3.24.0](https://github.com/Celasha/Toolasha/compare/v3.23.0...v3.24.0) (2026-10-24)

### Features

- compute Loot Luck for the whole current run from battleId ([#779](https://github.com/Celasha/Toolasha/issues/779)) ([8db0795](https://github.com/Celasha/Toolasha/commit/8db07951c125572fbd5e136dfe5eb2291ba4f22b))

## [3.23.0](https://github.com/Celasha/Toolasha/compare/v3.22.5...v3.23.0) (2026-10-24)

### Features

- add a Labyrinth room grid size control ([fbecd34](https://github.com/Celasha/Toolasha/commit/fbecd3412361bcb00ee3ea13e032122c3ebebba4))

## [3.22.5](https://github.com/Celasha/Toolasha/compare/v3.22.4...v3.22.5) (2026-10-22)

### Bug Fixes

- reconcile consumable tracking against battle snapshots ([a68437e](https://github.com/Celasha/Toolasha/commit/a68437eb7a7cafd74c4cdc437d99845b2065900a))

## [3.22.4](https://github.com/Celasha/Toolasha/compare/v3.22.3...v3.22.4) (2026-10-20)

### Bug Fixes

- sum remaining kills for same-monster tasks in zone task progress ([1c7275e](https://github.com/Celasha/Toolasha/commit/1c7275e99b72e42fb7c56e933383c4d12bdf233c))

## [3.22.3](https://github.com/Celasha/Toolasha/compare/v3.22.2...v3.22.3) (2026-10-20)

### Bug Fixes

- size the Max button from game data in Community Buff dialogs ([de5af8d](https://github.com/Celasha/Toolasha/commit/de5af8d8c2bd4d27baa6875094e78c60fb2ba0e2))
- value untradeable drops in chest and crate tooltips through shop prices ([ce7384c](https://github.com/Celasha/Toolasha/commit/ce7384c96fbc629e1854bd734a228e82701b4305))

### Miscellaneous Chores

- add temporary consumable tracking diagnostics for [#803](https://github.com/Celasha/Toolasha/issues/803) ([681c6f0](https://github.com/Celasha/Toolasha/commit/681c6f0140bbfe9cdba9a46fe0792e81b2309e9b))

## [3.22.2](https://github.com/Celasha/Toolasha/compare/v3.22.1...v3.22.2) (2026-10-19)

### Bug Fixes

- make token tooltips follow the pricing mode price side ([1f8eb53](https://github.com/Celasha/Toolasha/commit/1f8eb533b75b9ea5a6d424c34305ad5302eb59b4))
- show full thousands in the token shop tooltip Value column ([f32b435](https://github.com/Celasha/Toolasha/commit/f32b435f60d184a985cbbffc062d09cc1a2b7dd4))

## [3.22.1](https://github.com/Celasha/Toolasha/compare/v3.22.0...v3.22.1) (2026-10-18)

### Bug Fixes

- value held guild credits in net worth, inventory totals and tooltips ([e718545](https://github.com/Celasha/Toolasha/commit/e718545ddd9ab0e81ae6b712f64b92f78bd61288))

## [3.22.0](https://github.com/Celasha/Toolasha/compare/v3.21.4...v3.22.0) (2026-10-17)

### Features

- add setting to leave untradeable drops out of openable analytics valuation ([c47bcf9](https://github.com/Celasha/Toolasha/commit/c47bcf9f2e31128b69a640c640cc430070505be1))

### Bug Fixes

- run labyrinth clear-rate sims by attempt count across several workers ([7a80c86](https://github.com/Celasha/Toolasha/commit/7a80c863c32947a666207018474b20a7e41f6cd4))

### Documentation

- require approval and a proposed message before feat commits ([05e1c8b](https://github.com/Celasha/Toolasha/commit/05e1c8b65e594a41c6a8638efbb5c7fbaeecbd87))

## [3.21.4](https://github.com/Celasha/Toolasha/compare/v3.21.3...v3.21.4) (2026-10-17)

### Bug Fixes

- clamp number settings to their range and sync the labyrinth sim hours box ([8a78387](https://github.com/Celasha/Toolasha/commit/8a78387cdcd201a27144ae53308b3d6b7faefad4))

### Miscellaneous Chores

- remove labyrinth sim timing console log ([329b156](https://github.com/Celasha/Toolasha/commit/329b156e5d7835a84f88854c481d53155c4a825a))

## [3.21.3](https://github.com/Celasha/Toolasha/compare/v3.21.2...v3.21.3) (2026-10-17)

### Bug Fixes

- clarify that the rare gathering drops setting applies to item tooltips ([520d51a](https://github.com/Celasha/Toolasha/commit/520d51a422c49ae62cb90596efc96b08442a4633))
- use a longer default labyrinth sim and skip full-length sims on clear-cut rooms ([715020f](https://github.com/Celasha/Toolasha/commit/715020f82f67a11bfb6ae6964e5cfab36c02c4eb))

## [3.21.2](https://github.com/Celasha/Toolasha/compare/v3.21.1...v3.21.2) (2026-10-16)

### Bug Fixes

- add a toggle to split Labyrinth runs in the Loot & XP Log analytics ([37581a0](https://github.com/Celasha/Toolasha/commit/37581a0876e5656f20135bd1bd7b030aaaa64ee3))
- explain how shop-valued items are priced in the Opened Loot modal ([f0a338c](https://github.com/Celasha/Toolasha/commit/f0a338c9bd796105687630f282108d6576281439))
- match milkywayidle.com without www in the production script header ([4dc8951](https://github.com/Celasha/Toolasha/commit/4dc8951420c897723b1cc106fb1b2f3296f4c671))

## [3.21.1](https://github.com/Celasha/Toolasha/compare/v3.21.0...v3.21.1) (2026-10-15)

### Bug Fixes

- improve labyrinth clear rate readability and drop tildes from times ([58bd79a](https://github.com/Celasha/Toolasha/commit/58bd79a2ecb8a2dfaafc8ed33a356484d16f1921))
- include house and room in the upgrade costs setting label so search finds it ([7107251](https://github.com/Celasha/Toolasha/commit/71072516094872b5ebc097f4671c53856d2e8ebc))
- let the settings color hex box accept typed values ([a3e93bf](https://github.com/Celasha/Toolasha/commit/a3e93bff302f4ad8d6c8010b490a41353e990f9b))
- place token shop buttons at the top of the item menu ([0cf2ea9](https://github.com/Celasha/Toolasha/commit/0cf2ea9e9b779f5a4a2008d58ad9dd96b902ef50))
- warm the jsDelivr cache on release and show a banner when libraries fail to load ([99abeda](https://github.com/Celasha/Toolasha/commit/99abeda43aa09012a819ed5bbf9485497d64df55))

## [3.21.0](https://github.com/Celasha/Toolasha/compare/v3.20.1...v3.21.0) (2026-10-15)

### Features

- add Brynless Mode to hide the BO/SO icons in the header order totals ([6108f62](https://github.com/Celasha/Toolasha/commit/6108f62b4a9dd0ca9ce1de5b13a32eb90168781e))

## [3.20.1](https://github.com/Celasha/Toolasha/compare/v3.20.0...v3.20.1) (2026-10-15)

### Tests

- cover the Labyrinth monster stabDamage penalty ([f226ff2](https://github.com/Celasha/Toolasha/commit/f226ff292a6995065998cf69078fef61d1089cf8))

### Continuous Integration

- fix the Discord topic step losing its script after the releases-branch switch ([5efa953](https://github.com/Celasha/Toolasha/commit/5efa95377d1c1fd67c912aea8ee2fa2389b63cbf))

## [3.20.0](https://github.com/Celasha/Toolasha/compare/v3.19.0...v3.20.0) (2026-10-15)

### Features

- add the View Guild Shop button to guild credit item menus ([57ff6a6](https://github.com/Celasha/Toolasha/commit/57ff6a6c77fb3d38e7a935930f6fff4779c5ce4d))

### Miscellaneous Chores

- log labyrinth room sim attempts and wall-clock time ([d529cb0](https://github.com/Celasha/Toolasha/commit/d529cb02284ec0e1535485a4cf3e6a5b68494dad))

## [3.19.0](https://github.com/Celasha/Toolasha/compare/v3.18.1...v3.19.0) (2026-10-15)

### Features

- add View Shop buttons to the item menus of dungeon, labyrinth, task and guild tokens ([8cd7c49](https://github.com/Celasha/Toolasha/commit/8cd7c4902ca7b0e1eb803e185d7ea1747692fcde))
- show how long dungeon entry keys will last in the dungeon tracker ([e82a2a2](https://github.com/Celasha/Toolasha/commit/e82a2a2aaa44b13b0836cf1793d2ad6604c1cc65))

### Continuous Integration

- set the Discord #general topic to the new version after each release ([82d758e](https://github.com/Celasha/Toolasha/commit/82d758e9576c128f08ca0588be44bf4fb644272a))

## [3.18.1](https://github.com/Celasha/Toolasha/compare/v3.18.0...v3.18.1) (2026-10-15)

### Bug Fixes

- make the guild credit exchange advisor compare against a real market item ([81322f1](https://github.com/Celasha/Toolasha/commit/81322f1c4da2d4172a972cea8a6522bfc22c91e4))

## [3.18.0](https://github.com/Celasha/Toolasha/compare/v3.17.0...v3.18.0) (2026-10-15)

### Features

- support the milkywayidlecn.com China mirror ([63e5e76](https://github.com/Celasha/Toolasha/commit/63e5e7605a5a32e973ab51d8f93814eff3f8b1c7))

### Bug Fixes

- apply the black text border setting to the sidebar XP/hr rate ([4f667cd](https://github.com/Celasha/Toolasha/commit/4f667cdd08d58cad643066790ab80cef87c310e2))
- drop the emoji coin tile from the inventory net worth row ([a3948ed](https://github.com/Celasha/Toolasha/commit/a3948ed5cdce71d5e5342c5d7b1dcfc694f4d838))
- explain how combat consumable rate and remaining time are derived ([fb07440](https://github.com/Celasha/Toolasha/commit/fb07440fce2dc697bd6020aac3804bccdee93804))
- let the labyrinth live clear chance run without the room-tile calculator ([0ce01d6](https://github.com/Celasha/Toolasha/commit/0ce01d6c846da5f162885d4bd4a707220f2d9319))
- list All first in the market filter max level dropdown ([b97e5c2](https://github.com/Celasha/Toolasha/commit/b97e5c282a7b8a3a3522e7b46a2cef1e9af0419e))
- start labyrinth monster abilities at a fixed half cooldown ([7cfb468](https://github.com/Celasha/Toolasha/commit/7cfb46839ddc2dd9aa6fa6d7507474083644b24c))

## [3.17.0](https://github.com/Celasha/Toolasha/compare/v3.16.0...v3.17.0) (2026-10-13)

### Features

- add a catalyst what-if picker to the Alchemy Profitability section ([54fef73](https://github.com/Celasha/Toolasha/commit/54fef73d16b49a469373c7681ab3173dbd7afc38))
- add the Missing Mats Marketplace button and Return tab to the Alchemy panel ([091f6f2](https://github.com/Celasha/Toolasha/commit/091f6f259b8083d283165cff03fc2dbeec8c6058))
- warn with a refresh banner when character data never arrives ([7957c8d](https://github.com/Celasha/Toolasha/commit/7957c8d2504033be84e4b67c554c34aa793df9b2))

### Bug Fixes

- count coin cost against the budget calculator budget ([e272369](https://github.com/Celasha/Toolasha/commit/e272369f30ccfc2b0ef74b836ca635cd6d76fdc1))
- fill the Alchemy Repeat input from the Level Progress target level ([faa06b3](https://github.com/Celasha/Toolasha/commit/faa06b3f71e9f31b285ba18444cd4d9aeec1afcb))
- keep the first breakpoint cost on grouped skilling optimizer tiers ([bca5e84](https://github.com/Celasha/Toolasha/commit/bca5e8402488fdff07efa43577f228b2e2bb2953))
- **labyrinth:** shorten live clear-chance text so it fits the compact action bar ([5776195](https://github.com/Celasha/Toolasha/commit/577619536cb33650d083ca173940093575ffffb1))
- log a full self-contained report when marketplace tabs are torn down ([12b71f3](https://github.com/Celasha/Toolasha/commit/12b71f3e23cdfd3d0edbffc0b62ca939730b07c4))
- make the Alchemy panel honor the action speed & time and level progress settings ([44615d5](https://github.com/Celasha/Toolasha/commit/44615d5a3fe65eb8ac6c809ef9967594cdff0f7f))
- **networth:** follow the accent color for gold and net worth values ([3f8d41d](https://github.com/Celasha/Toolasha/commit/3f8d41d4c02b961b8806aba71fecd4977aa2123b))
- **networth:** use the configured gold color instead of a hardcoded amber ([0ac0083](https://github.com/Celasha/Toolasha/commit/0ac00837590431f8bdc62560fb072261b62de01e))
- point queued completion setting at the global time format ([78f2d84](https://github.com/Celasha/Toolasha/commit/78f2d8427c6ee75004daac805e47dcbd2b118c51))
- respect disabled settings for four ungated features ([971f74f](https://github.com/Celasha/Toolasha/commit/971f74fd5cb1572b9fc441cec0aedcb8b3287cf0))
- use the saved alchemy loadout in the tooltip and pinned page ([4bc7450](https://github.com/Celasha/Toolasha/commit/4bc74504742c880db1a696c8d55bef59dc612b83))

## [3.16.0](https://github.com/Celasha/Toolasha/compare/v3.15.1...v3.16.0) (2026-10-12)

### Features

- add level-aware filtering to Alchemy Best Items ([e9440df](https://github.com/Celasha/Toolasha/commit/e9440dffd2e77d883fb375c6bd2773b8cacb4010))
- **networth:** modernize net worth panel layout ([#784](https://github.com/Celasha/Toolasha/issues/784)) ([aaa03dc](https://github.com/Celasha/Toolasha/commit/aaa03dc31ded952f752c22542ede444d2fd06d13))
- **openable-analytics:** price task tokens through their chests' expected value ([#770](https://github.com/Celasha/Toolasha/issues/770)) ([b4f1627](https://github.com/Celasha/Toolasha/commit/b4f1627fea6c5954d7203c3b8b4b5d20ed097bfb))
- show percentile-based fight estimates for zone combat tasks ([e4343bf](https://github.com/Celasha/Toolasha/commit/e4343bfe7f075a0a2a7477cc6f9d59c7c2d5633c))

### Bug Fixes

- capture mutation trail and per-tab breakdown for marketplace tab teardown ([1cc1423](https://github.com/Celasha/Toolasha/commit/1cc142377687b93bad1f19948c1a9247d15da714))
- clear the Action Bar profit line when the action changes to one with no profit ([e64410a](https://github.com/Celasha/Toolasha/commit/e64410a1f93758631fc37e891e54cb3ae91f09d4))
- default Alchemy Best Items level pre-fill to off ([126d864](https://github.com/Celasha/Toolasha/commit/126d86484cef4ce60c9841ba286b45cc982edd98))
- **market:** single-line order totals + icon tile header restyle ([#781](https://github.com/Celasha/Toolasha/issues/781)) ([2708e5a](https://github.com/Celasha/Toolasha/commit/2708e5ac53846ab80267ad37dbe871625efd2c58))
- match milkywayidle.com without www so the script loads on the apex domain ([d9b6798](https://github.com/Celasha/Toolasha/commit/d9b6798ee46eae1387327e7e4e6d57a80c81c0da))
- polish Log tab age colors, add category badges, and chat message spacing ([#774](https://github.com/Celasha/Toolasha/issues/774) follow-up) ([ee19721](https://github.com/Celasha/Toolasha/commit/ee1972193e98b03651acdd0ef567463cb073fdd1))
- remove dead actionPanel_totalTime setting ([364e13e](https://github.com/Celasha/Toolasha/commit/364e13e14caf00f753e454d9da22d74acd30f81d))
- value openable containers by expected value in Combat Summary revenue ([9191a56](https://github.com/Celasha/Toolasha/commit/9191a565b3afb8f88ba6e088b516b4e197d9f45b))
- wire the actionQueue setting to actually gate queue time display ([95219cc](https://github.com/Celasha/Toolasha/commit/95219cc51e1f6cc372faa9a2354fed2c3134be39))

## [3.15.1](https://github.com/Celasha/Toolasha/compare/v3.15.0...v3.15.1) (2026-10-12)

### Bug Fixes

- add missing locale strings for shop max-buy-button setting ([57d0131](https://github.com/Celasha/Toolasha/commit/57d01314d92f82b25f0353c2b96974401e139d36))
- log diagnostic detail when the marketplace cleanup watchdog tears down custom tabs ([66bedaf](https://github.com/Celasha/Toolasha/commit/66bedaf062c4a52296ba5e4255900a0f9ebd15d8))

## [3.15.0](https://github.com/Celasha/Toolasha/compare/v3.14.0...v3.15.0) (2026-10-11)

### Features

- **chat:** show dates and age-based color in notification log timestamps ([19ddc31](https://github.com/Celasha/Toolasha/commit/19ddc31b2adae82f8998de5516bf307cb5ab6e4f))

### Bug Fixes

- **core:** expose settings-schema template helpers on the Core library ([20b4989](https://github.com/Celasha/Toolasha/commit/20b4989ff3e558e7f259f5432ce7bcb9a6a3769a))
- **tasks:** keep combat task estimates accurate as progress changes ([f2015d6](https://github.com/Celasha/Toolasha/commit/f2015d6da494994b96524fc5cef47197f00682f7))

## [3.14.0](https://github.com/Celasha/Toolasha/compare/v3.13.0...v3.14.0) (2026-10-11)

### Features

- **settings:** locale-aware combat stats chat template defaults ([#773](https://github.com/Celasha/Toolasha/issues/773)) ([111b123](https://github.com/Celasha/Toolasha/commit/111b1237936bcefe38f9c55278e6b81ee67db6a9))

### Bug Fixes

- **i18n:** bilingual matching for game item search (price overrides, alchemy best-items, custom tabs) ([#772](https://github.com/Celasha/Toolasha/issues/772)) ([db33eb4](https://github.com/Celasha/Toolasha/commit/db33eb4b101122bd9a245f9f9f5b67922e600d66))
- **i18n:** localize marketplace material tab badges ([#769](https://github.com/Celasha/Toolasha/issues/769)) ([05e0c24](https://github.com/Celasha/Toolasha/commit/05e0c2414e14b389f98685e1d51e73e784ac3198))
- resolve chat-timestamp day/month ambiguity causing bogus run durations ([5e68c9e](https://github.com/Celasha/Toolasha/commit/5e68c9e661a427d0586ac9c1042a609d8028cef3))

## [3.13.0](https://github.com/Celasha/Toolasha/compare/v3.12.0...v3.13.0) (2026-10-11)

### Features

- **openable-analytics:** resolve indirect exchange prices for unpriceable items so Luck stays computable ([#761](https://github.com/Celasha/Toolasha/issues/761)) ([f8b860b](https://github.com/Celasha/Toolasha/commit/f8b860bbbba77c8e777f6e92ce2bd342f16565fc))
- **risk-of-ruin:** suggest a proxy price for protection-item substitute drops ([3f14191](https://github.com/Celasha/Toolasha/commit/3f14191c6f2679cd3481442c676f01eda7d023dc))

### Bug Fixes

- **dungeon-tracker:** parse chat timestamps combining a hyphen date with AM/PM ([ff3696f](https://github.com/Celasha/Toolasha/commit/ff3696f9a526dc6e4d8f670a44fd437be3bc6fa9))
- **i18n:** localize formatRelativeTime edge cases (Just now / 30+ days) ([#765](https://github.com/Celasha/Toolasha/issues/765)) ([c0273a5](https://github.com/Celasha/Toolasha/commit/c0273a5de999b40c468479893847c00334133ec2))
- **market:** attribute sell-depth cost by each item's EV share, not full cost ([8ab9609](https://github.com/Celasha/Toolasha/commit/8ab9609af26ee9a832cf60a17a60dc4cf6ba4401))
- **openable-analytics:** self-heal aggregates from under-priced history so transient gaps don't freeze Luck forever ([#762](https://github.com/Celasha/Toolasha/issues/762)) ([277f9d7](https://github.com/Celasha/Toolasha/commit/277f9d718403250c3ca97bf9b163626f50c31ca5))
- **shop:** style the Max buy button and scope its Buy-button oracle correctly ([9cb6b3f](https://github.com/Celasha/Toolasha/commit/9cb6b3feb56dda968e3a7bf4ab5a36c5cdf2a515))

## [3.12.0](https://github.com/Celasha/Toolasha/compare/v3.11.0...v3.12.0) (2026-10-11)

### Features

- instant-open task statistics, multicolumn layout, planet merge & zone-select jump fix ([#758](https://github.com/Celasha/Toolasha/issues/758)) ([7faf1db](https://github.com/Celasha/Toolasha/commit/7faf1db5fe17627274c21f6e534f3fbe91c89792))
- **openable-analytics:** show dungeon entry key cost and net profit ([8d282c8](https://github.com/Celasha/Toolasha/commit/8d282c84b9aa46b36476699536684a737908adf2))

### Bug Fixes

- **i18n:** follow official in-game names for Labyrinth supplies and localize loot log action categories ([#760](https://github.com/Celasha/Toolasha/issues/760)) ([429e7ef](https://github.com/Celasha/Toolasha/commit/429e7ef9da0556fa01cedf37e35f6e32d136051b))

## [3.11.0](https://github.com/Celasha/Toolasha/compare/v3.10.1...v3.11.0) (2026-10-10)

### Features

- **labyrinth:** show expected XP on enhancing and combat room tooltips ([aff1e02](https://github.com/Celasha/Toolasha/commit/aff1e026250f18201fe3e89db958f1c33f0aed3f))

### Bug Fixes

- **actions:** stop queue-edit-menu delete button stranding left on wrap ([68d86cb](https://github.com/Celasha/Toolasha/commit/68d86cbce37264f26b7c0b6d60628de25f52dfe7))

## [3.10.1](https://github.com/Celasha/Toolasha/compare/v3.10.0...v3.10.1) (2026-10-10)

### Bug Fixes

- **labyrinth:** repaint missing-supplies badge text after a purchase ([225f113](https://github.com/Celasha/Toolasha/commit/225f113e3470105b37c860e9e89562cd6622e61b))
- **loot-log:** stop Total XP/Value freezing on still-in-progress rows ([4fe8e8b](https://github.com/Celasha/Toolasha/commit/4fe8e8bc11fd3fb6b0bfeb0a2573f48627d510d5))
- **market:** resolve riskOfRuinUI lazily to stop duplicate singleton in market bundle ([c8b0717](https://github.com/Celasha/Toolasha/commit/c8b07178951383413d5ec162a15ef762b0bd18d6))

### Miscellaneous Chores

- pin supported Node range to guard against Node &gt;=26's localStorage shim ([7fb27d9](https://github.com/Celasha/Toolasha/commit/7fb27d9553cb91501729ad99ac26134db17fbe91))

## [3.10.0](https://github.com/Celasha/Toolasha/compare/v3.9.1...v3.10.0) (2026-10-10)

### Features

- add Max buy button to Shop, Task Shop, Labyrinth Shop, and Cowbell Store ([4c534e2](https://github.com/Celasha/Toolasha/commit/4c534e2064983968ffa530d685114fe1fc48b017))

### Bug Fixes

- **chat:** resolve mention channel display names via game localization ([#757](https://github.com/Celasha/Toolasha/issues/757)) ([bc5a2b8](https://github.com/Celasha/Toolasha/commit/bc5a2b8ee2fdc8baf4080218112addbc1bb326db))
- match chat 24hr timestamp date separator to Market date/time settings ([eb32ffc](https://github.com/Celasha/Toolasha/commit/eb32ffccc4c8cc30e599dda3f16dcd9fd92ef473))

### Tests

- add regression tests for [#750](https://github.com/Celasha/Toolasha/issues/750) zh display fixes ([#756](https://github.com/Celasha/Toolasha/issues/756)) ([e895091](https://github.com/Celasha/Toolasha/commit/e895091dcc3c11554d186739a1df7abd6d250085))

## [3.9.1](https://github.com/Celasha/Toolasha/compare/v3.9.0...v3.9.1) (2026-10-09)

### Bug Fixes

- strip all skilling-tool slots from Metz combat sim export ([ed4b61f](https://github.com/Celasha/Toolasha/commit/ed4b61f44e4a30c67918ad97056f917df8edb561))

## [3.9.0](https://github.com/Celasha/Toolasha/compare/v3.8.1...v3.9.0) (2026-10-09)

### Features

- add per-zone combat task progress to Task Statistics (closes [#751](https://github.com/Celasha/Toolasha/issues/751)) ([afad06e](https://github.com/Celasha/Toolasha/commit/afad06e56fc0585750d20844b5f0e8bc7f28528e))
- **i18n:** extend DOM-literal gate with data-flow blind-spot detection ([#749](https://github.com/Celasha/Toolasha/issues/749)) ([ad72fee](https://github.com/Celasha/Toolasha/commit/ad72fee2467abb9b01c101b534db8e0118f1a45a))

### Bug Fixes

- **i18n:** dual-match localized titles in ability book calculator ([#748](https://github.com/Celasha/Toolasha/issues/748)) ([ded492a](https://github.com/Celasha/Toolasha/commit/ded492a9d056d397bb8ddd921732c254f05454a4))
- **i18n:** match localized names in name/HRID lookups, queue times and reroll tracker ([#750](https://github.com/Celasha/Toolasha/issues/750)) ([9973259](https://github.com/Celasha/Toolasha/commit/9973259fe76e25ecf580510815ed4ac87241fae4))
- keep cross-domain combat sim export in sync with live character data ([acf9909](https://github.com/Celasha/Toolasha/commit/acf9909327e16dc2d5c5853bff00b8844b2d17a2))

## [3.8.1](https://github.com/Celasha/Toolasha/compare/v3.8.0...v3.8.1) (2026-10-09)

### Bug Fixes

- stop Toolasha's inventory tab layout from swallowing other userscripts' elements ([9abedce](https://github.com/Celasha/Toolasha/commit/9abedce1f1457beee8414c845f25ada4fb55fca7))

## [3.8.0](https://github.com/Celasha/Toolasha/compare/v3.7.2...v3.8.0) (2026-10-09)

### Features

- add Craftable sort mode to action panel sort cycle ([da9c09f](https://github.com/Celasha/Toolasha/commit/da9c09faeb008222b5d1ffa1a97eef557ef03f0c))

### Bug Fixes

- honor number-format precision setting for enhancement tooltip prices ([5083070](https://github.com/Celasha/Toolasha/commit/5083070159b0c30dadb5a9337567290f1ce5ac46))
- **i18n:** add localized item names to tooltip HRID lookup maps ([#747](https://github.com/Celasha/Toolasha/issues/747)) ([56a88ff](https://github.com/Celasha/Toolasha/commit/56a88ffb19ae6e7ff96248c57bdddfe9af0dbf41))
- show per-credit cost, not per-exchange cost, for Guild Token row ([94ace8e](https://github.com/Celasha/Toolasha/commit/94ace8ee78a9a50b81dd81bbab66a9ca0730732b))

## [3.7.2](https://github.com/Celasha/Toolasha/compare/v3.7.1...v3.7.2) (2026-10-09)

### Bug Fixes

- price enhancement base item via the full crafting plan, split craft/enhance cost ([8bfbfc6](https://github.com/Celasha/Toolasha/commit/8bfbfc60d9b770d16a2a0631805d0e12f90fd1ff))

## [3.7.1](https://github.com/Celasha/Toolasha/compare/v3.7.0...v3.7.1) (2026-10-09)

### Bug Fixes

- dedupe Loot & XP Log history by entry identity, not characterActionId ([f3608f0](https://github.com/Celasha/Toolasha/commit/f3608f0ddf515d423daf45723e045869bcc77653))
- **i18n:** strip leaked i18n namespace residue from chat marker prefixes ([#743](https://github.com/Celasha/Toolasha/issues/743)) ([b467e4b](https://github.com/Celasha/Toolasha/commit/b467e4bf612555995c4e7afee3999863474ad529))
- match trailing space the client bakes into chat timestamp spans ([2787725](https://github.com/Celasha/Toolasha/commit/2787725e85df524387962de54d117181f137444b))

### Build System

- dev, build. ([b467e4b](https://github.com/Celasha/Toolasha/commit/b467e4bf612555995c4e7afee3999863474ad529))

## [3.7.0](https://github.com/Celasha/Toolasha/compare/v3.6.3...v3.7.0) (2026-10-08)

### Features

- add 24-hour chat timestamp reformatting ([b00a82c](https://github.com/Celasha/Toolasha/commit/b00a82c843c6f277b6f551122d59fb0253ec5a21))
- add Buy Missing Labyrinth Supplies button ([21d7c4b](https://github.com/Celasha/Toolasha/commit/21d7c4bfb0f39f2d1c6745f1c9e65a8c4d54ecfe))
- add resizable width to dungeon tracker panel ([e2d8452](https://github.com/Celasha/Toolasha/commit/e2d8452ba0b9838ac78f756db452b51348e171a4))
- **i18n:** add Chinese localization and fix 23 zh-client bugs ([24b738e](https://github.com/Celasha/Toolasha/commit/24b738e25f6584523ad9b63a7801e1da0cc729d0))

### Bug Fixes

- correct 6 real bugs in merged Chinese localization (PR [#742](https://github.com/Celasha/Toolasha/issues/742)) ([112f410](https://github.com/Celasha/Toolasha/commit/112f410ce8a7b74640497c77c4ff550d60c84bee))
- stop alchemy history trackers from creating empty sessions on queue reorder ([9c0706f](https://github.com/Celasha/Toolasha/commit/9c0706f92ad67184231204122754944edba9b049))
- stop dungeon tracker panel from overflowing narrow mobile viewports ([8a98494](https://github.com/Celasha/Toolasha/commit/8a98494cf40508cb44a8410d53f1e76924821bcd))
- use non-refined fodder for refined item Philosopher's Mirror path ([a7db4d9](https://github.com/Celasha/Toolasha/commit/a7db4d92535df0baeca85156b22f0ccae44fe099))

### Miscellaneous Chores

- remove dead findExchangeConversion from guild-credit-value ([4e29051](https://github.com/Celasha/Toolasha/commit/4e29051bd6735856893cc6febbc230f926d22582))

## [3.6.3](https://github.com/Celasha/Toolasha/compare/v3.6.2...v3.6.3) (2026-10-07)

### Bug Fixes

- stop labyrinth monster attack speed from compounding each recalc ([8e788a5](https://github.com/Celasha/Toolasha/commit/8e788a5a9029c200dc06fb162e494f1f9ef8cb80))

## [3.6.2](https://github.com/Celasha/Toolasha/compare/v3.6.1...v3.6.2) (2026-10-06)

### Bug Fixes

- correct Metz export's hasMooPass/speedGear and add inParty/skillExperience ([8413f24](https://github.com/Celasha/Toolasha/commit/8413f246e0ff5f64e91d937fa01b4ed4842c649d))
- value dungeon tokens in inventory badges instead of showing none ([542ebcc](https://github.com/Celasha/Toolasha/commit/542ebcc7913443e57ffa0204e4061db687a28a6d))

## [3.6.1](https://github.com/Celasha/Toolasha/compare/v3.6.0...v3.6.1) (2026-10-05)

### Bug Fixes

- resolve the correct skill when injecting time-till-level into skill tooltips ([1911ac8](https://github.com/Celasha/Toolasha/commit/1911ac875b99e3110a8f28b38d51f07f2319bddf))

## [3.6.0](https://github.com/Celasha/Toolasha/compare/v3.5.0...v3.6.0) (2026-10-05)

### Features

- show decompose value alongside price in item tooltips ([b27e70b](https://github.com/Celasha/Toolasha/commit/b27e70ba0428b964dbb332c5934660487f929b18))

### Bug Fixes

- guard every displayed market price against outlier listings ([802dfd0](https://github.com/Celasha/Toolasha/commit/802dfd08b44c13f16a4f59be7b3a52731800ca64))

## [3.5.0](https://github.com/Celasha/Toolasha/compare/v3.4.2...v3.5.0) (2026-10-03)

### Features

- add a sell-tax exclusion toggle for personal-use production ([7282905](https://github.com/Celasha/Toolasha/commit/7282905aca23502f9e4afa53bfbb436b20e3cd0c))
- add marketplace shortcut to the Enhancing protection item picker ([4c4c90b](https://github.com/Celasha/Toolasha/commit/4c4c90b0d433e26e9c2f4f351c38cb24559569f7))

### Bug Fixes

- promote already-abbreviated native loot/XP figures to M/B in the log ([fe1164e](https://github.com/Celasha/Toolasha/commit/fe1164ed90cce51ac85a9e7d4296d9abcbd17f73))
- show Profit (Actual minus key cost) in the Openable Analytics popup ([0182814](https://github.com/Celasha/Toolasha/commit/0182814a01ab6aa8a1a65c0bffe88856907e3ffd))

## [3.4.2](https://github.com/Celasha/Toolasha/compare/v3.4.1...v3.4.2) (2026-10-03)

### Bug Fixes

- scope category totals to the active tab panel's item grids, not inventoryElem's direct children ([ceb6ea8](https://github.com/Celasha/Toolasha/commit/ceb6ea885bb9b6e40c1f25c2b4e552c701b7be48))

## [3.4.1](https://github.com/Celasha/Toolasha/compare/v3.4.0...v3.4.1) (2026-10-02)

### Bug Fixes

- resolve action/skill identity by icon sprite and React props, not translated text ([73de809](https://github.com/Celasha/Toolasha/commit/73de809a4fc172e40fb3acdce05a4984cdfd3c6a))
- translate the settings panel's group titles, labels, and help text to Chinese ([7b6d838](https://github.com/Celasha/Toolasha/commit/7b6d838c38ceac068def68db6192b5bbdf03d8fd))

## [3.4.0](https://github.com/Celasha/Toolasha/compare/v3.3.0...v3.4.0) (2026-10-02)

### Features

- merge the three alchemy history tabs/popups into one ([9841a2c](https://github.com/Celasha/Toolasha/commit/9841a2c52aa6ab380f9161cef2f9933b48eac067))

### Bug Fixes

- require a genuine click to save Apply Skip, keep controls visible while scrolling ([469adfc](https://github.com/Celasha/Toolasha/commit/469adfc5598d86d9b29e1db436ef4256aeb66e8f))
- respect number-format setting in Loot & XP Log, add Total XP ([c6cbe31](https://github.com/Celasha/Toolasha/commit/c6cbe310c5c09c14fab4ceefa592e793426cb7f4))
- visually swap Save into Apply Skip's spot while a save is in flight ([feec3a6](https://github.com/Celasha/Toolasha/commit/feec3a672d812b1b09ea7b94b7e5dcc596892c59))

## [3.3.0](https://github.com/Celasha/Toolasha/compare/v3.2.0...v3.3.0) (2026-10-01)

### Features

- add Export Full Party action to the profile loadout dropdown ([0aed556](https://github.com/Celasha/Toolasha/commit/0aed5564d602c791a809d84cec69b75b61c0e4ab))

### Bug Fixes

- commit input value before Save and pin Apply Skip row order ([fc13638](https://github.com/Celasha/Toolasha/commit/fc136389a42d8ce1ea71a56be1d8101aeb60a5a5))

## [3.2.0](https://github.com/Celasha/Toolasha/compare/v3.1.0...v3.2.0) (2026-10-01)

### Features

- add Clear All and Import Native Categories to inventory tab toolbar ([a0c702a](https://github.com/Celasha/Toolasha/commit/a0c702ab1a7d51c137197cea01a10de87d86ad5c))

### Bug Fixes

- restore white bold text and shadow on labyrinth grid badges ([b052b7c](https://github.com/Celasha/Toolasha/commit/b052b7c6f79d328da4636351a477ea6d088ede18))

## [3.1.0](https://github.com/Celasha/Toolasha/compare/v3.0.0...v3.1.0) (2026-10-01)

### Features

- enhance the inventory "Add to Tab" dropdown ([6f5296b](https://github.com/Celasha/Toolasha/commit/6f5296bd7273c78128100e5f8ec04373c919fc84))

### Bug Fixes

- exclude voluntary cancels from dungeon tracker fail rate ([f0eb30c](https://github.com/Celasha/Toolasha/commit/f0eb30c38e8acd782afc0e4e52fa6244539818bf))
- register dungeonTrackerUI in config features map ([4f00e01](https://github.com/Celasha/Toolasha/commit/4f00e0178946b21855a21ba4eecdc7b6891f061b))
- release stuck Apply Skip button via timeout if confirmation never arrives ([1c9935d](https://github.com/Celasha/Toolasha/commit/1c9935db013ffea7474c5086e705bb96df747f25))
- restore {{var}}-placeholder templates for notification log messages ([6b6e9d5](https://github.com/Celasha/Toolasha/commit/6b6e9d54ed8baff6eb12963ade4ca18ad4ff9644))
- show labyrinth grid clear-rate badges as colored pills ([c8f4a13](https://github.com/Celasha/Toolasha/commit/c8f4a1345b951d8a259b7feccdf60629216724f8))
- update marketplace tax rate from 5% to 4% ([8ef8df9](https://github.com/Celasha/Toolasha/commit/8ef8df9f8675f6a945327bda75bd726fe59b16d3))
- use dark text on labyrinth grid clear-rate pill badges ([c6e6b9b](https://github.com/Celasha/Toolasha/commit/c6e6b9b78b1ff2de053904cbf5b077ce799f1fb6))

## [3.0.0](https://github.com/Celasha/Toolasha/compare/v2.111.3...v3.0.0) (2026-09-30)

### ⚠ BREAKING CHANGES

- marks the v3 milestone. Production library bundles now require toolasha-core.js to expose window.Toolasha.Core.i18n before they load, changing the internal cross-bundle contract — no player-facing behavior changes.

### Features

- add Chinese (zh) localization support ([ccc6f2c](https://github.com/Celasha/Toolasha/commit/ccc6f2cb851ce7de858dc923a0b12cee4bdeefd4))

### Bug Fixes

- complete Chinese localization coverage across ~65 files ([d280346](https://github.com/Celasha/Toolasha/commit/d28034674963382f1cc867f62ac3bfce0150db20))
- externalize i18n as a shared Core singleton to fix oversized combat bundle ([59fbe9a](https://github.com/Celasha/Toolasha/commit/59fbe9ad1749a71e544292364401ff9144860d02))
- restore Toolasha tab grid after game nested inventory categories ([4bd729c](https://github.com/Celasha/Toolasha/commit/4bd729c90bd33a372772879a936c7e0a08e8061b))

## [2.111.3](https://github.com/Celasha/Toolasha/compare/v2.111.2...v2.111.3) (2026-09-25)

### Bug Fixes

- serialize labyrinth combat sim calls to stop concurrent runs cancelling each other ([c14dcee](https://github.com/Celasha/Toolasha/commit/c14dceeb44c9cfe09a240f469184adb93e73c669))

## [2.111.2](https://github.com/Celasha/Toolasha/compare/v2.111.1...v2.111.2) (2026-09-24)

### Bug Fixes

- stop labyrinth grid clear-rate badge text from overflowing ([317a8c2](https://github.com/Celasha/Toolasha/commit/317a8c2615ac401cf71865fe968c5b3c5ed52645))

## [2.111.1](https://github.com/Celasha/Toolasha/compare/v2.111.0...v2.111.1) (2026-09-24)

### Bug Fixes

- add skill-level bulk selection to task reroll protection and auto-reroll ([ac98d8d](https://github.com/Celasha/Toolasha/commit/ac98d8df4e80b52c018b8d49b064e22e2a591a61))
- release per-remount observers/listeners instead of accumulating them ([03a5539](https://github.com/Celasha/Toolasha/commit/03a55395ef2e1b0c2b782a1fd48926c81396df43))

## [2.111.0](https://github.com/Celasha/Toolasha/compare/v2.110.4...v2.111.0) (2026-09-23)

### Features

- surface Guild Token's gold-equivalent value in the guild credit UI ([d01b42e](https://github.com/Celasha/Toolasha/commit/d01b42ec7a4e5b965e083a2c4489d4ba88c82552))

## [2.110.4](https://github.com/Celasha/Toolasha/compare/v2.110.3...v2.110.4) (2026-09-23)

### Bug Fixes

- resolve labyrinth room-grid data lookup and badge tooltip ([c158eef](https://github.com/Celasha/Toolasha/commit/c158eefbe976d71f1491472d4ed5c74d0d01a162))
- show clear-rate badges on the labyrinth room-grid tiles ([7a9eee4](https://github.com/Celasha/Toolasha/commit/7a9eee45c6b35a32d202fc8f9ad80034f9abac55))

## [2.110.3](https://github.com/Celasha/Toolasha/compare/v2.110.2...v2.110.3) (2026-09-22)

### Bug Fixes

- add setting to hide the Loot Luck comparison in Combat Statistics ([24560b4](https://github.com/Celasha/Toolasha/commit/24560b46417c625a43de23c6585b7e6f020904f3))
- size the dungeon key craft-plan breakdown to keys actually consumed ([e949738](https://github.com/Celasha/Toolasha/commit/e949738b4b4bbb34809c0ab894200de0c2aec1d4))

## [2.110.2](https://github.com/Celasha/Toolasha/compare/v2.110.1...v2.110.2) (2026-09-21)

### Bug Fixes

- keep live-equipped tools when exporting a saved combat loadout to Metz ([c8921f2](https://github.com/Celasha/Toolasha/commit/c8921f2bed313e7f8dacd21558d2139b567537bd))
- stop live dungeon-run cancels from being counted as fails ([619b943](https://github.com/Celasha/Toolasha/commit/619b9431e250f293f6946520d23774adfeecdfc2))

## [2.110.1](https://github.com/Celasha/Toolasha/compare/v2.110.0...v2.110.1) (2026-09-21)

### Bug Fixes

- periodically refresh base market snapshot to prevent stale prices ([706e2f4](https://github.com/Celasha/Toolasha/commit/706e2f4f0516dee0770eadaebcda50bef078477b))
- populate Metz skilling/owned blocks for enhancing and alchemy setup ([04f3f6a](https://github.com/Celasha/Toolasha/commit/04f3f6a782a1994d48669b1f8c71a9f0bd437ba8))

## [2.110.0](https://github.com/Celasha/Toolasha/compare/v2.109.0...v2.110.0) (2026-09-21)

### Features

- add Enhancing Luck metric ([bfe5ff2](https://github.com/Celasha/Toolasha/commit/bfe5ff2c62cb29fb1c6e13f433ae75a63470c525))
- replace Shykai combat sim links with Metz Combat Simulator integration ([fb2a9fb](https://github.com/Celasha/Toolasha/commit/fb2a9fb985825d9ff0886f615751fb0e76186a14))

### Bug Fixes

- flag interrupted combat-stats sessions and character-scope task reroll tracking ([7542801](https://github.com/Celasha/Toolasha/commit/7542801bb336b9fb2f63689f86643e822fdbee9a))
- harden dungeon tracker against cross-character mixing and false completions ([e6ddbe2](https://github.com/Celasha/Toolasha/commit/e6ddbe24fcf9b946dd2e088ee86c45328d6921aa))
- keep queued-action delete button reachable without horizontal scrolling ([ee2a52a](https://github.com/Celasha/Toolasha/commit/ee2a52a26697d360f7dae500700311061a056469))
- stop Loot Luck side panel from getting stuck on screen after a chest close ([e50a20a](https://github.com/Celasha/Toolasha/commit/e50a20a89877dbb7e52c9bef2032a4ee5b10306b))

### Documentation

- add Weylan to userscript credits and reconcile header drift ([a40f252](https://github.com/Celasha/Toolasha/commit/a40f2522d678cb05bf57f09541c912f78a3d3a4b))

## [2.109.0](https://github.com/Celasha/Toolasha/compare/v2.108.8...v2.109.0) (2026-09-17)

### Features

- add ALL button to guild credit exchange "You give" input ([5f2e2c6](https://github.com/Celasha/Toolasha/commit/5f2e2c668567b3e7d0d71393676b9c3dcfd28937))

## [2.108.8](https://github.com/Celasha/Toolasha/compare/v2.108.7...v2.108.8) (2026-09-17)

### Bug Fixes

- capture failed/canceled dungeon runs so Avg Run reflects real time cost ([512d910](https://github.com/Celasha/Toolasha/commit/512d91094815b17607530a335445b2cb0d003b8b))
- respect buy-side pricing mode in Best Crafting Plan; add cheapest dungeon key pricing ([8b51e3c](https://github.com/Celasha/Toolasha/commit/8b51e3c1f62a8b203e0bec22e54033bd10d98fcb))

## [2.108.7](https://github.com/Celasha/Toolasha/compare/v2.108.6...v2.108.7) (2026-09-16)

### Bug Fixes

- make Best Crafting Plan quantity- and artisan-mode-aware ([2c2af17](https://github.com/Celasha/Toolasha/commit/2c2af17b001eb6824db24c8897ee2b9cef351129))
- merge duplicate-item rows in Openable Analytics drop breakdown ([049893a](https://github.com/Celasha/Toolasha/commit/049893a209351e5a468bd01b8c96e1d9f119ee6f))

## [2.108.6](https://github.com/Celasha/Toolasha/compare/v2.108.5...v2.108.6) (2026-09-16)

### Bug Fixes

- stop Openable Analytics breakdown items clipping off the panel edge ([b1b933d](https://github.com/Celasha/Toolasha/commit/b1b933d9cf323073c30b069aae6c880e033fbba9))

## [2.108.5](https://github.com/Celasha/Toolasha/compare/v2.108.4...v2.108.5) (2026-09-16)

### Bug Fixes

- stack label/value in Openable Analytics two-column stat rows ([c6039bf](https://github.com/Celasha/Toolasha/commit/c6039bfbb4e441a24be1eb880038961e5e70fbfe))

## [2.108.4](https://github.com/Celasha/Toolasha/compare/v2.108.3...v2.108.4) (2026-09-15)

### Bug Fixes

- correct enemy respawn delay from a flat 3000ms to the measured 3024ms ([c1aaf19](https://github.com/Celasha/Toolasha/commit/c1aaf192a4659896fafb0fa77408062bf7e2b4fb))

## [2.108.3](https://github.com/Celasha/Toolasha/compare/v2.108.2...v2.108.3) (2026-09-14)

### Bug Fixes

- add item icons and a cumulative Income breakdown to Openable Analytics History ([d733f97](https://github.com/Celasha/Toolasha/commit/d733f9729ae8104c19d3c778316626efc291ed9b))
- warn clearly when math.js fails to load instead of zeroing enhancement times ([31a42aa](https://github.com/Celasha/Toolasha/commit/31a42aaae4a7f6a53580fead6b46d8308806c857))

## [2.108.2](https://github.com/Celasha/Toolasha/compare/v2.108.1...v2.108.2) (2026-09-14)

### Bug Fixes

- clarify Openable Analytics side panel wording and make stats expandable ([8edac8c](https://github.com/Celasha/Toolasha/commit/8edac8c175d79b77a06a34e12af575ddfd484a77))
- retry protection-slot observer setup until the slot actually renders ([52bf058](https://github.com/Celasha/Toolasha/commit/52bf05893f22383de1977a56e2149f991d74099b))

## [2.108.1](https://github.com/Celasha/Toolasha/compare/v2.108.0...v2.108.1) (2026-09-13)

### Bug Fixes

- add Current/History side panel to Openable Analytics box openings ([f5dc86f](https://github.com/Celasha/Toolasha/commit/f5dc86f439d15e92ac50af4922968438b674c8cc))
- add missing G/0.01% Exp/Hr and G/0.01% Profit Skilling Optimizer sort options ([9c55d68](https://github.com/Celasha/Toolasha/commit/9c55d68fb23634fcbf82c19f3a4255f9d5127d9e))
- exclude tank-only defensive abilities from mage/ranged Ability Swap candidates ([b402dad](https://github.com/Celasha/Toolasha/commit/b402dad55c10a25639bebede3e7d03d8eb341dbf))
- price cross-item Skilling Optimizer upgrades and fix level-requirement gating ([8465e69](https://github.com/Celasha/Toolasha/commit/8465e69077e8483c17c03f6b5a5136e5bd79fced))
- stop the game's action menu from clipping the Marketplace Action dropdown ([cdd38d8](https://github.com/Celasha/Toolasha/commit/cdd38d8280c3dafcaf998ba3420c52ce11620057))
- use the real Task Token sprite icon instead of an emoji glyph ([6ce6d92](https://github.com/Celasha/Toolasha/commit/6ce6d927f8fdfbd619bfaf0e7a547134a1311533))

## [2.108.0](https://github.com/Celasha/Toolasha/compare/v2.107.9...v2.108.0) (2026-09-13)

### Features

- rebuild Skilling Optimizer as a floating table with a house-room upgrade candidate ([032b74d](https://github.com/Celasha/Toolasha/commit/032b74df5d24925584c83b92409a489ada028ecd))

### Bug Fixes

- auto-expand collapsed native inventory categories in Custom Tabs ([1c0d704](https://github.com/Celasha/Toolasha/commit/1c0d7043bdccee52418a6234888d9dd2c010c0f4))
- prune provably-wasted candidates from Combat Sim Ability Swaps ([5cfc800](https://github.com/Celasha/Toolasha/commit/5cfc8001a5bcf91a2713be6c6939674c7e0dae50))
- skip skilling house rooms in Combat Sim Upgrade Advisor by default ([49fe8d0](https://github.com/Celasha/Toolasha/commit/49fe8d058a07f492c0d51fdf215f42551085fe32))

## [2.107.9](https://github.com/Celasha/Toolasha/compare/v2.107.8...v2.107.9) (2026-09-12)

### Bug Fixes

- checkpoint Character Activity on Character Select entry (TLA-025D) ([b7e83b1](https://github.com/Celasha/Toolasha/commit/b7e83b1ea5e8bd3c02659f99c23c9ddd243f5591))
- show approximate payback when upgrade cost is partially unresolved ([31082af](https://github.com/Celasha/Toolasha/commit/31082af8028ff91e81e2e7e0a323f1ce347af56e))

## [2.107.8](https://github.com/Celasha/Toolasha/compare/v2.107.7...v2.107.8) (2026-09-10)

### Bug Fixes

- allow time remaining and completion ETA to be shown independently ([0f9af6f](https://github.com/Celasha/Toolasha/commit/0f9af6f45e9fdd5fb544d0cef24e1994317feb72))

## [2.107.7](https://github.com/Celasha/Toolasha/compare/v2.107.6...v2.107.7) (2026-09-10)

### Bug Fixes

- credit real enhancement/tradeability costs and each tea combo's own efficiency ([c2b7355](https://github.com/Celasha/Toolasha/commit/c2b73556735fe5da56f244611fa00cd44b8d8445))

## [2.107.6](https://github.com/Celasha/Toolasha/compare/v2.107.5...v2.107.6) (2026-09-10)

### Bug Fixes

- score Alchemy Gold against tested equipment, not live gear ([f8e5bdf](https://github.com/Celasha/Toolasha/commit/f8e5bdfeb806101e3132356f3eb902ce59cdc0f6))

## [2.107.5](https://github.com/Celasha/Toolasha/compare/v2.107.4...v2.107.5) (2026-09-10)

### Bug Fixes

- complete Skilling Optimizer's Alchemy support ([0a014d6](https://github.com/Celasha/Toolasha/commit/0a014d60ec4b96d830c2e00b710cc7e294157601))

## [2.107.4](https://github.com/Celasha/Toolasha/compare/v2.107.3...v2.107.4) (2026-09-10)

### Bug Fixes

- price Alchemy Gold/XP against a real item in the Skilling Optimizer ([8feec2c](https://github.com/Celasha/Toolasha/commit/8feec2ceb1b18d0f7656cc6f57793af5716e4087))

## [2.107.3](https://github.com/Celasha/Toolasha/compare/v2.107.2...v2.107.3) (2026-09-09)

### Bug Fixes

- resync Notification Log scroll position when tab is reactivated ([a36b75b](https://github.com/Celasha/Toolasha/commit/a36b75b6912e96e822997905f0a98fa892d512a3))

## [2.107.2](https://github.com/Celasha/Toolasha/compare/v2.107.1...v2.107.2) (2026-09-08)

### Bug Fixes

- guard Labyrinth Apply Skip against rapid clicks (TLA-048) ([37b91d3](https://github.com/Celasha/Toolasha/commit/37b91d339d4cbb1b400da496615a0961db8ba8b5))
- move queue completion display setting to Action Queue section ([70f4019](https://github.com/Celasha/Toolasha/commit/70f4019e824dcfead55b80316b80b04dcd1abc91))
- normalize Character Activity native timestamps (TLA-025C) ([b9342a0](https://github.com/Celasha/Toolasha/commit/b9342a01b2559257543d5e6518c25fdd968332cc))
- price special-currency equipment in Profile Score (TLA-041E) ([dbd8e21](https://github.com/Celasha/Toolasha/commit/dbd8e211eb41bd3a58e0f6e4fc2d10bbae9d6b11))

## [2.107.1](https://github.com/Celasha/Toolasha/compare/v2.107.0...v2.107.1) (2026-09-08)

### Bug Fixes

- add cumulative queue-completion duration display option ([e9ae416](https://github.com/Celasha/Toolasha/commit/e9ae416a62a85e1198c0f935adb833d51e6c6b88))

## [2.107.0](https://github.com/Celasha/Toolasha/compare/v2.106.3...v2.107.0) (2026-09-08)

### Features

- add achievement what-if modes to Combat Simulator (TLA-046) ([811576a](https://github.com/Celasha/Toolasha/commit/811576a98703ad7845a0fbde8bd39318db87096e))

### Bug Fixes

- add thousand separators to Notification Log quantities ([2cc6031](https://github.com/Celasha/Toolasha/commit/2cc60319ee2310828ee2c0603ecf8f929417f49f))
- ignore expired MooPass before offline activity window (TLA-025B) ([22c22cc](https://github.com/Celasha/Toolasha/commit/22c22cc53084fa4fa5dc5062ff2c6b261eafb6a7))
- normalize direct-import equipment slots (TLA-045) ([629d2df](https://github.com/Celasha/Toolasha/commit/629d2df4a04fd631c03dc964847e338ba65c23e8))
- prevent offline gaps from corrupting dungeon run history (TLA-047) ([229861a](https://github.com/Celasha/Toolasha/commit/229861a79b59977a0eb26ea2c65b0d419458b619))
- propagate Profile Score lower bounds to categories (TLA-041D) ([2f8aa41](https://github.com/Celasha/Toolasha/commit/2f8aa412ff0e9b610bd050e3ad09b31deebd007a))
- stop an enhanced item stack from masking its +0 stock in Can Produce ([df479c3](https://github.com/Celasha/Toolasha/commit/df479c3b4467e45737259a7a1bdf293775af197e))

## [2.106.3](https://github.com/Celasha/Toolasha/compare/v2.106.2...v2.106.3) (2026-09-06)

### Bug Fixes

- account for owned intermediates in Crafting Plan missing mats (TLA-042) ([576db92](https://github.com/Celasha/Toolasha/commit/576db92bbcd60760732142171b52598b5c5d0ea8))
- apply achievement tier buffs in Combat Simulator (TLA-044) ([77bb651](https://github.com/Celasha/Toolasha/commit/77bb6511633c8fe7661c238c027083adbde4b13c))
- bootstrap Enhancement Tracker during active runs (TLA-043) ([f902dbb](https://github.com/Celasha/Toolasha/commit/f902dbbfe93368f86aed6bf0d537039fe0ff5fef))
- distinguish queue duration certainty from offline attention continuity (TLA-025A) ([c1a06e6](https://github.com/Celasha/Toolasha/commit/c1a06e62e3a621c3341b1886ef9fca8f81cad668))
- remove Profile Score hot-path blocking and expose lower-bound provenance (TLA-041C) ([83632ab](https://github.com/Celasha/Toolasha/commit/83632ab92a3eb0dd9bb53409be924ffe3446a9df))

## [2.106.2](https://github.com/Celasha/Toolasha/compare/v2.106.1...v2.106.2) (2026-09-05)

### Bug Fixes

- project Character Activity queue inventory sequentially (TLA-041A) ([4fa5ce9](https://github.com/Celasha/Toolasha/commit/4fa5ce91b483b89459542b4dfa6b94383c751bfc))
- share TooltipObserver across production bundles (TLA-041B) ([f623241](https://github.com/Celasha/Toolasha/commit/f623241112b3fd6ee0d25f341a95f21d3b96f38f))
- stabilize queued actions popup width (TLA-040) ([66c70b5](https://github.com/Celasha/Toolasha/commit/66c70b58055441645ba069f944c2fd1c521b0ebc))

## [2.106.1](https://github.com/Celasha/Toolasha/compare/v2.106.0...v2.106.1) (2026-09-05)

### Bug Fixes

- apply Net Worth exclusions consistently (TLA-037) ([089176d](https://github.com/Celasha/Toolasha/commit/089176dd38d6f4158f2187e18c4e98d7becae769))
- correct Combat Sim horizon, task damage, and buffs (TLA-039) ([d61a265](https://github.com/Celasha/Toolasha/commit/d61a26581da8b20b186e46deda31b24c1418810b))
- position profile panel from rendered width (TLA-038) ([61ef23f](https://github.com/Celasha/Toolasha/commit/61ef23fd0155ec9b5e55af21a258d88d07cb70f0))
- restore Character Activity acceptance correctness (TLA-025) ([#692](https://github.com/Celasha/Toolasha/issues/692)) ([2bfe245](https://github.com/Celasha/Toolasha/commit/2bfe2457be1185384c2bc3835dc3ee17959aa5c3))
- sort Optimizer's Equipment Progression by value instead of fixed slot order ([e3772ac](https://github.com/Celasha/Toolasha/commit/e3772ac1f0d2bc912ae06786f88f6cb0dcaca360))

## [2.106.0](https://github.com/Celasha/Toolasha/compare/v2.105.1...v2.106.0) (2026-09-05)

### Features

- mirror [@mentions](https://github.com/mentions) into the chat Log tab ([2cd397a](https://github.com/Celasha/Toolasha/commit/2cd397aa68263d514c168cf7d86e16c0fd102d17))

## [2.105.1](https://github.com/Celasha/Toolasha/compare/v2.105.0...v2.105.1) (2026-09-04)

### Bug Fixes

- include Guild Shrine levels in Szerra combat sim import/export ([f2b3629](https://github.com/Celasha/Toolasha/commit/f2b36293509117edc8c812c1970448af76386a23))
- render Log tab entries oldest-first, newest at bottom ([0eeb9d3](https://github.com/Celasha/Toolasha/commit/0eeb9d35dbebfeb8ad0b0ae5d5e8fa4789469ec7))

## [2.105.0](https://github.com/Celasha/Toolasha/compare/v2.104.4...v2.105.0) (2026-09-04)

### Features

- add a Log tab to chat for trades, level-ups, and other game events ([ebb5861](https://github.com/Celasha/Toolasha/commit/ebb5861a66e06845ecf5bce680fe1ee2ad3ae33b))

### Bug Fixes

- include ui2.js in the dev build entrypoint ([918fd82](https://github.com/Celasha/Toolasha/commit/918fd8237158ae48643d332b45dff303123aa064))

## [2.104.4](https://github.com/Celasha/Toolasha/compare/v2.104.3...v2.104.4) (2026-09-04)

### Bug Fixes

- account for equipment success-chance bonuses in Lab Sim skilling analysis ([ce364bf](https://github.com/Celasha/Toolasha/commit/ce364bfcb00bf4e6511cf1ba44137fc0fb2d32f5))

## [2.104.3](https://github.com/Celasha/Toolasha/compare/v2.104.2...v2.104.3) (2026-09-03)

### Bug Fixes

- let reroll-worthy tasks bypass the click-lockdown from manual protection ([ae4b970](https://github.com/Celasha/Toolasha/commit/ae4b9709a66d8d0f8d443ae745d56a52b6f66b3d))

## [2.104.2](https://github.com/Celasha/Toolasha/compare/v2.104.1...v2.104.2) (2026-09-03)

### Bug Fixes

- unify task reroll signals so reroll-worthy tasks override manual protection ([089e7be](https://github.com/Celasha/Toolasha/commit/089e7be295aa89180afcd2c5d1deacbd2adebf3f))

## [2.104.1](https://github.com/Celasha/Toolasha/compare/v2.104.0...v2.104.1) (2026-09-03)

### Bug Fixes

- split UI library bundle to stay under the [@require](https://github.com/require) size cap ([57d15b4](https://github.com/Celasha/Toolasha/commit/57d15b4c2278578ad431be5e68960ec49eedbee8))

### Miscellaneous Chores

- sync ui2 library header version to 2.104.0 ([8d62870](https://github.com/Celasha/Toolasha/commit/8d6287066a9a54d95463f8ef45bf2714d6f2f7ec))

## [2.104.0](https://github.com/Celasha/Toolasha/compare/v2.103.0...v2.104.0) (2026-09-03)

### Features

- add Below/Above direction to task token threshold ([07fb004](https://github.com/Celasha/Toolasha/commit/07fb0044cf765a2693cb18e04ac269be6e5c2b82))

### Bug Fixes

- close popup immediately when saving task token threshold ([0d2532f](https://github.com/Celasha/Toolasha/commit/0d2532faab41829f9de78c6039bf8ba04a0676f1))

## [2.103.0](https://github.com/Celasha/Toolasha/compare/v2.102.1...v2.103.0) (2026-09-03)

### Features

- add task token threshold reroll reminder ([b14c529](https://github.com/Celasha/Toolasha/commit/b14c5298f68dbf452cde82a4b21a978270d2c177))

### Bug Fixes

- raise CI bundle-size cap for UI library ([85c2bee](https://github.com/Celasha/Toolasha/commit/85c2beeb49b22ce532e78fa42e28828ed3088bef))

## [2.102.1](https://github.com/Celasha/Toolasha/compare/v2.102.0...v2.102.1) (2026-09-03)

### Bug Fixes

- order Openable Analytics rows game-natively and add item icons ([b987451](https://github.com/Celasha/Toolasha/commit/b987451167f511a0439074c227545aa8aaee2088))

### Documentation

- add Moonwisp and Vovchigus to userscript credits ([c5be3c9](https://github.com/Celasha/Toolasha/commit/c5be3c98b5b9c85e007a0b9a64c003fec9645865))

## [2.102.0](https://github.com/Celasha/Toolasha/compare/v2.101.0...v2.102.0) (2026-09-03)

### Features

- add Guild Shrines to Net Worth's Fixed Assets ([7e2fef3](https://github.com/Celasha/Toolasha/commit/7e2fef3fa91d612272e179a42e89c0e74d24187f))

### Bug Fixes

- don't use All Skills loadout drinks for action predictions ([b9bf7aa](https://github.com/Celasha/Toolasha/commit/b9bf7aa64ace7d7fe417e511006aedc834bf620f))
- label total value in Loot & XP Log Analytics footer ([5f6dd85](https://github.com/Celasha/Toolasha/commit/5f6dd8529ecdf19ff9edd56c58af039a8eb911f6))
- prevent sub-cycle action time estimates ([9aa5e92](https://github.com/Celasha/Toolasha/commit/9aa5e926c9771f5d611192f39a6257b589fd2ef7))

## [2.101.0](https://github.com/Celasha/Toolasha/compare/v2.100.1...v2.101.0) (2026-09-02)

### Features

- add total XP/hr line for multi-skill actions in Loot & XP Log Analytics ([29688cc](https://github.com/Celasha/Toolasha/commit/29688cc472232392ebb937fbfe7e6e74f3f8e833))

### Bug Fixes

- drop hours from 100+ day consumable runway estimates ([123e6ab](https://github.com/Celasha/Toolasha/commit/123e6ab6059c00f6d8621bc7579252d1bc1906e9))
- preserve date and time formats in Iron Cow mode (TLA-034) ([fe2485a](https://github.com/Celasha/Toolasha/commit/fe2485ae851e7adb6295b562233a9a0fb0428549))
- prevent duplicate current-action profit rows (TLA-035) ([2817e05](https://github.com/Celasha/Toolasha/commit/2817e05298f0e9417d03dd3edaf4c3c68c96d780))

## [2.100.1](https://github.com/Celasha/Toolasha/compare/v2.100.0...v2.100.1) (2026-09-01)

### Bug Fixes

- show item sprite icons in Openable Analytics loot rows ([4e71d5a](https://github.com/Celasha/Toolasha/commit/4e71d5a14d4733a71d8c5d0bf15fb05d3026438c))

## [2.100.0](https://github.com/Celasha/Toolasha/compare/v2.99.2...v2.100.0) (2026-09-01)

### Features

- add Loot & XP Log Analytics pivot table ([6797433](https://github.com/Celasha/Toolasha/commit/67974338a97b077651b12a0a2d4dd0a0926dbb05))

### Bug Fixes

- keep shrine unlocked cap live and clamp purchased level to it ([1701e07](https://github.com/Celasha/Toolasha/commit/1701e076346e25f1be6b976633d6cf0003438a66))

## [2.99.2](https://github.com/Celasha/Toolasha/compare/v2.99.1...v2.99.2) (2026-08-31)

### Bug Fixes

- read purchased shrine level, not the shrine building's unlocked cap ([a2128d4](https://github.com/Celasha/Toolasha/commit/a2128d421b113306a25a2139ddd1b0c9a27dfa42))

## [2.99.1](https://github.com/Celasha/Toolasha/compare/v2.99.0...v2.99.1) (2026-08-31)

### Bug Fixes

- sort skilling actions by game order, show upgrade cost/payback in Optimizer ([c438107](https://github.com/Celasha/Toolasha/commit/c43810750b059c52e860d42d06a34ebfcf963639))

## [2.99.0](https://github.com/Celasha/Toolasha/compare/v2.98.1...v2.99.0) (2026-08-31)

### Features

- add hybrid Artisan requirement mode for missing materials ([3ae58de](https://github.com/Celasha/Toolasha/commit/3ae58de4216f71eff569a615dd58835e1d950d06))
- add search filter to Skilling Optimizer action picker ([18ce1ab](https://github.com/Celasha/Toolasha/commit/18ce1ab885be387db2d3362f63b8a89a0215c13e))
- add setting to hide the active-skill nav bar glow ([0aa8993](https://github.com/Celasha/Toolasha/commit/0aa89930fbd11ebfaa42c23345ca6a3fc13c9661))
- show effective ability cooldown/cast time in tooltips ([f2460fe](https://github.com/Celasha/Toolasha/commit/f2460fe94647b47d9f7a6742d7f30b068606f820))
- show live combat food/drink runway on the battle consumables grid ([f4a4a27](https://github.com/Celasha/Toolasha/commit/f4a4a270f1cc4acf3e44b353dae413b6711f3553))

### Bug Fixes

- defer Marketplace cleanup until workflow activation (TLA-033) ([feb5ff8](https://github.com/Celasha/Toolasha/commit/feb5ff876c1136fc1a1dd0d1ba3b496669bd80cb))
- exclude non-random openables from analytics (TLA-030) ([c22246c](https://github.com/Celasha/Toolasha/commit/c22246c4582aea5e2c14407f691cf4525c1f6f8d))
- harden Combat Sim engine, economics, and Upgrade Advisor correctness (TLA-029) ([36848fb](https://github.com/Celasha/Toolasha/commit/36848fb24d8a28c38f2167ddabc4facf1ac33c9b))
- keep Alchemy current action aligned with queue order (TLA-032) ([34a21ea](https://github.com/Celasha/Toolasha/commit/34a21ea996d8c9eb1d2b9dfd2497f0c4d8c883c6))
- keep current action calculations atomic and live (TLA-027) ([cec0a34](https://github.com/Celasha/Toolasha/commit/cec0a3401bec25d5e33a609d81baa185c1829c73))
- preserve signed labyrinth skip thresholds (TLA-031) ([8cfbd16](https://github.com/Celasha/Toolasha/commit/8cfbd16523b29986e0438c1e9d208da83525e111))
- sync live buff WebSocket state into DataManager (TLA-028) ([aea6703](https://github.com/Celasha/Toolasha/commit/aea67032e6ccd91ac08bbd61260b5631b1dff6da))

## [2.98.1](https://github.com/Celasha/Toolasha/compare/v2.98.0...v2.98.1) (2026-08-28)

### Bug Fixes

- catch up Character Activity Status when it mounts before observer readiness (TLA-025) ([a84bf98](https://github.com/Celasha/Toolasha/commit/a84bf98b399fa01b8525fa268b85ce60c987c05a))
- close remaining TLA-024 acceptance gaps in Skilling Optimizer/Simulator ([6626c0c](https://github.com/Celasha/Toolasha/commit/6626c0c5dcf59ca5db7328318e8ac6a329572c92))
- decouple Alchemy XP/speed/progress from alchemy_profitDisplay ([f7cf974](https://github.com/Celasha/Toolasha/commit/f7cf974dfc645ad2eb99f9ef684d4a9f986b177b))

## [2.98.0](https://github.com/Celasha/Toolasha/compare/v2.97.2...v2.98.0) (2026-08-28)

### Features

- move collectable listings to top of My Listings ([6eced67](https://github.com/Celasha/Toolasha/commit/6eced674c1ee200e4f9a114e365201a2df97db7b))

### Bug Fixes

- catch in-place Collect button appearance in My Listings sort ([3770d33](https://github.com/Celasha/Toolasha/commit/3770d33e122890caa4d448cce8c8edbad999dbfe))
- show 3 significant digits for enhancing rate/min-sell tooltip ([a463cef](https://github.com/Celasha/Toolasha/commit/a463cefe2cd7b8ba6bcd8a2b0f964ded589b93a4))

## [2.97.2](https://github.com/Celasha/Toolasha/compare/v2.97.1...v2.97.2) (2026-08-27)

### Bug Fixes

- correct Skilling Simulator/Optimizer scenario math and loadout parity (TLA-024) ([4af7920](https://github.com/Celasha/Toolasha/commit/4af7920adf671449af5a1b1e2977b452c00b5c3f))
- relocate Openable Analytics inventory button to Net Worth icon row ([b00aedb](https://github.com/Celasha/Toolasha/commit/b00aedb1f99a2ccbde6976d4b7e9b4c9419768e5))
- stop stale action filter from hiding Combat Zones ([9ba8ae9](https://github.com/Celasha/Toolasha/commit/9ba8ae9798a827448f5f38db11a44643d10e824d))

## [2.97.1](https://github.com/Celasha/Toolasha/compare/v2.97.0...v2.97.1) (2026-08-27)

### Bug Fixes

- don't gate saved loadout usability on missing consumables ([0702d19](https://github.com/Celasha/Toolasha/commit/0702d1908995ab2319dece9ad9b39016512b4f26))
- rescan Character Select for async-loaded slots (TLA-025) ([8559dd0](https://github.com/Celasha/Toolasha/commit/8559dd0abf28f92361ad2da4f07b2f559d148568))
- stop double-dispatch of setting_updated and other bypass-dedup WS messages ([87953ca](https://github.com/Celasha/Toolasha/commit/87953ca922e8578d5ab2e6372eb974ae5efbc829))

## [2.97.0](https://github.com/Celasha/Toolasha/compare/v2.96.1...v2.97.0) (2026-08-27)

### Features

- add openable analytics and luck tracking ([#667](https://github.com/Celasha/Toolasha/issues/667)) ([3f31784](https://github.com/Celasha/Toolasha/commit/3f317848d9baea17f5c7533bf2757ec295db4629))

### Bug Fixes

- show unavailable loadouts in Combat Sim ([e4fa288](https://github.com/Celasha/Toolasha/commit/e4fa2888a0c625c54c500050a891cbbbb640262a))

## [2.96.1](https://github.com/Celasha/Toolasha/compare/v2.96.0...v2.96.1) (2026-08-26)

### Bug Fixes

- stop false Artisan Tea out-of-stock warning under saved loadouts ([f141112](https://github.com/Celasha/Toolasha/commit/f141112cf09c1d4848769ca8b278ef4611792188))

## [2.96.0](https://github.com/Celasha/Toolasha/compare/v2.95.2...v2.96.0) (2026-08-25)

### Features

- add Character Activity Status to Character Select ([9d29250](https://github.com/Celasha/Toolasha/commit/9d29250fdd3b2204c258283cdfdac3ae75079619))

### Bug Fixes

- cache effective saved loadouts in action calculation hot paths (TLA-021) ([aad2fc1](https://github.com/Celasha/Toolasha/commit/aad2fc132d2a75d32c0591bcb214dcc9cb28acb3))

## [2.95.2](https://github.com/Celasha/Toolasha/compare/v2.95.1...v2.95.2) (2026-08-25)

### Bug Fixes

- bind DataManager character-scoped state to its accepted WebSocket owner (TLA-018) ([5508ea2](https://github.com/Celasha/Toolasha/commit/5508ea2e9018fece2fa7ff4d8e64faec136de8ea))
- give the Guild Exp card a real two-row grid span (TLA-019) ([cb3bd3f](https://github.com/Celasha/Toolasha/commit/cb3bd3fc55c73bcbea2b8d4da368379cdebb8306))

## [2.95.1](https://github.com/Celasha/Toolasha/compare/v2.95.0...v2.95.1) (2026-08-24)

### Bug Fixes

- account for the active action's partial progress in Action Time Display ETA ([9210b4a](https://github.com/Celasha/Toolasha/commit/9210b4ab1e96c86c0672b0a540f2331040fc1cd9))
- keep Ability Book Calculator's current level and cost live (TLA-016) ([af3b92c](https://github.com/Celasha/Toolasha/commit/af3b92cd22f3ba3d6f2622ebfe1d30af96efdfec))
- keep Guild level-slot details inside the native card ([#665](https://github.com/Celasha/Toolasha/issues/665)) ([fdb635f](https://github.com/Celasha/Toolasha/commit/fdb635f8f7b5511e745bc0520f9222a53ef1e97b))
- match Level Malus to server combat level formula ([4ee0810](https://github.com/Celasha/Toolasha/commit/4ee081053995934549ca0718b36b55e356c735cc))
- remove milkyway.market links (site permanently down) ([35155af](https://github.com/Celasha/Toolasha/commit/35155afc6ba3413f4d3e2f84d63ac466cbf327e3))
- unify saved loadout resolution behind one Core state owner (TLA-017) ([6576a0e](https://github.com/Celasha/Toolasha/commit/6576a0ed64f2504d37772783560ebd7e22f4cd4a))

## [2.95.0](https://github.com/Celasha/Toolasha/compare/v2.94.0...v2.95.0) (2026-08-24)

### Features

- support the szerra combat simulator for Import from Toolasha ([6dab777](https://github.com/Celasha/Toolasha/commit/6dab777db4b7f6ba89b9a551637bd2f0442bb2ca))

### Bug Fixes

- gate house room action buffs by their real action-type restriction ([d3221f4](https://github.com/Celasha/Toolasha/commit/d3221f4179c3156fd5507139c827d44bcbeb51a4))

## [2.94.0](https://github.com/Celasha/Toolasha/compare/v2.93.1...v2.94.0) (2026-08-21)

### Features

- add one-click Apply Skip button for labyrinth recommended thresholds ([0e59126](https://github.com/Celasha/Toolasha/commit/0e591265d49fdc27b6b6fc49083e8a6b1646e3a0))

### Bug Fixes

- correct decimal combat level and level malus ([#660](https://github.com/Celasha/Toolasha/issues/660)) ([0e2486a](https://github.com/Celasha/Toolasha/commit/0e2486a51e5e43692719b587c1042d9c10025824))
- restore evidence-backed floored Combat Level for Level Malus ([9fd8212](https://github.com/Celasha/Toolasha/commit/9fd821283146456b8b7d9461fbbfe76f36d9c131))
- stop guild_updated refreshes from being silently deduplicated ([eb469a4](https://github.com/Celasha/Toolasha/commit/eb469a4ab452d7956155724694ba0dd6af4f08ff))
- stop marketplace listing-next navigator self-mutation hang ([174355a](https://github.com/Celasha/Toolasha/commit/174355a9c89ea3648081df7a15d14fc28e242092))
- sync target level calculator when typing a quantity directly ([9c80d50](https://github.com/Celasha/Toolasha/commit/9c80d50f2b293fedb3ad9b6aca54c244f36fb607))

## [2.93.1](https://github.com/Celasha/Toolasha/compare/v2.93.0...v2.93.1) (2026-08-21)

### Bug Fixes

- migrate legacy global reroll-cap value on a characters first load ([f1c22fc](https://github.com/Celasha/Toolasha/commit/f1c22fcc588bd1783a30bad8d0348af3f674a1e3))
- scope reroll-cap block thresholds per character, not globally ([4a914d2](https://github.com/Celasha/Toolasha/commit/4a914d2a6920b0276ddac043cb87ee70cd916b1e))

## [2.93.0](https://github.com/Celasha/Toolasha/compare/v2.92.0...v2.93.0) (2026-08-20)

### Features

- add Actual vs Expected Loot RNG delta to Combat Stats ([5a14493](https://github.com/Celasha/Toolasha/commit/5a14493a11c533d7a7e0027bf255a3ce34bfec47))
- add blessed enhancement success tracking ([7e667cc](https://github.com/Celasha/Toolasha/commit/7e667cca9470005dae8911f3555a47979aed3d15))
- add consumable runway tracking and low-supply warnings to Combat Stats ([24b976e](https://github.com/Celasha/Toolasha/commit/24b976e893b574e1531f696233d1dd6980f21540))
- add guild level slot eta ([1dc5e3d](https://github.com/Celasha/Toolasha/commit/1dc5e3da6231755ab1a8ca6d9cc61b5191c6c4d9))
- add precise Combat Level progress display ([14a039f](https://github.com/Celasha/Toolasha/commit/14a039f20b745390975b6cf597f7d005728c5893))

### Bug Fixes

- correct Actual loot valuation and polish Combat Stats RNG/runway display ([6601773](https://github.com/Celasha/Toolasha/commit/6601773d813429cb58e6e3096c2171079eb32256))
- scale Expected Revenue against its own observed window, not the whole combat session ([dd70661](https://github.com/Celasha/Toolasha/commit/dd70661d3ba8003a65ae7b98e6808978b60d3897))
- skip the outside-tradable-range separator row in Age column indexing ([df0a3fe](https://github.com/Celasha/Toolasha/commit/df0a3fee919c08877451f8753512dd886bfadd5f))

## [2.92.0](https://github.com/Celasha/Toolasha/compare/v2.91.0...v2.92.0) (2026-08-19)

### Features

- add offline progress economics ([3983d74](https://github.com/Celasha/Toolasha/commit/3983d74e2279c971da43bdea0f5d2507da9ef201))

### Bug Fixes

- fix late-subscription miss and layout in Offline Economics ([3c04271](https://github.com/Celasha/Toolasha/commit/3c042715e138edf2e716ebc4e2a0c3c8d9de6219))

## [2.91.0](https://github.com/Celasha/Toolasha/compare/v2.90.3...v2.91.0) (2026-08-19)

### Features

- add Elite achievement reminder icon on player profiles ([7b32924](https://github.com/Celasha/Toolasha/commit/7b32924abab34591f643cb4812040c4e02a3af4e))

## [2.90.3](https://github.com/Celasha/Toolasha/compare/v2.90.2...v2.90.3) (2026-08-19)

### Bug Fixes

- correct misleading "on return" wording for Combat Summary setting ([871b249](https://github.com/Celasha/Toolasha/commit/871b249e1d7c84f0e2995ccaf1aecbdf31e139e5))
- don't drop equipped items lacking a count when resolving highest-owned enhancement level ([b29a78c](https://github.com/Celasha/Toolasha/commit/b29a78ce47ec483db55365f618da64d8d159a25b))
- refresh queue-aware production panel displays on actions_updated ([#654](https://github.com/Celasha/Toolasha/issues/654)) ([3cd9c2c](https://github.com/Celasha/Toolasha/commit/3cd9c2cb06bae188ea6496d3699775d9f5819a3d))
- replace per-item Refresh with a Next/Back cycling flow across My Listings ([a48dff1](https://github.com/Celasha/Toolasha/commit/a48dff19c10cff010752b5cb1b632744ae7fc065))

## [2.90.2](https://github.com/Celasha/Toolasha/compare/v2.90.1...v2.90.2) (2026-08-18)

### Bug Fixes

- show DPS to 3 decimal places in Upgrade Advisor detail rows ([2cb527b](https://github.com/Celasha/Toolasha/commit/2cb527b653b90abf079d1d2327abd86d5056139c))

## [2.90.1](https://github.com/Celasha/Toolasha/compare/v2.90.0...v2.90.1) (2026-08-18)

### Bug Fixes

- show DPS to 3 decimal places in combat sim Results and Compare tabs ([d3c9cc0](https://github.com/Celasha/Toolasha/commit/d3c9cc095b8c2fd43fc8e5539585c6dc1d1ad356))

## [2.90.0](https://github.com/Celasha/Toolasha/compare/v2.89.1...v2.90.0) (2026-08-18)

### Features

- add House Rooms mode to combat sim Upgrade Advisor ([16a7501](https://github.com/Celasha/Toolasha/commit/16a75019ffe457ee4ddd2b3967f62f301df558fb))

### Bug Fixes

- correct risk-of-ruin panel wording and clarify depth-cap tooltip ([904070c](https://github.com/Celasha/Toolasha/commit/904070c749785a64bb786ac8384369138ee70a51))
- extend sell-depth tracking to Enhancement and surface tracked/dropped outputs ([a9800f7](https://github.com/Celasha/Toolasha/commit/a9800f71756ebcb63ba8ad28fc12f35a1ac83779))

## [2.89.1](https://github.com/Celasha/Toolasha/compare/v2.89.0...v2.89.1) (2026-08-16)

### Bug Fixes

- correct refined-item breakpoint labels and layout in Skilling Optimizer ([17e2efb](https://github.com/Celasha/Toolasha/commit/17e2efb6b73573fc445b957374ecdbeef1a54f56))
- include task protection/reroll data in character settings sync ([05c995a](https://github.com/Celasha/Toolasha/commit/05c995aaed38589a5ce36401e161856e05f38d8d))

## [2.89.0](https://github.com/Celasha/Toolasha/compare/v2.88.5...v2.89.0) (2026-08-15)

### Features

- add optimal bankroll share + market sell-depth cap to Risk of Ruin ([90293a5](https://github.com/Celasha/Toolasha/commit/90293a5927bf19b01b8b727ee7a7d7cefcb02a76))

### Bug Fixes

- resolve inventory item HRIDs by icon sprite instead of display name ([067f3ac](https://github.com/Celasha/Toolasha/commit/067f3ac7f8ae76403151e555be2c87bbe0233a12))

## [2.88.5](https://github.com/Celasha/Toolasha/compare/v2.88.4...v2.88.5) (2026-08-15)

### Bug Fixes

- match loot log DOM rows to WebSocket data by position, not locale text ([815fc1c](https://github.com/Celasha/Toolasha/commit/815fc1caeb74b871b27a17296d81c5097ca3428f))

## [2.88.4](https://github.com/Celasha/Toolasha/compare/v2.88.3...v2.88.4) (2026-08-14)

### Bug Fixes

- apply bulkMultiplier to decompose material cost and output ([40acb6f](https://github.com/Celasha/Toolasha/commit/40acb6f4c7a126134e4c2bf551d6c46c768755d0))
- clamp draggable modal position so it can't be dragged fully off-screen ([96a9d8d](https://github.com/Celasha/Toolasha/commit/96a9d8dea82327e27322bceac877a1d88accc280))
- retry live loot log entries until matching data is found ([6bc7bb9](https://github.com/Celasha/Toolasha/commit/6bc7bb9a79e93ea15fa50a5fc78318fe0420d848))
- update marketplace tax from 2% to 5% ([f864e8b](https://github.com/Celasha/Toolasha/commit/f864e8bde42a2b33b09cf1b157237edae2bf67a9))

## [2.88.3](https://github.com/Celasha/Toolasha/compare/v2.88.2...v2.88.3) (2026-08-14)

### Bug Fixes

- marketplace quick-input, multiplier, and owned-count buttons stopped finding text-type inputs ([1f9175c](https://github.com/Celasha/Toolasha/commit/1f9175c73950999fcb8e905a32b557d8d6fd3329))

## [2.88.2](https://github.com/Celasha/Toolasha/compare/v2.88.1...v2.88.2) (2026-08-14)

### Bug Fixes

- marketplace autofill quantity input matches type="text", not just type="number" ([20b4786](https://github.com/Celasha/Toolasha/commit/20b4786506503d94f34dc5408e27892cfaf5e449))

## [2.88.1](https://github.com/Celasha/Toolasha/compare/v2.88.0...v2.88.1) (2026-08-14)

### Bug Fixes

- Risk of Ruin catalyst modeling, live toggle, and marketplace auto-click-max ([#642](https://github.com/Celasha/Toolasha/issues/642)) ([222af26](https://github.com/Celasha/Toolasha/commit/222af26776b86a41583378efe4cd5f0b39dfb27f))

## [2.88.0](https://github.com/Celasha/Toolasha/compare/v2.87.12...v2.88.0) (2026-08-12)

### Features

- add Risk of Ruin calculator for chests, alchemy, and enhancing ([#639](https://github.com/Celasha/Toolasha/issues/639)) ([0cb5f1e](https://github.com/Celasha/Toolasha/commit/0cb5f1e77b961a5f2d619802cb8cd2c14be71ce5))

### Bug Fixes

- polish Risk of Ruin calculator based on in-game testing ([#641](https://github.com/Celasha/Toolasha/issues/641)) ([c89c94c](https://github.com/Celasha/Toolasha/commit/c89c94c38b54594733f70b79fdd52cc5e08e83f6))

## [2.87.12](https://github.com/Celasha/Toolasha/compare/v2.87.11...v2.87.12) (2026-08-11)

### Bug Fixes

- remove settings-ui unsynchronized character-switch cache clear ([15a2c7d](https://github.com/Celasha/Toolasha/commit/15a2c7dc695ec5d63070b63f9eca7e4035ac8d40))

## [2.87.11](https://github.com/Celasha/Toolasha/compare/v2.87.10...v2.87.11) (2026-08-10)

### Bug Fixes

- eliminate false-failure CI runs on Release Please pull requests ([#634](https://github.com/Celasha/Toolasha/issues/634)) ([3eee84c](https://github.com/Celasha/Toolasha/commit/3eee84c30194f03253bb1290b81eee8fc6d74001))
- keep Unorganized visible when the config cache is empty mid-layout-pass ([#636](https://github.com/Celasha/Toolasha/issues/636)) ([288fd43](https://github.com/Celasha/Toolasha/commit/288fd434354d0a88a49d356b9c0ab70c5bb1328f))

## [2.87.10](https://github.com/Celasha/Toolasha/compare/v2.87.9...v2.87.10) (2026-08-10)

### Bug Fixes

- heal Custom Tabs action buttons when the sort-controls row is removed ([#632](https://github.com/Celasha/Toolasha/issues/632)) ([d4ed942](https://github.com/Celasha/Toolasha/commit/d4ed9427a6ad8167259c2a57364ac035b45432a2))

## [2.87.9](https://github.com/Celasha/Toolasha/compare/v2.87.8...v2.87.9) (2026-08-09)

### Bug Fixes

- resync Action Filter pricing mode/profit displays after character switch ([06f5f23](https://github.com/Celasha/Toolasha/commit/06f5f23b278ae7fe118049f87cdc1f0fc0467627))
- resync Action Filter pricing mode/profit displays after character switch ([3513dd9](https://github.com/Celasha/Toolasha/commit/3513dd98540c13c6b339689c638650c0193a9623))

## [2.87.8](https://github.com/Celasha/Toolasha/compare/v2.87.7...v2.87.8) (2026-08-09)

### Bug Fixes

- add missing settings checkbox to disable the Drink Timer display ([031271a](https://github.com/Celasha/Toolasha/commit/031271a491d6c3335561d1afad6eacccfa9a4a0d))
- add missing settings checkbox to disable the Drink Timer display ([c90456a](https://github.com/Celasha/Toolasha/commit/c90456a473dd2961f993e19b64460714fd7bc652))

## [2.87.7](https://github.com/Celasha/Toolasha/compare/v2.87.6...v2.87.7) (2026-08-08)

### Bug Fixes

- Custom Tabs Unorganized self-heal + House cumulative render race ([f4eee5b](https://github.com/Celasha/Toolasha/commit/f4eee5b76f9f33303728f6cc2e76072fb60e835f))
- dedupe enhanced tile double-counting in Custom Tabs Unorganized ([49657ff](https://github.com/Celasha/Toolasha/commit/49657ffc56b439a034ad5e89a0a84d8fa08f1e56))
- dedupe enhanced tile double-counting in Custom Tabs Unorganized ([99ee760](https://github.com/Celasha/Toolasha/commit/99ee76063c5023cdae05f2136c942a51b6aeb1aa))
- guard overlapping House cumulative renders ([4ca1220](https://github.com/Celasha/Toolasha/commit/4ca12206424822ddf4b88295b765c922551d2955))
- self-heal Custom Inventory Tabs Unorganized bucket and fix same-count invalidation ([302e28e](https://github.com/Celasha/Toolasha/commit/302e28e9f365796b686df91ad46b0d42337f33d7))

## [2.87.6](https://github.com/Celasha/Toolasha/compare/v2.87.5...v2.87.6) (2026-08-07)

### Bug Fixes

- action-name observer hang + character-cleanup lifecycle hardening ([1d574fc](https://github.com/Celasha/Toolasha/commit/1d574fc3adb400feb8d2995e116695c9e0dbd2d2))
- start character cleanup synchronously ([d5d78dd](https://github.com/Celasha/Toolasha/commit/d5d78dde317d4b4e89af43cf1de1f18eca216667))
- stop action-name observer from looping on its own DOM edits ([31ca04f](https://github.com/Celasha/Toolasha/commit/31ca04fe299c47f62786131c96beaa71a82c3c3c))

## [2.87.5](https://github.com/Celasha/Toolasha/compare/v2.87.4...v2.87.5) (2026-08-07)

### Bug Fixes

- clear stale feature-init cost from PFormance panel on teardown ([462680f](https://github.com/Celasha/Toolasha/commit/462680fdfc82d0b4b89359a80a56e8b6fc3566a9))
- remember Queue Monitor panel position across refreshes ([cdb9163](https://github.com/Celasha/Toolasha/commit/cdb91635b7a463cd307c10d6708e81e89f54e5bb))
- serialize character switch reinitialization ([0e97bb8](https://github.com/Celasha/Toolasha/commit/0e97bb8997d42dc2fc21edb4a779f394c55bb2a1))
- serialize character switch reinitialization ([9a216e4](https://github.com/Celasha/Toolasha/commit/9a216e4b183d527b027089dc8fdac00d56ada201))

## [2.87.4](https://github.com/Celasha/Toolasha/compare/v2.87.3...v2.87.4) (2026-08-06)

### Bug Fixes

- align House costs and Return with live state ([3143289](https://github.com/Celasha/Toolasha/commit/31432893b20972dcce478fa8f75a9b6016a56a0a))
- restore custom inventory and crafting summaries ([79cc798](https://github.com/Celasha/Toolasha/commit/79cc79829d847354648281744c24685150fafa28))
- restore queue-aware missing mats buying ([5eab17f](https://github.com/Celasha/Toolasha/commit/5eab17fefd43957484eeda97382a8753a6f6c9e3))
- TLA-014 — restore queue-aware missing mats, House live-state alignment, custom inventory/crafting summaries ([137d2b8](https://github.com/Celasha/Toolasha/commit/137d2b873926c4e9aa1fa14c2e87efb3560d62ee))

## [2.87.3](https://github.com/Celasha/Toolasha/compare/v2.87.2...v2.87.3) (2026-08-05)

### Bug Fixes

- deduplicate listeners and debounce by handler identity ([6022ce7](https://github.com/Celasha/Toolasha/commit/6022ce73ccede49ad57ee111c9645d175ffc2105))
- harden character switch lifecycle ownership ([4834312](https://github.com/Celasha/Toolasha/commit/48343123c042a19adebf19e35bebd888dfa8269d))
- scope enhancement history by character ([f44926a](https://github.com/Celasha/Toolasha/commit/f44926a5a180353d71fde912694b0b6910932103))

## [2.87.2](https://github.com/Celasha/Toolasha/compare/v2.87.1...v2.87.2) (2026-08-05)

### Bug Fixes

- bind marketplace shortcuts to owned sessions ([5254eb6](https://github.com/Celasha/Toolasha/commit/5254eb6544076f69aaa9496f1dabfac59cccd6f4))
- bound feature lifecycle resources ([ab4a2b4](https://github.com/Celasha/Toolasha/commit/ab4a2b4076bacc8a398f1f139dcba72484cb8564))
- scope combat stats persistence by character ([7acd80e](https://github.com/Celasha/Toolasha/commit/7acd80ead09f957ec9ca24c8c44d155b14224616))

## [2.87.1](https://github.com/Celasha/Toolasha/compare/v2.87.0...v2.87.1) (2026-08-04)

### Bug Fixes

- complete feature resource teardown ([421e29a](https://github.com/Celasha/Toolasha/commit/421e29a954bb496d534b88dc9913815cc4dcfdc0))
- snapshot lifecycle dispatch listeners ([03204a5](https://github.com/Celasha/Toolasha/commit/03204a5145bb3c2be6b83c6f1f89cac87c9812ed))

### Performance Improvements

- throttle action countdown updates ([8026ebb](https://github.com/Celasha/Toolasha/commit/8026ebb105246de8306af7c2b24af5894e3daec4))

## [2.87.0](https://github.com/Celasha/Toolasha/compare/v2.86.0...v2.87.0) (2026-08-03)

### Features

- add target hourly rate and minimum sell price to enhancement tooltips ([c3a286b](https://github.com/Celasha/Toolasha/commit/c3a286bff82a4444a195609fc5b93009f6819731))

### Bug Fixes

- guard against infinite sort loop when Pinned Actions is disabled ([47b6ede](https://github.com/Celasha/Toolasha/commit/47b6edeac7f115ee0208ba668595506428cc7c80))
- guard against infinite sort loop when Pinned Actions is disabled ([2a838e3](https://github.com/Celasha/Toolasha/commit/2a838e3d4e2f3ea7680265fabbb926f0306f57ff))
- read enhancing hourly rate via getSettingValue, not getSetting ([a2f3644](https://github.com/Celasha/Toolasha/commit/a2f36445be75a92ff10f02201cbd62e235ce7abf))
- resolve all 7 pre-existing lint warnings ([7fbff82](https://github.com/Celasha/Toolasha/commit/7fbff825ee1d41a424d2e71c010fe0d8fc5fd38b))
- resolve all 7 pre-existing lint warnings ([92f5501](https://github.com/Celasha/Toolasha/commit/92f5501a31c9326c4a7876b8b94fafc5d4f8e710))

## [2.86.0](https://github.com/Celasha/Toolasha/compare/v2.85.1...v2.86.0) (2026-08-03)

### Features

- section 1 — core/runtime foundation for TLA-001 autofill rework ([aae3773](https://github.com/Celasha/Toolasha/commit/aae377313ef8b9fec5d785ab8ef699c077994621))
- section 2 — migrate Actions and Crafting Plan material clicks to atomic arm() ([f00d032](https://github.com/Celasha/Toolasha/commit/f00d032d97413c41539d8e5cbb3097a3b5729385))
- section 3 — fix House marketplace lifecycle and Return flow ([30b8d5a](https://github.com/Celasha/Toolasha/commit/30b8d5a337d9d2591cdad7bdf49a765b86b6cbc8))
- tla-001 — marketplace autofill migrated to atomic arm() api with session enforcement ([5244784](https://github.com/Celasha/Toolasha/commit/524478483cad21d8399195c5001d2569eea8e4f9))

### Bug Fixes

- add autofill convergence poll, first-material arm, house resolver, layout anchor ([e766b26](https://github.com/Celasha/Toolasha/commit/e766b26d141c644764f37317cd22aab04f90029a))
- enforce single-owner marketplace sessions to prevent stale writes and orphaned tabs (TLA-001) ([ae6daef](https://github.com/Celasha/Toolasha/commit/ae6daefdb90b4aebfdfeb8e39541a3eabaaa39a1))
- include coin cost in alchemy mat limit calculation ([71a8fb8](https://github.com/Celasha/Toolasha/commit/71a8fb873cf2c87d8f8afe09cd55777712d1048e))
- overhaul guild idle detection and split into Online-Idle and Offline lists ([2a83b14](https://github.com/Celasha/Toolasha/commit/2a83b1451919047f1d233623b31244233d039698))
- run lint-and-build on every pull_request, not just after format sync ([#612](https://github.com/Celasha/Toolasha/issues/612)) ([cac16b4](https://github.com/Celasha/Toolasha/commit/cac16b4dd76b45184c9af297f68aa34dc44a3a12))

### Continuous Integration

- harden format-release-please install against incomplete npm ci ([#611](https://github.com/Celasha/Toolasha/issues/611)) ([fb2c800](https://github.com/Celasha/Toolasha/commit/fb2c800be0797445164dfd9208d02f101a3e93c0))

## [2.85.1](https://github.com/Celasha/Toolasha/compare/v2.85.0...v2.85.1) (2026-07-30)

### Performance Improvements

- use immediate writes for login-time storage snapshots ([18db361](https://github.com/Celasha/Toolasha/commit/18db36182633bee222481c7eeca2590d049ea6bc))

## [2.85.0](https://github.com/Celasha/Toolasha/compare/v2.84.0...v2.85.0) (2026-07-30)

### Features

- add idle members list to Guild Overview tab ([46ed6bd](https://github.com/Celasha/Toolasha/commit/46ed6bd6c4dfeadde5205d68f15ec2fd5f722c80))

### Bug Fixes

- close remaining TLA-002 lifecycle leaks across six features ([4282b9e](https://github.com/Celasha/Toolasha/commit/4282b9e6dda79528766bdc210d467bfb6863f70e))
- correct character isolation in settings importer (TLA-006) ([da4021f](https://github.com/Celasha/Toolasha/commit/da4021f4359214e3bdde146dde10e1dc951557f9))
- correct onSettingChange cleanup in four additional features ([56b9c5b](https://github.com/Celasha/Toolasha/commit/56b9c5b310ec6fd94e6eef05e80da356d817e9a9))
- guard null price at both unguarded call sites in listing age (TLA-008) ([2452994](https://github.com/Celasha/Toolasha/commit/2452994dea63e413d34d7f8738e40837fc67b03b))
- include boss spawns in Seek zone drop lookup ([593e913](https://github.com/Celasha/Toolasha/commit/593e913c2dc8d5f86c7339322bcc6c31a8636c02))
- preserve queued writes across IndexedDB failures (TLA-007) ([71f9e3c](https://github.com/Celasha/Toolasha/commit/71f9e3c4313f4d3f6355072554ef7efa26feae7d))
- prevent resource accumulation on same-character resyncs ([21102e5](https://github.com/Celasha/Toolasha/commit/21102e52cadecad3ed582fb10201a572772bd33b))
- remove document listeners when transient modals and popups close ([cf5314a](https://github.com/Celasha/Toolasha/commit/cf5314ac8b7f01be96adc4640ecf31d7c777a4ea))
- remove duplicate character_switching listener from chat-commands ([df80f51](https://github.com/Celasha/Toolasha/commit/df80f511e9a0c624fe02977bbec3020fb7e6e0d4))
- remove duplicate parsePrice that discarded B suffix (TLA-008) ([ee4eed7](https://github.com/Celasha/Toolasha/commit/ee4eed74a609bb2e73d7ce0c22ca092b2a4302ea))
- remove task card min-height style when reroll tracker is disabled ([2d3a2b0](https://github.com/Celasha/Toolasha/commit/2d3a2b0759ccda9cd8d3a83d2bb983d35f7d6850))
- remove WebSocket prototype addEventListener/onmessage wrapping ([5824eca](https://github.com/Celasha/Toolasha/commit/5824ecad6c7d1f85f26c46960b17ac66a2fb9d24))
- replace unbounded debounce array with O(1) latest-value retention ([e9ef830](https://github.com/Celasha/Toolasha/commit/e9ef83020e90f5bb991e094e7008023750a7b47f))
- replace undefined SCRIPT_COLOR_PRIMARY/SECONDARY references (TLA-009) ([4135ecc](https://github.com/Celasha/Toolasha/commit/4135eccf11b4b76056f122a62b301dccf4d2b6d9))
- separate melee damage styles in upgrade tier progression ([f303d2e](https://github.com/Celasha/Toolasha/commit/f303d2e788c141316e1632e899a9ed63db814363))

### Tests

- add source-scan guard for forbidden config color names (TLA-009) ([0be2418](https://github.com/Celasha/Toolasha/commit/0be2418c77b04b2108368bea4593af0ad8723881))

## [2.84.0](https://github.com/Celasha/Toolasha/compare/v2.83.0...v2.84.0) (2026-07-27)

### Features

- add Protection sort mode to task sorter ([f160f54](https://github.com/Celasha/Toolasha/commit/f160f548e66cda38d68c41b8313bcec3ee6aad36))

### Bug Fixes

- remove stale Rec badge when skip threshold is edited ([e2d5ad6](https://github.com/Celasha/Toolasha/commit/e2d5ad68d880a5cec4ee0c10192c096343844c68))
- skip battle counter injection when no active combat action ([46db6ec](https://github.com/Celasha/Toolasha/commit/46db6ecae50f76260dd2149525189b2dbe75e794))

## [2.83.0](https://github.com/Celasha/Toolasha/compare/v2.82.1...v2.83.0) (2026-07-26)

### Features

- add draggable modals with remembered position ([5d41e5a](https://github.com/Celasha/Toolasha/commit/5d41e5a4e3d315d1e479908f2e26efa13dd7279f))
- consolidate lab sim inputs into Configure tab with auto-loadout ([7cb624e](https://github.com/Celasha/Toolasha/commit/7cb624e89db01aa0a6f43c33fa001932ef7b7631))
- overhaul skilling optimizer to show loadout-relative progression ([efb990f](https://github.com/Celasha/Toolasha/commit/efb990f21a67ab5de8fe80f5454987b7bb1aa810))

### Bug Fixes

- give Lab Simulator its own independent setting ([33e405a](https://github.com/Celasha/Toolasha/commit/33e405ad21e0847564726f8ae1c4bb94b9ec699d))
- make skilling optimizer score alchemy equipment correctly ([400b148](https://github.com/Celasha/Toolasha/commit/400b148715a6b908bf2da8375736d92e0da6d35a))
- register skillingOptimizer in config features map ([dc53b94](https://github.com/Celasha/Toolasha/commit/dc53b94f8bc969df00de090106b3fa95452001f4))
- sort loadout dropdowns by server ordinal ([acfca19](https://github.com/Celasha/Toolasha/commit/acfca19dd0a4227a2bc39bbad57afaa4d24d3264))

## [2.82.1](https://github.com/Celasha/Toolasha/compare/v2.82.0...v2.82.1) (2026-07-24)

### Bug Fixes

- defer skilling optimizer style injection until DOM is ready ([dba550b](https://github.com/Celasha/Toolasha/commit/dba550ba4692b814f684c3ebf5375a5ce4f4e779))
- rebuild equipment section when skill changes in simulator ([fd2d06a](https://github.com/Celasha/Toolasha/commit/fd2d06a2a9425900f3daf405a3071ffaad0e8778))

### Code Refactoring

- split leaderboard XP tracking into independent feature ([4d2fc58](https://github.com/Celasha/Toolasha/commit/4d2fc58defa8dbe45fe067ea449be39117d828dd))

## [2.82.0](https://github.com/Celasha/Toolasha/compare/v2.81.0...v2.82.0) (2026-07-24)

### Features

- add Skilling Simulator and Optimizer tab to character panel ([3318f48](https://github.com/Celasha/Toolasha/commit/3318f48634cce30a4f3338deb999213128f2d4f8))
- make all My Listings table headers sortable ([81f1a54](https://github.com/Celasha/Toolasha/commit/81f1a54e5817f60c25aae4f183a7355ab2db79a2))

### Bug Fixes

- show drink timer on Alchemy and Enhancing panels ([2a3c25e](https://github.com/Celasha/Toolasha/commit/2a3c25e467c4e63255ce158c91ec56155db2579d))
- use profit as secondary sort when sorting Best Items by XP, and vice versa ([bb6b66e](https://github.com/Celasha/Toolasha/commit/bb6b66e83ce6b9be1f36cc0f2d0570c669cf166b))

## [2.81.0](https://github.com/Celasha/Toolasha/compare/v2.80.2...v2.81.0) (2026-07-23)

### Features

- add listing refresh navigator to My Listings page ([107c118](https://github.com/Celasha/Toolasha/commit/107c11877a34cd2315e8a94255fc6d833a28a3c3))

## [2.80.2](https://github.com/Celasha/Toolasha/compare/v2.80.1...v2.80.2) (2026-07-22)

### Bug Fixes

- compute upgrade advisor DPS from actual damage dealt instead of XP/hr ([cf83826](https://github.com/Celasha/Toolasha/commit/cf83826bc534adfb1629e9458942c3ed56ab5553))
- key player leaderboard XP history by category to prevent cross-category contamination ([9090a6a](https://github.com/Celasha/Toolasha/commit/9090a6aad1cd5f787e74ee65cde9dfb312256a74))
- use refined item costs for mirror path instead of non-refined base item ([9dd1941](https://github.com/Celasha/Toolasha/commit/9dd1941bebad166edf33cdafe008fe9c5c143cbc))

## [2.80.1](https://github.com/Celasha/Toolasha/compare/v2.80.0...v2.80.1) (2026-07-22)

### Bug Fixes

- skip sort registration in max-produceable for gathering panels ([afbaa9a](https://github.com/Celasha/Toolasha/commit/afbaa9a60d58815b929a640ea5746afa383f13c7))

## [2.80.0](https://github.com/Celasha/Toolasha/compare/v2.79.0...v2.80.0) (2026-07-22)

### Features

- use session-based XP/hr for combat skills ([2494e52](https://github.com/Celasha/Toolasha/commit/2494e52d5cea024baf55a50b12157bb4cdf02afd))

### Bug Fixes

- register production panels with sort manager when pinned page is off ([f79a20c](https://github.com/Celasha/Toolasha/commit/f79a20c5c55c0e09101069f6957f8b1f10eee3b3))

## [2.79.0](https://github.com/Celasha/Toolasha/compare/v2.78.0...v2.79.0) (2026-07-22)

### Features

- add configurable whisper template for guild trial unsigned members ([f8cd052](https://github.com/Celasha/Toolasha/commit/f8cd052aa0252aa0fc6b7e07fb969f86a7b3709a))
- add per-player DPS to combat sim results ([65b564d](https://github.com/Celasha/Toolasha/commit/65b564d91c68fa5640eb72829cb3300f8f810aea))

### Bug Fixes

- correct guild shrine costs and enhance protect-from race condition ([81796a1](https://github.com/Celasha/Toolasha/commit/81796a1be4512436b92b1868a9928062b01216b4))
- stabilize task card heights and fix task reroll tracker display ([7c6aa23](https://github.com/Celasha/Toolasha/commit/7c6aa230b9a906c4163e39886974a60bf78dbd5d))

## [2.78.0](https://github.com/Celasha/Toolasha/compare/v2.77.2...v2.78.0) (2026-07-21)

### Features

- add exchange advisor to guild credit modal ([66d11b5](https://github.com/Celasha/Toolasha/commit/66d11b5e5a09b261642df3b2ad14d3452ee2c259))
- add mana run out, debuff on level gap, and wipe event log to combat sim results ([0a8fbd9](https://github.com/Celasha/Toolasha/commit/0a8fbd9dc016720d351bd026217594ea249872a8))
- add shrine upgrade planner to guild credit exchange panel ([783a04a](https://github.com/Celasha/Toolasha/commit/783a04a0639c52931dc2c98c2b005e73c2ae0e82))

### Bug Fixes

- return defaultValue from storage.get when stored value is null ([7e5ce1e](https://github.com/Celasha/Toolasha/commit/7e5ce1eb0ceff763a5c92cf545e6ca29dfd4c6b9))

## [2.77.2](https://github.com/Celasha/Toolasha/compare/v2.77.1...v2.77.2) (2026-07-19)

### Bug Fixes

- resolve [Unknown action] for items with mismatched display name and HRID ([3190702](https://github.com/Celasha/Toolasha/commit/3190702ce5c704b94c3face20a1ad1a0c0d32137))

## [2.77.1](https://github.com/Celasha/Toolasha/compare/v2.77.0...v2.77.1) (2026-07-19)

### Bug Fixes

- remove parentheses from trial tier badge to prevent line wrap ([4f9f484](https://github.com/Celasha/Toolasha/commit/4f9f4848b9ef1cd3de025d4a0dae58af7a7b9a4a))

## [2.77.0](https://github.com/Celasha/Toolasha/compare/v2.76.0...v2.77.0) (2026-07-19)

### Features

- show tier label on guild trial tiles ([5692a3e](https://github.com/Celasha/Toolasha/commit/5692a3e0af918805c106cf94b5831773f73c726f))

## [2.76.0](https://github.com/Celasha/Toolasha/compare/v2.75.0...v2.76.0) (2026-07-19)

### Features

- add Copy List button to guild trial signup modals ([c60b883](https://github.com/Celasha/Toolasha/commit/c60b88345846320592a50a44f2b7b96e548199c9))
- auto-fill enhancement target level from settings ([54dfa65](https://github.com/Celasha/Toolasha/commit/54dfa659813313e240f88550889af1ecefb9b16a))
- auto-fill optimal protect-from level when protection item is set ([7b44dba](https://github.com/Celasha/Toolasha/commit/7b44dba83598026aa7121a6a35359c5f9273464e))

### Bug Fixes

- decrement and remove shrine missing mats tabs on purchase ([2a3032a](https://github.com/Celasha/Toolasha/commit/2a3032a4bf13a6bb14564c208a1c8b8215632407))

## [2.75.0](https://github.com/Celasha/Toolasha/compare/v2.74.2...v2.75.0) (2026-07-18)

### Features

- add missing mats marketplace button to shrine upgrade cost table ([89f51bc](https://github.com/Celasha/Toolasha/commit/89f51bc02fcd1d6684aa45f19f34eff7084f0043))
- add missing mats marketplace tabs to shrine upgrade modal ([3656e84](https://github.com/Celasha/Toolasha/commit/3656e843fd44210d7fad91f86fcfe62b288f358d))

### Bug Fixes

- include guild shrine buffs in combat simulator ([667a2e7](https://github.com/Celasha/Toolasha/commit/667a2e7ac6548bb39227ccbc6349cf75bc8ac5b5))
- show guild shrine buffs in action breakdown displays ([93e47fc](https://github.com/Celasha/Toolasha/commit/93e47fc268ddd4a5f3219daf2c0b3ea2deccb782))

## [2.74.2](https://github.com/Celasha/Toolasha/compare/v2.74.1...v2.74.2) (2026-07-18)

### Bug Fixes

- add expand button to abilities & triggers panel to avoid scrolling ([40e68c7](https://github.com/Celasha/Toolasha/commit/40e68c747267ff93cce4c6e5d1ef69eeb54741b9))

## [2.74.1](https://github.com/Celasha/Toolasha/compare/v2.74.0...v2.74.1) (2026-07-18)

### Bug Fixes

- include guild shrine buffs in all skilling calculations ([f2b444f](https://github.com/Celasha/Toolasha/commit/f2b444f8bf89abd85103309ce00a55deac19cc5a))

## [2.74.0](https://github.com/Celasha/Toolasha/compare/v2.73.0...v2.74.0) (2026-07-17)

### Features

- add option to hide Guild notification badge in sidebar ([a75e91f](https://github.com/Celasha/Toolasha/commit/a75e91fe25f397773bf880aa71467719b7955234))
- auto-advance to next sell queue tab when item sells out ([0ffb3e6](https://github.com/Celasha/Toolasha/commit/0ffb3e6933a2621b4cdda17ebc77e54ecc55b715))

### Bug Fixes

- correct Game Mode sort misalignment and Activity hidden-status ordering ([3fc4b2a](https://github.com/Celasha/Toolasha/commit/3fc4b2a02fbb470edad6940f7bed66cea5e8882b))
- handle DD/MM date format in dungeon tracker chat timestamp parser ([903c353](https://github.com/Celasha/Toolasha/commit/903c3534705ae182d602e377cf38ef016b40a9e9))
- preserve blue ocean badges when hiding guild and labyrinth badges ([5e026d8](https://github.com/Celasha/Toolasha/commit/5e026d8dedd84534cd5c5f407032e376912fd6d1))

## [2.73.0](https://github.com/Celasha/Toolasha/compare/v2.72.2...v2.73.0) (2026-07-15)

### Features

- add Sell Queue — Shift+RightClick inventory items to sell ([c38aa7b](https://github.com/Celasha/Toolasha/commit/c38aa7b8ae918e6c070184e758f0cca9503d4afd))

## [2.72.2](https://github.com/Celasha/Toolasha/compare/v2.72.1...v2.72.2) (2026-07-15)

### Bug Fixes

- add clickable ask/bid column sorting to guild credit modals ([739f516](https://github.com/Celasha/Toolasha/commit/739f516a1516129fb99dcd2ec70ee3f8ef023ac4))
- show top-3 conversion options in shrine upgrade cost table ([17eb9f4](https://github.com/Celasha/Toolasha/commit/17eb9f4705270581507085af8c334938b100e98a))

## [2.72.1](https://github.com/Celasha/Toolasha/compare/v2.72.0...v2.72.1) (2026-07-15)

### Bug Fixes

- hide pin icons on tiles when pinned actions page is disabled ([d238dc9](https://github.com/Celasha/Toolasha/commit/d238dc9728cf32eb98c66d40a87932d8c7fc29a9))
- relocate Activity column and correct per-tab placement ([209577e](https://github.com/Celasha/Toolasha/commit/209577e215924f00789ce03518322c00524a1522))

### Code Refactoring

- reorganize settings into 25 focused groups ([3117c91](https://github.com/Celasha/Toolasha/commit/3117c910ed6ea70071da9ba49716763413ffba73))
- split profit/hr and exp/hr tile settings by action type ([6b6d533](https://github.com/Celasha/Toolasha/commit/6b6d533d203822fa16245bbb42568dc5ed1273df))

## [2.72.0](https://github.com/Celasha/Toolasha/compare/v2.71.1...v2.72.0) (2026-07-15)

### Features

- add gold cost per credit table to guild credit exchange modals ([5af726c](https://github.com/Celasha/Toolasha/commit/5af726c4217ed0a5bef51119abe68caf8f92ea66))
- add per-character selector to Copy Settings button ([507501b](https://github.com/Celasha/Toolasha/commit/507501b14163781703be0fd73bb170fc2fc43841))
- add per-column toggles and tab routing for guild Members columns ([7841384](https://github.com/Celasha/Toolasha/commit/78413843607b00404a4f2f3ff5c8a743c68ef12a))
- add shrine upgrade cost table and ask/bid columns to guild credit modals ([501cc92](https://github.com/Celasha/Toolasha/commit/501cc92a0d94aa6258ae6357c200b1ac14c64d8e))

### Bug Fixes

- always initialize max-produceable feature regardless of setting ([a4c0198](https://github.com/Celasha/Toolasha/commit/a4c0198cce5bfddb875c436109c0212c1150d5fd))
- exclude new members from unsigned trial list until next reset ([d128583](https://github.com/Celasha/Toolasha/commit/d12858389805c8aaa66c0377e8fc5a47e38b3f9c))

## [2.71.1](https://github.com/Celasha/Toolasha/compare/v2.71.0...v2.71.1) (2026-07-14)

### Bug Fixes

- unify action panel into a single scroll container ([1139933](https://github.com/Celasha/Toolasha/commit/1139933f0e218e21cfdd0180fc7228f1289ea21e))

## [2.71.0](https://github.com/Celasha/Toolasha/compare/v2.70.2...v2.71.0) (2026-07-14)

### Features

- show unsigned trial members list in guild Trials tab ([2fc01ce](https://github.com/Celasha/Toolasha/commit/2fc01ceb574df0fe311a3e6a13e283f4507e3dec))

### Bug Fixes

- add Activity column to guild Contributions tab ([7c70384](https://github.com/Celasha/Toolasha/commit/7c703843a88466bfeadb7321c72a274d29710539))
- sort Weekly XP column numerically with K/M suffix support ([6687524](https://github.com/Celasha/Toolasha/commit/66875241f18e849289c65e47e2ef8906fe23cef7))

### Miscellaneous Chores

- remove loadoutSort feature superseded by native game drag-and-drop ([b44502c](https://github.com/Celasha/Toolasha/commit/b44502cff80e8a0d863ccb706f6249850f1607c6))

## [2.70.2](https://github.com/Celasha/Toolasha/compare/v2.70.1...v2.70.2) (2026-07-13)

### Bug Fixes

- make action panel bottom section scrollable ([9708195](https://github.com/Celasha/Toolasha/commit/9708195dd489e0c008eec0f707a8837e2003abf2))
- prevent Build button collapse when cumulative section is tall ([4f6b0a3](https://github.com/Celasha/Toolasha/commit/4f6b0a33e231650d09e998d2136cc98e11b6bfea))

## [2.70.1](https://github.com/Celasha/Toolasha/compare/v2.70.0...v2.70.1) (2026-07-10)

### Bug Fixes

- show ask total in tooltip even when bid is missing ([b74a82c](https://github.com/Celasha/Toolasha/commit/b74a82c02ee1825759ad77e101eef08ceb066104))

## [2.70.0](https://github.com/Celasha/Toolasha/compare/v2.69.2...v2.70.0) (2026-07-10)

### Features

- add drink timer to skill panel consumables section ([08409f2](https://github.com/Celasha/Toolasha/commit/08409f2ce281a7a00ec7cfbd4fb1b612f392f6d3))

### Bug Fixes

- always show ×count in item tooltip price line ([17ed970](https://github.com/Celasha/Toolasha/commit/17ed9701e475ab6a6e481e726b8043a55d74928f))

## [2.69.2](https://github.com/Celasha/Toolasha/compare/v2.69.1...v2.69.2) (2026-07-06)

### Bug Fixes

- exclude out-of-stock drinks from artisan bonus calculations ([421f3db](https://github.com/Celasha/Toolasha/commit/421f3db9fc012ce639b0685549b6bf24442a824e))

## [2.69.1](https://github.com/Celasha/Toolasha/compare/v2.69.0...v2.69.1) (2026-07-06)

### Bug Fixes

- add configurable thresholds to cap reroll protection ([1fb551c](https://github.com/Celasha/Toolasha/commit/1fb551c4478e4238eae13e1668f16a1c501a9343))

## [2.69.0](https://github.com/Celasha/Toolasha/compare/v2.68.1...v2.69.0) (2026-07-06)

### Features

- add global reroll-at-cap protection to task reroll protection ([e0aef30](https://github.com/Celasha/Toolasha/commit/e0aef30b3a19437f60a4356e8b3cf188985f0eb7))

## [2.68.1](https://github.com/Celasha/Toolasha/compare/v2.68.0...v2.68.1) (2026-07-01)

### Bug Fixes

- correct efficiency in level calculator and Total time display ([419c4c8](https://github.com/Celasha/Toolasha/commit/419c4c822ade9ec6c18db078373aa6eb6c245c5a))
- keep guild Joined date on a single line ([860b373](https://github.com/Celasha/Toolasha/commit/860b3730dd21a7ac1aa8c142d7e8d02dca5395dc))
- use saved loadout snapshot for XP, time, and material predictions ([1722782](https://github.com/Celasha/Toolasha/commit/17227821b0f0eac052ae513baecadc705bfc2f82))

## [2.68.0](https://github.com/Celasha/Toolasha/compare/v2.67.7...v2.68.0) (2026-06-27)

### Features

- add Expand All / Collapse All buttons to Custom Tabs ([8d4e367](https://github.com/Celasha/Toolasha/commit/8d4e367c2fe1c31b42231e8379b7099246f7054c))
- prefix queue completion times with date when not today ([ebab9d2](https://github.com/Celasha/Toolasha/commit/ebab9d2c57590f97f5c8b1750ab2e6b28803e69e))

### Bug Fixes

- show MooPass wisdom line in XP bonus breakdown ([95d5146](https://github.com/Celasha/Toolasha/commit/95d5146a1e286a49671a949fe5593292a1f598cb))

## [2.67.7](https://github.com/Celasha/Toolasha/compare/v2.67.6...v2.67.7) (2026-06-26)

### Bug Fixes

- use inline-flex to force action-bar time line to one row ([e4b6260](https://github.com/Celasha/Toolasha/commit/e4b62603fe1bc58525065227f205f2faf7f836cb))

## [2.67.6](https://github.com/Celasha/Toolasha/compare/v2.67.5...v2.67.6) (2026-06-26)

### Bug Fixes

- keep action-bar time/icon line together on narrow screens ([96eda6a](https://github.com/Celasha/Toolasha/commit/96eda6af4a1975e3d7143086a535cdd5042d292d))
- use 2-digit year in formatDateTime to keep guild Joined column on one line ([ced1d5c](https://github.com/Celasha/Toolasha/commit/ced1d5c52ee50e502d3de60cd7878702f6bd4ae6))

## [2.67.5](https://github.com/Celasha/Toolasha/compare/v2.67.4...v2.67.5) (2026-06-24)

### Bug Fixes

- restore year on guild Joined column ([ba2b5e1](https://github.com/Celasha/Toolasha/commit/ba2b5e172ebfde77b69c5cc81dd53b89698b810c))

### Documentation

- clarify networth setting labels to match actual behavior ([eb833aa](https://github.com/Celasha/Toolasha/commit/eb833aaaa3dddefc094b039396fa4e21aa41647e))

## [2.67.4](https://github.com/Celasha/Toolasha/compare/v2.67.3...v2.67.4) (2026-06-21)

### Performance Improvements

- also gate badge fallback enhancement-cost calc on networth feature ([9d62d61](https://github.com/Celasha/Toolasha/commit/9d62d614a5e71aedc7de18e377e5a2ebdcf6389b))

## [2.67.3](https://github.com/Celasha/Toolasha/compare/v2.67.2...v2.67.3) (2026-06-21)

### Performance Improvements

- skip enhancement-cost badge calc when networth is disabled ([e95445f](https://github.com/Celasha/Toolasha/commit/e95445f6dfe19b5e9c3d0fac63bd0a0a74202bca))

### Continuous Integration

- run format workflow on bot pushes to release-please PRs ([eed699d](https://github.com/Celasha/Toolasha/commit/eed699dcbeece9c6bef6104e5c9748fa2816fc66))

## [2.67.2](https://github.com/Celasha/Toolasha/compare/v2.67.1...v2.67.2) (2026-06-21)

### Miscellaneous Chores

- format release notes ([38444c6](https://github.com/Celasha/Toolasha/commit/38444c65a6185dd42824b6388baa0ec41b7f284f))

## [2.67.1](https://github.com/Celasha/Toolasha/compare/v2.67.0...v2.67.1) (2026-06-21)

### Bug Fixes

- stop stale Attempt #N label from leaking into regular combat ([a85b867](https://github.com/Celasha/Toolasha/commit/a85b867cf0201e44cf065d3be5247443520581c8))
- surface refined weapon as upgrade for offensive items ([4595d1c](https://github.com/Celasha/Toolasha/commit/4595d1cf79d154f935ae151884ad922be670c5e6))
- surface T95 tier jumps and style-matched off-hands in upgrade advisor ([f31dbc1](https://github.com/Celasha/Toolasha/commit/f31dbc1f10f73d84b29e66f47343cde8d0d0d294))
- wire combatStats setting to feature gate ([5f63226](https://github.com/Celasha/Toolasha/commit/5f63226220a71d02b8ce5bb1ac959eefa3c01939))

## [2.67.0](https://github.com/Celasha/Toolasha/compare/v2.66.0...v2.67.0) (2026-06-20)

### Features

- add cost summary block to production action panels ([655dfd2](https://github.com/Celasha/Toolasha/commit/655dfd2b2c3140db9efbebc1de8620505d00af59))
- add sortable Progress column header to My Listings table ([3b1191e](https://github.com/Celasha/Toolasha/commit/3b1191ee06a15e3ef0987deeec51ff1b64b85a69))

### Bug Fixes

- apply correct dungeon chest quantity formula in combat sim ([3662b7c](https://github.com/Celasha/Toolasha/commit/3662b7c9052a0b7fb2c074a95c0f41333bcd724e))
- apply Custom Tab drag-drop layout before debounced save ([cf80e06](https://github.com/Celasha/Toolasha/commit/cf80e064d42c611a8ff1c6f287e8718defb2fa95))
- exclude own listings from Top Order Price/Age on My Listings ([445f2ba](https://github.com/Celasha/Toolasha/commit/445f2baee87866061e7ebe93cd95cc8e1c9f646e))
- make Marketplace "Count equipped items" setting actually toggle ([1dab506](https://github.com/Celasha/Toolasha/commit/1dab50651af54a632d93a532b0ee53040b480c51))
- prevent orphan outside-click listeners from deferred attachment race ([9500b1b](https://github.com/Celasha/Toolasha/commit/9500b1b5461af1fe429f8fc6d236ad09ebe1b303))
- refresh action-bar profit when pricing mode changes ([4976742](https://github.com/Celasha/Toolasha/commit/4976742fa86d7baade06425c4e58050a1adaf1a5))
- sync per-loadout Custom Tab binding independently of mixed exact mode ([36f07d1](https://github.com/Celasha/Toolasha/commit/36f07d1ced4b92d4a06489dffa84f20b02620b09))

### Miscellaneous Chores

- add Paradoxian to userscript header acknowledgements ([16378aa](https://github.com/Celasha/Toolasha/commit/16378aa3e35fbeca556636e1a7537c2e19ed2000))

## [2.66.0](https://github.com/Celasha/Toolasha/compare/v2.65.0...v2.66.0) (2026-06-18)

### Features

- add current action profit display to action bar ([9f4a5a4](https://github.com/Celasha/Toolasha/commit/9f4a5a408619c8cda3e78391d0811df7e5910610))

### Bug Fixes

- add alchemy action profit to queue tooltip and action bar ([371c236](https://github.com/Celasha/Toolasha/commit/371c236f15584ae21316158ac16568b60429b83e))
- capitalize monster names and show recommended skip in lab sim results ([3a0a689](https://github.com/Celasha/Toolasha/commit/3a0a689b70b8d2f9a86b0d2229731e5f17379a75))
- clean up history buffers and observers when chat extender is disabled ([53f8ce5](https://github.com/Celasha/Toolasha/commit/53f8ce502491f6ebf0f21cc28af571d6ce21eb38))
- include coin costs in enhancement XPH calculator metrics ([bdf146e](https://github.com/Celasha/Toolasha/commit/bdf146e5334d5f284c4ac46ab962fee2f1d35d4e))
- recognize short numeric character IDs during settings import ([4659c45](https://github.com/Celasha/Toolasha/commit/4659c455c2fce56364d4911c126dda5341a80155))
- resolve hanging Promises from debounced storage writes ([8ed8cc9](https://github.com/Celasha/Toolasha/commit/8ed8cc91996fc705eec24f665dd1a1ccb9e6b2cd))
- sync pop-out chat channel list with visible game tabs ([f03fd2b](https://github.com/Celasha/Toolasha/commit/f03fd2bd0111025d9dc9524d1310c2d08fcc9044))
- sync Settings UI disabled state and checkboxWithButton after All Off ([424bca0](https://github.com/Celasha/Toolasha/commit/424bca018f554ca1cd0cf75d9f5b365a2adf0e84))
- use DOM observer for chat commands input attachment ([a7a120b](https://github.com/Celasha/Toolasha/commit/a7a120b84af9e25c3e027e91d9ca2cd5aeea90f0))

### Miscellaneous Chores

- remove guild activity calculator (pending game redesign) ([2250ef1](https://github.com/Celasha/Toolasha/commit/2250ef1b4bea777d4423f49342608830a060220c))

## [2.65.0](https://github.com/Celasha/Toolasha/compare/v2.64.5...v2.65.0) (2026-06-16)

### Features

- add max threads setting for combat simulator ([4f8105c](https://github.com/Celasha/Toolasha/commit/4f8105c5931103258a29a3badb597ad27d18630e))

### Bug Fixes

- clear labyrinth attempt flag when entering regular combat ([6722bd8](https://github.com/Celasha/Toolasha/commit/6722bd8ebdf912c891454e3026ae36c670185cad))
- use handleChangeNavTarget for enhancement return navigation ([0e8e6b8](https://github.com/Celasha/Toolasha/commit/0e8e6b8d9918e3f24b4ab6458a618af0062ab635))

## [2.64.5](https://github.com/Celasha/Toolasha/compare/v2.64.4...v2.64.5) (2026-06-15)

### Bug Fixes

- restore click-to-view-details on comparison scenario rows ([f74420c](https://github.com/Celasha/Toolasha/commit/f74420ccf64eafdb9279903804d73040b4f75127))

## [2.64.4](https://github.com/Celasha/Toolasha/compare/v2.64.3...v2.64.4) (2026-06-15)

### Bug Fixes

- resolve enhancement levels from all owned items in combat loadout ([e9d52ad](https://github.com/Celasha/Toolasha/commit/e9d52ad0308ef026338857974215a34379684ecd))

## [2.64.3](https://github.com/Celasha/Toolasha/compare/v2.64.2...v2.64.3) (2026-06-15)

### Bug Fixes

- include gathering/gourmet buffs in labyrinth double progress chance ([99ef59e](https://github.com/Celasha/Toolasha/commit/99ef59e3b1bf85aec1bc4e3e5c378d443bba1b49))

## [2.64.2](https://github.com/Celasha/Toolasha/compare/v2.64.1...v2.64.2) (2026-06-15)

### Bug Fixes

- use labyrinth loadout equipment for skilling clear rate ([a220eb9](https://github.com/Celasha/Toolasha/commit/a220eb998fbaa00f75dca567bff0461752685dcc))

### Performance Improvements

- make combatStats and chatCommands initialize non-blocking ([304b742](https://github.com/Celasha/Toolasha/commit/304b742e9935fafe1beef07055d825cca02eda22))

## [2.64.1](https://github.com/Celasha/Toolasha/compare/v2.64.0...v2.64.1) (2026-06-14)

### Bug Fixes

- use base + tea crate only for labyrinth room-assignment effective level ([832da33](https://github.com/Celasha/Toolasha/commit/832da336fab14fddbe91f6b8b5dda1ebb79354f8))

## [2.64.0](https://github.com/Celasha/Toolasha/compare/v2.63.0...v2.64.0) (2026-06-14)

### Features

- add net worth pricing mode setting (ask/bid) ([4b0026e](https://github.com/Celasha/Toolasha/commit/4b0026e9c15f7195ccd7e09a41326db40c974057))

### Bug Fixes

- correct max produceable calculation for self-upgrade recipes ([9144a02](https://github.com/Celasha/Toolasha/commit/9144a020e7c686c2eb2d1edef96ca9d73837c8f7))
- decouple queue length estimation from listing age display setting ([41d29f4](https://github.com/Celasha/Toolasha/commit/41d29f403cdabd0971ed06707215b3d0f3d89fd1))
- labyrinth recommendations allow negative thresholds and exclude tea from combat level ([0ffa5d1](https://github.com/Celasha/Toolasha/commit/0ffa5d11f6ec37c1a4c408fa616f7e73652732e7))
- persist custom tab drag/drop changes across page reload ([1d1ec72](https://github.com/Celasha/Toolasha/commit/1d1ec726748e63fcf7eb8f6ff37e0ce751a10e74))
- prevent Add to Tab dropdown from leaking document click listeners ([2682ca1](https://github.com/Celasha/Toolasha/commit/2682ca15a38da2fb4f19c636f4c6f947bae891e7))
- refresh production profit UI when drinks or equipment change ([e254edf](https://github.com/Celasha/Toolasha/commit/e254edf9983ecd94132b6a320a9d109cee741658))
- respect "Use highest enhancement level" setting in custom tab auto-sync ([da843dd](https://github.com/Celasha/Toolasha/commit/da843dd6acbd5e60741f2aa654c2e4706eb6917c))

## [2.63.0](https://github.com/Celasha/Toolasha/compare/v2.62.14...v2.63.0) (2026-06-13)

### Features

- add configurable number format mode and precision settings ([53349ba](https://github.com/Celasha/Toolasha/commit/53349bacc7d4b84a56285ebf661382fbd45ce313))
- add guild activity calculator and simulator ([955c78e](https://github.com/Celasha/Toolasha/commit/955c78e3242b550158934d98f1db2ab63d1354c6))

### Bug Fixes

- add missing Help channel to pop-out chat ([b497147](https://github.com/Celasha/Toolasha/commit/b49714755c57e2a603ee615e12b34c60e3dbc4af))
- calculate task gold/hr using total task time instead of time remaining ([09a6168](https://github.com/Celasha/Toolasha/commit/09a61687d0751dc4333a583c391977c9b4cf91ba))
- correct labyrinth combat skip recommendations and add MooPass buffs ([b44dd1b](https://github.com/Celasha/Toolasha/commit/b44dd1b3c7395d8f22accbe6c02b94ef41c40843))
- use matchCurrentActionFromText for queue ETA current action detection ([993bbd1](https://github.com/Celasha/Toolasha/commit/993bbd1247c1b87469e8d67d73b0670c92535b3e))

## [2.62.14](https://github.com/Celasha/Toolasha/compare/v2.62.13...v2.62.14) (2026-06-11)

### Code Refactoring

- unify date/time and number formatting across all features ([a4a609e](https://github.com/Celasha/Toolasha/commit/a4a609ea25674412a3c1bf7bdceffe6dbbb2ffa3))

## [2.62.13](https://github.com/Celasha/Toolasha/compare/v2.62.12...v2.62.13) (2026-06-11)

### Bug Fixes

- exclude enhanced items from inventory count and add dynamic toggle ([6103c4f](https://github.com/Celasha/Toolasha/commit/6103c4f01f08b3b24285eea6a4d31e742d0f74aa))

## [2.62.12](https://github.com/Celasha/Toolasha/compare/v2.62.11...v2.62.12) (2026-06-10)

### Bug Fixes

- prevent action filter from clearing panels registered in same mutation batch ([67a706a](https://github.com/Celasha/Toolasha/commit/67a706a5f5d29ded6463dec667b17e9fd0f56605))

## [2.62.11](https://github.com/Celasha/Toolasha/compare/v2.62.10...v2.62.11) (2026-06-09)

### Bug Fixes

- hide newly registered panels that don't match active filter ([8ff33ff](https://github.com/Celasha/Toolasha/commit/8ff33ffccb6c8f4f8337cb23d120726946296184))

## [2.62.10](https://github.com/Celasha/Toolasha/compare/v2.62.9...v2.62.10) (2026-06-08)

### Bug Fixes

- align move buttons in tab editor by rendering hidden placeholders ([e57d6aa](https://github.com/Celasha/Toolasha/commit/e57d6aa6c660f5b75d33232bd74c44e951c8962b))
- crash in \_checkBindingEnhancements when cache is nulled mid-loop ([8b2155e](https://github.com/Celasha/Toolasha/commit/8b2155eb13e839853fdef7dc82c1d83848dcf31f))

## [2.62.9](https://github.com/Celasha/Toolasha/compare/v2.62.8...v2.62.9) (2026-06-08)

### Bug Fixes

- add "Move to bottom" button in custom tab editor ([e47b4cb](https://github.com/Celasha/Toolasha/commit/e47b4cb396e80fc4ba5c119c931817765f94f904))
- preserve scroll position when removing items in tab editor ([d7e0f39](https://github.com/Celasha/Toolasha/commit/d7e0f3957801d1ba99167350cd2241bd062ecef6))
- prevent drag listener accumulation on custom inventory tab tiles ([cae18f3](https://github.com/Celasha/Toolasha/commit/cae18f370b9c3045748d63fee5bdc5bd55a3facf))

## [2.62.8](https://github.com/Celasha/Toolasha/compare/v2.62.7...v2.62.8) (2026-06-07)

### Bug Fixes

- action panel button labels resetting to defaults on page reload ([67ad2a3](https://github.com/Celasha/Toolasha/commit/67ad2a3548871764bdca10591c090ce7a1c18a88))
- hide Scroll Simulation button when setting is disabled ([58c1ef7](https://github.com/Celasha/Toolasha/commit/58c1ef7777b821066cf9c6e5d9db98fd3edfea6e))
- use live networth for rate/hr calculation instead of last snapshot ([ef61b79](https://github.com/Celasha/Toolasha/commit/ef61b79ee40c3e8f3764b392a40f1896a4fb63d4))

## [2.62.7](https://github.com/Celasha/Toolasha/compare/v2.62.6...v2.62.7) (2026-06-07)

### Bug Fixes

- add setting to disable task speed & time breakdown ([363582e](https://github.com/Celasha/Toolasha/commit/363582ed1efc77350fe0645d8c52623922e4dfe3))

## [2.62.6](https://github.com/Celasha/Toolasha/compare/v2.62.5...v2.62.6) (2026-06-07)

### Bug Fixes

- calculate enhancement time correctly when using Philosopher's Mirror ([60b1f2a](https://github.com/Celasha/Toolasha/commit/60b1f2afb672a45e556b4421342b74195139dc6c))
- show expandable speed breakdown on tasks without profit enabled ([7b71d99](https://github.com/Celasha/Toolasha/commit/7b71d9953a1d8bdf819315cc1b0df04918d215f0))

## [2.62.5](https://github.com/Celasha/Toolasha/compare/v2.62.4...v2.62.5) (2026-06-06)

### Bug Fixes

- use ResizeObserver to sync stats layout on hidden→visible tab switches ([84d29fd](https://github.com/Celasha/Toolasha/commit/84d29fd7b4cf9df0d95bb6b00d6bec5f9ef2b403))

## [2.62.4](https://github.com/Celasha/Toolasha/compare/v2.62.3...v2.62.4) (2026-06-06)

### Bug Fixes

- match enhanced items in queue by stripping +N level suffix ([11514be](https://github.com/Celasha/Toolasha/commit/11514beab84ae8156f7fb03dd2fe225c9f78ef8b))
- re-sync action panel marginBottom after layout and tab changes ([c9b9644](https://github.com/Celasha/Toolasha/commit/c9b964408d8d5d549e4bdeea35b67c81f34b52b4))

## [2.62.3](https://github.com/Celasha/Toolasha/compare/v2.62.2...v2.62.3) (2026-06-06)

### Bug Fixes

- add action speed & time breakdown to task profit display ([5ede675](https://github.com/Celasha/Toolasha/commit/5ede675adba889f15c5c624e1d1e2e2b54453252))
- prevent stat line text from briefly shrinking during tab switch ([60b2e03](https://github.com/Celasha/Toolasha/commit/60b2e039ff073bb145cfa934b24c858cb7eafd1b))
- show expected time for repeat-∞ enhancement queue actions ([ab3f26f](https://github.com/Celasha/Toolasha/commit/ab3f26f04869ac67d91c5afdcc4efd5815208d74))

## [2.62.2](https://github.com/Celasha/Toolasha/compare/v2.62.1...v2.62.2) (2026-06-06)

### Bug Fixes

- include task speed bonus in task completion time estimate ([2121c5d](https://github.com/Celasha/Toolasha/commit/2121c5d40219fc3abc2dad93bbfe49d2612ee39b))

## [2.62.1](https://github.com/Celasha/Toolasha/compare/v2.62.0...v2.62.1) (2026-06-06)

### Bug Fixes

- enhancement calculator speed uses manual override params ([2d41428](https://github.com/Celasha/Toolasha/commit/2d4142836b60a977870c3db5cf50e82c76f3d74a))
- respect 24-hour time format setting in action completion times ([1323558](https://github.com/Celasha/Toolasha/commit/1323558f413f5b279c53d01c8b348357f4178994))

## [2.62.0](https://github.com/Celasha/Toolasha/compare/v2.61.5...v2.62.0) (2026-06-06)

### Features

- add "Skip Back" toggle to combat sim upgrade analysis ([5375caf](https://github.com/Celasha/Toolasha/commit/5375caf711e2bd61186ec64f6e13177c15f693ca))

### Bug Fixes

- add effective (after-tax) price display to item tooltips ([10c1cf7](https://github.com/Celasha/Toolasha/commit/10c1cf77eaf39234f8f4738fd1f74f4ef7d9022c))
- exclude magic off-hands from melee upgrade recommendations ([9a11465](https://github.com/Celasha/Toolasha/commit/9a114655f1c04b126d8fd1edaa22186fb974b1ca))
- show labyrinth attempt number in battle counter ([5cbbcf3](https://github.com/Celasha/Toolasha/commit/5cbbcf30160e9d23d8fdb5ca6f2a0d26c4ef47ca))
- use correct config method for labyrinth number settings ([94b0802](https://github.com/Celasha/Toolasha/commit/94b08028b1351a5ae3b8dd8184e14dcb587b564e))
- use full zone data for boss task sim estimates ([8794215](https://github.com/Celasha/Toolasha/commit/8794215ab14b5b9cb66322d36ac389f051b865d3))

## [2.61.5](https://github.com/Celasha/Toolasha/compare/v2.61.4...v2.61.5) (2026-06-04)

### Bug Fixes

- add pricing mode toggle and XP/hr to best crafting plan ([55b1912](https://github.com/Celasha/Toolasha/commit/55b19126df2637cc13191640e5fc599c729862c6))

## [2.61.4](https://github.com/Celasha/Toolasha/compare/v2.61.3...v2.61.4) (2026-06-04)

### Bug Fixes

- initialize order book cache before listing price display ([ffb2779](https://github.com/Celasha/Toolasha/commit/ffb2779e955e58a06b515cbb82c3a1a5f82ee1ae))

## [2.61.3](https://github.com/Celasha/Toolasha/compare/v2.61.2...v2.61.3) (2026-06-04)

### Bug Fixes

- use approximate quantity matching for K/M/B abbreviated listings ([2bb092e](https://github.com/Celasha/Toolasha/commit/2bb092e86d0db816eca4680f586cabe50c6af9a8))

## [2.61.2](https://github.com/Celasha/Toolasha/compare/v2.61.1...v2.61.2) (2026-06-04)

### Bug Fixes

- add diagnostic logging for listing N/A display bug ([f01aed3](https://github.com/Celasha/Toolasha/commit/f01aed3cd99054d0ea9c260f013a7b734eef68a5))

## [2.61.1](https://github.com/Celasha/Toolasha/compare/v2.61.0...v2.61.1) (2026-06-04)

### Bug Fixes

- parse K/M/B suffixes in listing quantity matching ([98400c9](https://github.com/Celasha/Toolasha/commit/98400c92dfabc37e06f5de9cf3b2f0640c327bb6))

## [2.61.0](https://github.com/Celasha/Toolasha/compare/v2.60.0...v2.61.0) (2026-06-03)

### Features

- add item icons to pinned actions overview tab ([e980a16](https://github.com/Celasha/Toolasha/commit/e980a1618c6a392fb2273e69e8b4757eb1adc08d))
- add zone mode for combat task estimates with multi-task aggregate ([91dc511](https://github.com/Celasha/Toolasha/commit/91dc51114282402f130a9812b752813589ebc55f))
- auto-run combat estimates when task cards appear ([6727c0f](https://github.com/Celasha/Toolasha/commit/6727c0fd6298f9571a7f013586c3164c3d10f049))

### Bug Fixes

- add marketplace links to alchemy best items breakdown ([1a83a5d](https://github.com/Celasha/Toolasha/commit/1a83a5d74c22ebc7944a8b48d85fd1ecc858b44d))
- correct Chance Cape (R) HRID in enhancement auto-detect ([463352d](https://github.com/Celasha/Toolasha/commit/463352dd74f58c24424074c470833da1e66f3e30))
- prevent claim reward button from resizing with count ([01656bc](https://github.com/Celasha/Toolasha/commit/01656bcaebdf18e24280eaa33dba99867d4e1be0))

### Miscellaneous Chores

- add diagnostics for custom tab items disappearing on auto-switch ([885d42b](https://github.com/Celasha/Toolasha/commit/885d42b6ded0d978d2629136dc1d10be5a6d33b7))

## [2.60.0](https://github.com/Celasha/Toolasha/compare/v2.59.5...v2.60.0) (2026-06-03)

### Features

- add default loadout setting for combat sim estimates ([7f7d2fa](https://github.com/Celasha/Toolasha/commit/7f7d2fab6051d11d91ebe4cb180e3fec162d846c))
- show efficiency rating on combat task estimates ([d86a727](https://github.com/Celasha/Toolasha/commit/d86a7273c2ac186e1fa8ce335a1534f5d98a9b75))

### Bug Fixes

- detect earrings and back slot in gear scanner, add per-item breakdowns ([3af542d](https://github.com/Celasha/Toolasha/commit/3af542d9859f95ba9e16db5c7671b58062e0bf51))
- prevent combat quick input buttons from duplicating ([5cc9cf1](https://github.com/Celasha/Toolasha/commit/5cc9cf1a540a96e928bb0151722bb7e0612dd043))
- update market item counts when inventory changes ([c460c9c](https://github.com/Celasha/Toolasha/commit/c460c9c44cb0a469dce5846563d72e2f9fe46e81))

## [2.59.5](https://github.com/Celasha/Toolasha/compare/v2.59.4...v2.59.5) (2026-06-02)

### Bug Fixes

- add setting to hide combat estimate on task cards ([569fcdb](https://github.com/Celasha/Toolasha/commit/569fcdb95b00bae29f8b4f01a79ada307900a1b0))
- make enhancement stat breakdowns click-to-expand ([1683f25](https://github.com/Celasha/Toolasha/commit/1683f25a81a6b52103576effaabcd242077c5992))

## [2.59.4](https://github.com/Celasha/Toolasha/compare/v2.59.3...v2.59.4) (2026-06-02)

### Bug Fixes

- add marketplace navigation links to alchemy best items ([48f85ae](https://github.com/Celasha/Toolasha/commit/48f85aee814d2b5780d7f7a06c3746fe93087b3e))
- clear battle counter when switching from combat to skilling ([1047c0b](https://github.com/Celasha/Toolasha/commit/1047c0bbb42c55d679e0368e9d21eeb024dd0e33))
- include skillingRareFind in auto-detect gear calculations ([832ee94](https://github.com/Celasha/Toolasha/commit/832ee94c02b25304c71517ee8010b3d038ba32d4))

### Miscellaneous Chores

- display version number in settings tab title ([c3128f6](https://github.com/Celasha/Toolasha/commit/c3128f649d05dc55f65a0d490e4a77ed6afececc))

## [2.59.3](https://github.com/Celasha/Toolasha/compare/v2.59.2...v2.59.3) (2026-06-02)

### Bug Fixes

- recover WebSocket hook when primary interception fails ([bd538c2](https://github.com/Celasha/Toolasha/commit/bd538c29b2c408025b313c3695b3353a44c968ce))

## [2.59.2](https://github.com/Celasha/Toolasha/compare/v2.59.1...v2.59.2) (2026-06-01)

### Bug Fixes

- correct alchemy action type detection and missing level progress ([5f51513](https://github.com/Celasha/Toolasha/commit/5f51513185e1d4ee9a12d4808a1286bd3b27eb1c))

## [2.59.1](https://github.com/Celasha/Toolasha/compare/v2.59.0...v2.59.1) (2026-05-31)

### Bug Fixes

- action time display flickering due to missing space in parsed action name ([9c158eb](https://github.com/Celasha/Toolasha/commit/9c158eb9156d76e9cb28f30e75518efcf6d2db48))
- preserve alchemy target level calculator input across updates ([35d9409](https://github.com/Celasha/Toolasha/commit/35d9409059bff79226e0a71b0292e9a8b7e85455))

## [2.59.0](https://github.com/Celasha/Toolasha/compare/v2.58.5...v2.59.0) (2026-05-31)

### Features

- add gold-neutral effective XP/hr ranking for best overall action ([7bfa90b](https://github.com/Celasha/Toolasha/commit/7bfa90ba2cb9f7d41ff856a7f467b6f2699b1802))

## [2.58.5](https://github.com/Celasha/Toolasha/compare/v2.58.4...v2.58.5) (2026-05-31)

### Bug Fixes

- decouple action speed/time section from profit detail setting ([8e3793a](https://github.com/Celasha/Toolasha/commit/8e3793a1ed6b8ad98182a64100086cae1221473a))
- preserve target level calculator input across action completions ([a9661fa](https://github.com/Celasha/Toolasha/commit/a9661faa003b8d4804dbd0e96ec269a2ccdd7fea))

## [2.58.4](https://github.com/Celasha/Toolasha/compare/v2.58.3...v2.58.4) (2026-05-30)

### Bug Fixes

- always show all categories in net worth chart tooltip ([9c19648](https://github.com/Celasha/Toolasha/commit/9c1964845ad1043b25fc3fae3fda243a5247449a))

## [2.58.3](https://github.com/Celasha/Toolasha/compare/v2.58.2...v2.58.3) (2026-05-29)

### Bug Fixes

- add cross-slot weapon upgrade suggestions to combat advisor ([1b92f8e](https://github.com/Celasha/Toolasha/commit/1b92f8e12aa15ee14bc6c3f852f3f1eafbcc00cf))
- add quick input count presets to combat action modals ([df5fe78](https://github.com/Celasha/Toolasha/commit/df5fe78ad596a495880851334c1363ff048df00d))
- classify defensiveDamage-only items as defensive in upgrade advisor ([3ba942c](https://github.com/Celasha/Toolasha/commit/3ba942c8d72ec058d5f0be723f1799b26f8bd6ad))
- recommend tooltip now reflects actual target rate used ([e063be5](https://github.com/Celasha/Toolasha/commit/e063be51cf4f8ec8ac6576889754823e1bf6f358))
- sync recommend inputs with saved settings on re-inject ([6e1ec07](https://github.com/Celasha/Toolasha/commit/6e1ec0777e61328e21d550dc9cf394d72609c2da))

### Code Refactoring

- remove skilling buff candidates from combat upgrade analysis ([5446f6a](https://github.com/Celasha/Toolasha/commit/5446f6a451eddc6209352011928f7adf0901b67a))

## [2.58.2](https://github.com/Celasha/Toolasha/compare/v2.58.1...v2.58.2) (2026-05-29)

### Bug Fixes

- clear history now persists across page refresh ([af9a9f1](https://github.com/Celasha/Toolasha/commit/af9a9f154e7b4d198aa40d530fce19e63f4d46c1))

## [2.58.1](https://github.com/Celasha/Toolasha/compare/v2.58.0...v2.58.1) (2026-05-28)

### Bug Fixes

- add resizable lab sim panel and collapsible loadout section ([e1178f5](https://github.com/Celasha/Toolasha/commit/e1178f5d5f13942cde1d61b18ea346e0feb8de89))

## [2.58.0](https://github.com/Celasha/Toolasha/compare/v2.57.1...v2.58.0) (2026-05-28)

### Features

- add per-skill filter for skilling upgrade analysis ([c9091f0](https://github.com/Celasha/Toolasha/commit/c9091f015a3ec8b50e8b13c0d2297769a19387c9))
- add resizable combat simulator panel ([d30d0b8](https://github.com/Celasha/Toolasha/commit/d30d0b86731ee415d841a6990e0331efc55d08d2))
- add transmute recycle time estimate to action timer ([f1bfb84](https://github.com/Celasha/Toolasha/commit/f1bfb849d3c088bb9d8393be1a7e529348d5ebc9))

### Bug Fixes

- prevent skilling editor overlap when upgrade results display ([88b8a54](https://github.com/Celasha/Toolasha/commit/88b8a54b49cbd460ffd025565d6d5f0b712b4827))
- pull skilling loadouts from game lab automation settings ([b212e47](https://github.com/Celasha/Toolasha/commit/b212e473cae738556286a228296ad66e684e4eb7))
- sort upgrade tables by cost efficiency and skip irrelevant slots ([1b4a4b8](https://github.com/Celasha/Toolasha/commit/1b4a4b88441aa60d18238f21d4fa04a3b6749365))

## [2.57.1](https://github.com/Celasha/Toolasha/compare/v2.57.0...v2.57.1) (2026-05-28)

### Bug Fixes

- collection tiles displaced when unfavoriting an item ([ca97fb1](https://github.com/Celasha/Toolasha/commit/ca97fb1aac35a11776881322ff7723aaa85fb928))

## [2.57.0](https://github.com/Celasha/Toolasha/compare/v2.56.0...v2.57.0) (2026-05-28)

### Features

- add skilling room simulation tab to Lab Simulator ([3e85838](https://github.com/Celasha/Toolasha/commit/3e858385c3f68c37ec3650c165885f500687c85c))

### Bug Fixes

- show remaining/total time in live countdown timer ([1606675](https://github.com/Celasha/Toolasha/commit/160667521e33da4b60912e6c53f8b3cf2355ecee))

## [2.56.0](https://github.com/Celasha/Toolasha/compare/v2.55.1...v2.56.0) (2026-05-28)

### Features

- add inline target win rate and sim hours to recommend controls ([63bc8b9](https://github.com/Celasha/Toolasha/commit/63bc8b9dba8232bbf3701a0522a2bb68643f5dff))
- add Tokens/1% column and sortable headers to upgrade tables ([2df1c7a](https://github.com/Celasha/Toolasha/commit/2df1c7a8e27ef0f8ec2339f3298cc19310d7db32))
- use custom loadout order in sim editor dropdowns ([28d0867](https://github.com/Celasha/Toolasha/commit/28d086790848e1160fa8395c3ffae06885c8672d))

### Bug Fixes

- include bulkMultiplier in alchemy coin cost formulas ([4e6d9e2](https://github.com/Celasha/Toolasha/commit/4e6d9e233926c33144677f27c39317ea26e38f69))
- use correct dev-confirmed coin cost formulas for alchemy ([f29d1f4](https://github.com/Celasha/Toolasha/commit/f29d1f46e8fe72c19bb48c37575247b8420436df))

## [2.55.1](https://github.com/Celasha/Toolasha/compare/v2.55.0...v2.55.1) (2026-05-27)

### Bug Fixes

- match action bar display against front action by ordinal ([7149e1a](https://github.com/Celasha/Toolasha/commit/7149e1a202a6a337c2e9896f4e4b9fb8fcf8ebce))

## [2.55.0](https://github.com/Celasha/Toolasha/compare/v2.54.0...v2.55.0) (2026-05-27)

### Features

- add favorites section to collection panel ([65f9b0c](https://github.com/Celasha/Toolasha/commit/65f9b0c29acdbf7f41c358dc3427fd3b2449f2a1))

### Bug Fixes

- correct lab sim win rate to use attempt count ([735d34d](https://github.com/Celasha/Toolasha/commit/735d34d60b8b9cfdeadc45d3379bae549d5a9fc6))
- decouple task timing and materials from profit display setting ([5b09b73](https://github.com/Celasha/Toolasha/commit/5b09b73d2ad996e8c2e0d0b91313d85d67ef953c))
- improve action bar info reliability and alchemy cost calculation ([dded17b](https://github.com/Celasha/Toolasha/commit/dded17ba0992f0575060b18f8e1ba5c056d6928c))
- prevent queue monitor race from showing stale snapshots ([e03375b](https://github.com/Celasha/Toolasha/commit/e03375bcf883699ceba12f3d5907a9dd6da2a878))
- scale labyrinth token upgrade costs by level ([9875ca8](https://github.com/Celasha/Toolasha/commit/9875ca8d03c24e281294bd1143c5e8f8e27ab9d9))
- strip equipped food and drinks from labyrinth simulations ([457f75e](https://github.com/Celasha/Toolasha/commit/457f75e1dd75de310152e7d62abf5b3754d23a41))

## [2.54.0](https://github.com/Celasha/Toolasha/compare/v2.53.1...v2.54.0) (2026-05-26)

### Features

- add task auto-reroll reminder ([4bd3267](https://github.com/Celasha/Toolasha/commit/4bd326792cada05301f416ac530dbcf2540690a4))
- persist and display historical loot log entries ([0739f97](https://github.com/Celasha/Toolasha/commit/0739f97a8d6f6442c485c275fc0df604d7e191e3))

### Bug Fixes

- correct parameter passing in lab simulator max level search ([aedc6c5](https://github.com/Celasha/Toolasha/commit/aedc6c5940362001c739a79c79c4cd1afd334df1))
- refresh action bar stats when actions_updated arrives ([a8f7da9](https://github.com/Celasha/Toolasha/commit/a8f7da95d8416e8fd058934020715764817e220f))
- write queue snapshots immediately to prevent stale data on re-init ([640ba90](https://github.com/Celasha/Toolasha/commit/640ba900207626eff56371ef82d0ee78fec3160d))

## [2.53.1](https://github.com/Celasha/Toolasha/compare/v2.53.0...v2.53.1) (2026-05-25)

### Bug Fixes

- use additive formula for alchemy success rate with catalyst and tea ([4fd39f9](https://github.com/Celasha/Toolasha/commit/4fd39f91362861f329ffac745851d177493fc3d2))

## [2.53.0](https://github.com/Celasha/Toolasha/compare/v2.52.1...v2.53.0) (2026-05-25)

### Features

- add ÷2 and ×2 multiplier buttons to marketplace order dialogs ([d2c288f](https://github.com/Celasha/Toolasha/commit/d2c288f8071f5cd41174b8120009dcc04a264090))
- add labyrinth clear rate calculator with tooltips, recommendations, and live progress ([15eefb8](https://github.com/Celasha/Toolasha/commit/15eefb8fc774411abe8dfda40b6969b4bfe5be54))
- adjust tooltip prices for Artisan Tea material reduction ([ed3ade8](https://github.com/Celasha/Toolasha/commit/ed3ade872856def0b0a6a10e54f482489ff6f8c3))
- show owned item count in buy marketplace dialogs ([c4295cf](https://github.com/Celasha/Toolasha/commit/c4295cfbb747e4ada0864988783451054bdfbd8d))
- split combat sim into separate Combat Sim and Lab Sim dialogs ([0fc8ecd](https://github.com/Celasha/Toolasha/commit/0fc8ecdc000c8d9146e6639d16a38d12c56a1b9c))

### Bug Fixes

- alchemy tooltip per-action profit now includes tea costs and bonus drops ([c0157e9](https://github.com/Celasha/Toolasha/commit/c0157e9ad23123545e33b8a0bfc42fb719ce6777))
- restore action bar display when starting new actions after character switch ([3b2a9b0](https://github.com/Celasha/Toolasha/commit/3b2a9b0665dfb3ea671631462cb4346426de8b1c))
- update item level overlay when enhancement selector changes items ([987728e](https://github.com/Celasha/Toolasha/commit/987728e20c9119a9524d320f248e6fbf6a5dd7a6))
- use itemLevel instead of equip requirement for enhancement calculations ([27a6a36](https://github.com/Celasha/Toolasha/commit/27a6a36441bc162238a91f1b84f7cc734884a8fe))

## [2.52.1](https://github.com/Celasha/Toolasha/compare/v2.52.0...v2.52.1) (2026-05-23)

### Bug Fixes

- add individual toggles for skill page filter bar elements ([64fa177](https://github.com/Celasha/Toolasha/commit/64fa177d237e83f8770e25ff44ed191735234e54))

## [2.52.0](https://github.com/Celasha/Toolasha/compare/v2.51.3...v2.52.0) (2026-05-23)

### Features

- add option to hide item tooltips in enhance selector ([41ec17f](https://github.com/Celasha/Toolasha/commit/41ec17f62efa8239752a2d66b268a1a68c006744))

## [2.51.3](https://github.com/Celasha/Toolasha/compare/v2.51.2...v2.51.3) (2026-05-23)

### Bug Fixes

- remove double-counted catalyst cost from alchemy profit/hr ([00f7fdf](https://github.com/Celasha/Toolasha/commit/00f7fdfab8a0870ea43e1e81a2af6d741479ffce))

## [2.51.2](https://github.com/Celasha/Toolasha/compare/v2.51.1...v2.51.2) (2026-05-22)

### Bug Fixes

- include boss drops in combat sim Seek item list ([67ae395](https://github.com/Celasha/Toolasha/commit/67ae395c333a7023093778be781e922ede17d387))

## [2.51.1](https://github.com/Celasha/Toolasha/compare/v2.51.0...v2.51.1) (2026-05-22)

### Bug Fixes

- restore total action time when countdown is disabled ([a87f195](https://github.com/Celasha/Toolasha/commit/a87f195445947cd190601c8c210055e4019000dc))

### Code Refactoring

- replace action bar preset modes with granular toggles ([c95f106](https://github.com/Celasha/Toolasha/commit/c95f10623611436209145567bb5d777c095294e1))

## [2.51.0](https://github.com/Celasha/Toolasha/compare/v2.50.2...v2.51.0) (2026-05-21)

### Features

- add "Return to Action" tab in missing materials marketplace ([4d3fc7d](https://github.com/Celasha/Toolasha/commit/4d3fc7dd5ad57b73634ee9a5f476b27f392e9b9d))
- add expandable profit breakdown to alchemy Best Items rows ([bc2c0a6](https://github.com/Celasha/Toolasha/commit/bc2c0a63a6ed3f812455822373642761a75490ed))

### Bug Fixes

- use precise formatting for listing price columns ([80c497b](https://github.com/Celasha/Toolasha/commit/80c497b89259268909235351adfd9da797e0b106))

## [2.50.2](https://github.com/Celasha/Toolasha/compare/v2.50.1...v2.50.2) (2026-05-21)

### Bug Fixes

- refresh pinned actions page immediately when pins change ([5d8b11c](https://github.com/Celasha/Toolasha/commit/5d8b11c88dae336648ba64db8f9215e232742aa6))

### Performance Improvements

- memoize craft chain calculations and replace recursive fibonacci ([d047c54](https://github.com/Celasha/Toolasha/commit/d047c54c969d61fbc858b163dcf658048cd61f29))

## [2.50.1](https://github.com/Celasha/Toolasha/compare/v2.50.0...v2.50.1) (2026-05-20)

### Bug Fixes

- avoid double-wrapping WebSocket when other userscripts are present ([f966430](https://github.com/Celasha/Toolasha/commit/f966430b98d183273e1638895ca5ff0f99779bbc))
- show limiting material icon on active action timer ([3ed1db6](https://github.com/Celasha/Toolasha/commit/3ed1db6eb6279a37ddaf2636f3e95cd0a7a32e28))

## [2.50.0](https://github.com/Celasha/Toolasha/compare/v2.49.3...v2.50.0) (2026-05-20)

### Features

- add pin icon to alchemy actions for item-specific pinning ([eb77a5e](https://github.com/Celasha/Toolasha/commit/eb77a5e7b1057c205d00780517bccbd07a5a35ee))

### Bug Fixes

- check gold and catalyst limits in alchemy depletion timer ([420bec3](https://github.com/Celasha/Toolasha/commit/420bec3f1c6ed226a8718460d53685cfd88eabc0))

## [2.49.3](https://github.com/Celasha/Toolasha/compare/v2.49.2...v2.49.3) (2026-05-20)

### Bug Fixes

- include enhancement level in badge manager inventory lookup key ([f6a3832](https://github.com/Celasha/Toolasha/commit/f6a38323cff5d7fce8750105d1fbb7634d25b7a2))
- replace own-property anti-loop with WeakSet guard in WS hook ([cce3f2b](https://github.com/Celasha/Toolasha/commit/cce3f2be30e6e44074deac4153b6a2edde9ddd5c))
- use setSetting for craft toggle button ([107f943](https://github.com/Celasha/Toolasha/commit/107f943b93a087d5c7c8e26d1f30f5dc99e5771a))

## [2.49.2](https://github.com/Celasha/Toolasha/compare/v2.49.1...v2.49.2) (2026-05-19)

### Bug Fixes

- deduct key cost from chest badge values ([33f6de2](https://github.com/Celasha/Toolasha/commit/33f6de27b67f5d9bba7c1ca7d2dd8e0810e401e0))

### Code Refactoring

- add craft toggle button to action panel ([bd77461](https://github.com/Celasha/Toolasha/commit/bd774618be0c26540dad000b67657967b36a74f8))

## [2.49.1](https://github.com/Celasha/Toolasha/compare/v2.49.0...v2.49.1) (2026-05-19)

### Bug Fixes

- include crafting chain time in profit/hr for upgrade items ([0f656d6](https://github.com/Celasha/Toolasha/commit/0f656d69542d8002832dc6a7470a0705ca385181))

## [2.49.0](https://github.com/Celasha/Toolasha/compare/v2.48.3...v2.49.0) (2026-05-19)

### Features

- add colored delta indicators to net worth chart tooltip ([4638dd5](https://github.com/Celasha/Toolasha/commit/4638dd5e3d114ac841482286b0875d5dfbd590c0))
- auto-calculate optimal protection for enhancement missing mats ([a423a44](https://github.com/Celasha/Toolasha/commit/a423a44f53f7bcc47ed8fdab9d8e926695202333))

### Bug Fixes

- guard against null skills in auto-detected enhancement params ([6c7ad15](https://github.com/Celasha/Toolasha/commit/6c7ad15f39d1d1afdb9d2dc487edd43956fcd40f))
- improve enhancement tooltip protection labels ([eb8843d](https://github.com/Celasha/Toolasha/commit/eb8843dad53a9d3f6a5dbb2c28c65d65a62434a2))

## [2.48.3](https://github.com/Celasha/Toolasha/compare/v2.48.2...v2.48.3) (2026-05-18)

### Bug Fixes

- add ring, earring, and speed necklace to enhancement simulator ([a182d46](https://github.com/Celasha/Toolasha/commit/a182d46ea32e6e14d449ff628717c3ca219fb64e))
- protect Add to Queue button in alchemy action protection ([1794bb6](https://github.com/Celasha/Toolasha/commit/1794bb6295bb4083574cbdccb78ffded2245f1df))
- reposition alchemy protection shield above item icon box ([b6f95cb](https://github.com/Celasha/Toolasha/commit/b6f95cbb6f41689a8fba12efdf47978573ec6d95))
- update housing missing mats display when room level changes ([e375cff](https://github.com/Celasha/Toolasha/commit/e375cff2cec5e779dc0cd26ee8a265ae44ab6ac4))
- use correct property name for item tradeability checks ([bb6bcd3](https://github.com/Celasha/Toolasha/commit/bb6bcd3cae283c4daac6ff108de88bc3a889b886))

### Styles

- reduce alchemy protection popup spacing to avoid scrolling ([75d9342](https://github.com/Celasha/Toolasha/commit/75d934237811833044fadceb92d1bc6daaefe25d))

## [2.48.2](https://github.com/Celasha/Toolasha/compare/v2.48.1...v2.48.2) (2026-05-18)

### Bug Fixes

- show buy vs craft label on upgrade items in tooltip ([a3039c9](https://github.com/Celasha/Toolasha/commit/a3039c945d388b646d2f429cb15326e60debc793))

## [2.48.1](https://github.com/Celasha/Toolasha/compare/v2.48.0...v2.48.1) (2026-05-18)

### Bug Fixes

- use blob URL for popout chat to prevent Firefox game disconnect ([7c6230f](https://github.com/Celasha/Toolasha/commit/7c6230fcb4b984bcab44d3f5f812cb2bbb07f5bc))
- use min(market, craft) for upgrade items in tooltip material cost ([0fba5bb](https://github.com/Celasha/Toolasha/commit/0fba5bbf50a6024fbafdfb1ec02534ec92b23952))

## [2.48.0](https://github.com/Celasha/Toolasha/compare/v2.47.5...v2.48.0) (2026-05-17)

### Features

- add alchemy action protection for item categories ([b5abb5f](https://github.com/Celasha/Toolasha/commit/b5abb5fd97222ea14aceaa25e3474a36f1203279))

### Bug Fixes

- hide action queue profit display in iron cow mode ([5b9f86e](https://github.com/Celasha/Toolasha/commit/5b9f86ed26ba29051be278942c08a653f28a5712))

### Miscellaneous Chores

- add comprehensive debugging to chat popout for Firefox issue ([19bcb1d](https://github.com/Celasha/Toolasha/commit/19bcb1da22bfa4278ec41c2ebf258ef97621438d))

## [2.47.5](https://github.com/Celasha/Toolasha/compare/v2.47.4...v2.47.5) (2026-05-17)

### Bug Fixes

- include houses, abilities, and listings in 24h networth breakdown ([f8c33ce](https://github.com/Celasha/Toolasha/commit/f8c33ce5f876e322d389e376c2d0118740474a5e))

## [2.47.4](https://github.com/Celasha/Toolasha/compare/v2.47.3...v2.47.4) (2026-05-17)

### Bug Fixes

- clear combat sim cached state on destroy to prevent stale data after character switch ([1e74b18](https://github.com/Celasha/Toolasha/commit/1e74b182adcaa0f158f07bfc5f454c460bdf25de))
- separate gold from inventory in chart breakdown and prevent popout from closing chart ([7bba3c9](https://github.com/Celasha/Toolasha/commit/7bba3c92aa04b13317fb47e116a9c492beee23d9))
- use cheaper of market vs craft cost for upgrade items in production cost ([e5febe3](https://github.com/Celasha/Toolasha/commit/e5febe33fb74c70153bb20f52de949877375d1ec))

## [2.47.3](https://github.com/Celasha/Toolasha/compare/v2.47.2...v2.47.3) (2026-05-17)

### Bug Fixes

- remove orphaned timer element before creating new display panel ([40146c6](https://github.com/Celasha/Toolasha/commit/40146c6d62ad96a4fde390b45070e8fca043fbd7))

## [2.47.2](https://github.com/Celasha/Toolasha/compare/v2.47.1...v2.47.2) (2026-05-17)

### Bug Fixes

- exclude filter flags from buildFlags when filters setting is disabled ([a501f12](https://github.com/Celasha/Toolasha/commit/a501f12b4e402fe516f3b83918fcb0903bc4372d))
- use standard enhancement multiplier for XP bonus calculations ([06c2fd7](https://github.com/Celasha/Toolasha/commit/06c2fd70b0a7ecaa59693c2ec8c6b444943a6465))

## [2.47.1](https://github.com/Celasha/Toolasha/compare/v2.47.0...v2.47.1) (2026-05-16)

### Bug Fixes

- add charm slot and missing wisdom sources to enhancement sim ([c9bc783](https://github.com/Celasha/Toolasha/commit/c9bc783ee70f26d3f8dc0b7d4569d419cef81478))
- use auto-detected stats for untradeable item enhancement paths ([91a41eb](https://github.com/Celasha/Toolasha/commit/91a41ebfa9792f724350e1cac963b6dabb987f02))
- use live tab data for missing mats buy quantity autofill ([c8cb565](https://github.com/Celasha/Toolasha/commit/c8cb565f6648faebecd3982b3f87539c1d683ba7))

## [2.47.0](https://github.com/Celasha/Toolasha/compare/v2.46.1...v2.47.0) (2026-05-16)

### Features

- add custom quick input presets for marketplace dialogs ([6625952](https://github.com/Celasha/Toolasha/commit/66259523701fe0a8d2e4d7d13fb14651fa3bb681))

### Bug Fixes

- add toggle to exclude cowbell value from EV calculations ([b41bdde](https://github.com/Celasha/Toolasha/commit/b41bdde53d7b2b5a4c8fc89ab986e66a847c2d25))
- split collection filters and favorites into independent settings ([347c288](https://github.com/Celasha/Toolasha/commit/347c28827494f71415abba9a0cc0259e1966ba11))

## [2.46.1](https://github.com/Celasha/Toolasha/compare/v2.46.0...v2.46.1) (2026-05-15)

### Bug Fixes

- resolve PFormance empty data in library-split production build ([273b997](https://github.com/Celasha/Toolasha/commit/273b997214dbf9719541b6d2447285adbd4e0829))

## [2.46.0](https://github.com/Celasha/Toolasha/compare/v2.45.1...v2.46.0) (2026-05-15)

### Features

- add increment-based ability level targeting to upgrade advisor ([cdb0677](https://github.com/Celasha/Toolasha/commit/cdb0677f42d65ee15fe99c7483dee0f1e5131722))
- add PFormance panel and fix ability book cost calculation ([a23127d](https://github.com/Celasha/Toolasha/commit/a23127d3d6ee1a2f39a4fda95b9d7e4fc8cda021))

### Performance Improvements

- gate PFormance monitoring to only run when panel is open ([f7ad9f6](https://github.com/Celasha/Toolasha/commit/f7ad9f659dbc37be4e774a5b28f2498f86988937))

## [2.45.1](https://github.com/Celasha/Toolasha/compare/v2.45.0...v2.45.1) (2026-05-15)

### Bug Fixes

- populate auto-detected enhancement values on settings panel open ([24ff25c](https://github.com/Celasha/Toolasha/commit/24ff25cfc1ffb7db59e651c73716df7c9fbfa30d))

## [2.45.0](https://github.com/Celasha/Toolasha/compare/v2.44.1...v2.45.0) (2026-05-15)

### Features

- add live countdown timer to action progress bar ([a01b93d](https://github.com/Celasha/Toolasha/commit/a01b93d2a90d832ffc90c86802816a1046a172c5))

### Bug Fixes

- add equipment and ability picker dropdowns to combat sim ([bd4dcde](https://github.com/Celasha/Toolasha/commit/bd4dcde231918e0c3d5b795cba154042ca4a963a))
- detect achievement and community buff in enhancement auto-detect ([6bdebde](https://github.com/Celasha/Toolasha/commit/6bdebde1f9623d249186e18e85ccb7664c084042))
- prevent chat popout from loading full game URL in Firefox ([4c6ff67](https://github.com/Celasha/Toolasha/commit/4c6ff67ed9830968d29cc4324b70afceb8a82df0))
- update housing missing mats marketplace tabs on inventory change ([0d3888a](https://github.com/Celasha/Toolasha/commit/0d3888a0972797787cbe04c56fdcd3b713ce2812))
- use centered moving average for networth chart ([444bf8f](https://github.com/Celasha/Toolasha/commit/444bf8fb8e2692a204b9ef41bc43652e968c3726))

## [2.44.1](https://github.com/Celasha/Toolasha/compare/v2.44.0...v2.44.1) (2026-05-14)

### Bug Fixes

- recreate action timer display when React re-renders orphan it ([c5215de](https://github.com/Celasha/Toolasha/commit/c5215de2cdb6b0e92d4c34724d56e66a0b19cf07))

## [2.44.0](https://github.com/Celasha/Toolasha/compare/v2.43.0...v2.44.0) (2026-05-12)

### Features

- auto-sync custom tab items when loadout equipment changes ([2aea8f9](https://github.com/Celasha/Toolasha/commit/2aea8f9418dc1ab58794274d038b6a0ad1ab6467))
- auto-update bindings and snapshots when higher enhancement is acquired ([e51274a](https://github.com/Celasha/Toolasha/commit/e51274a91e39bc07597a1632b48eff72c1e50525))

### Bug Fixes

- export all Toolasha settings and filter imports by character ID ([7852573](https://github.com/Celasha/Toolasha/commit/7852573ce96459b44e645fd13073bf2d25141662))
- floating point precision in enhancement calculator level display ([577b8fa](https://github.com/Celasha/Toolasha/commit/577b8fabf2bbba95650a3e16e30a7cdda22ff14c))
- handle enhancement downgrades when higher version is sold ([e18ef23](https://github.com/Celasha/Toolasha/commit/e18ef23b0021c2b801f72705287d16b42c2fbe2f))
- update housing missing mats display when inventory changes ([99f0e54](https://github.com/Celasha/Toolasha/commit/99f0e54ebc81db2fd3689b941c495d57fbae0cf9))
- use all learned ability levels when applying loadout ([10cd391](https://github.com/Celasha/Toolasha/commit/10cd3914967324ef8c54d04d9048675f64b45bad))

### Code Refactoring

- replace raw enhancement sim inputs with gear-based settings ([8a15d64](https://github.com/Celasha/Toolasha/commit/8a15d64df657a7ea8d95bb50636437309e74af58))

## [2.43.0](https://github.com/Celasha/Toolasha/compare/v2.42.3...v2.43.0) (2026-05-11)

### Features

- add labyrinth combat simulator ([68ada69](https://github.com/Celasha/Toolasha/commit/68ada69e9bfd9dbb6b565b5b35efdb9cb7a2b50a))

## [2.42.3](https://github.com/Celasha/Toolasha/compare/v2.42.2...v2.42.3) (2026-05-11)

### Performance Improvements

- optimize fury stack calculations in combat sim ([ca2ebe3](https://github.com/Celasha/Toolasha/commit/ca2ebe371ed45a894efedcb90e96565c3d03d89b))

## [2.42.2](https://github.com/Celasha/Toolasha/compare/v2.42.1...v2.42.2) (2026-05-10)

### Bug Fixes

- exclude enhanced items when counting enhancement protection materials ([853f416](https://github.com/Celasha/Toolasha/commit/853f41675ca73002489704ec5c8ae3406bef52f3))
- show each enhancement level separately in exclude list ([7ba4a46](https://github.com/Celasha/Toolasha/commit/7ba4a4626b3e5ef37d3bbedb7b0f078e19f41e11))

## [2.42.1](https://github.com/Celasha/Toolasha/compare/v2.42.0...v2.42.1) (2026-05-10)

### Bug Fixes

- use auto-detected enhancing stats for back slot upgrade costs ([f3b4803](https://github.com/Celasha/Toolasha/commit/f3b480372f2a8c12c7badb0ef1070e62879bc3c3))

## [2.42.0](https://github.com/Celasha/Toolasha/compare/v2.41.6...v2.42.0) (2026-05-10)

### Features

- add ability upgrade testing and revamp results display in combat sim ([1fbf4c3](https://github.com/Celasha/Toolasha/commit/1fbf4c3c7546115e3d19dc732c9cfa3a5cba49ba))
- add search and price/profit filters to alchemy best items ([c689870](https://github.com/Celasha/Toolasha/commit/c689870b2a4aefa4adf3c26194c2cae4f4f87bce))
- add slot-specific enhancement breakpoints for upgrade advisor ([7d745ce](https://github.com/Celasha/Toolasha/commit/7d745ce678b9fb82affd92c7b5e4f812f620675b))

### Bug Fixes

- prevent chart from closing when clicking delete point popup ([4c1840a](https://github.com/Celasha/Toolasha/commit/4c1840a5c0c6228e874bd57279e3d8c54d8d593e))
- use crafting chain for defensive equipment tier upgrades in combat sim ([9341c99](https://github.com/Celasha/Toolasha/commit/9341c9972a89ee0b6e60e154b65c72efaa65dae9))

## [2.41.6](https://github.com/Celasha/Toolasha/compare/v2.41.5...v2.41.6) (2026-05-10)

### Bug Fixes

- add 48h, 7d, and custom duration options to chart moving average ([443a21f](https://github.com/Celasha/Toolasha/commit/443a21f36de68d8fff29832c774138b181ddfa56))
- factor alchemy success rate into estimated output totals ([81cb107](https://github.com/Celasha/Toolasha/commit/81cb107e6c837b35a42efe9cf9fc5ca86c838913))
- prevent bar chart whitespace and y-axis starting at zero ([4052653](https://github.com/Celasha/Toolasha/commit/4052653db99016dfa037a9308c2eaa701bc9b85b))
- prioritize selected tab over queued action in tea optimizer ([df92d56](https://github.com/Celasha/Toolasha/commit/df92d56c45371e15b95d3bbea6b79e2d68cfe693))

## [2.41.5](https://github.com/Celasha/Toolasha/compare/v2.41.4...v2.41.5) (2026-05-09)

### Bug Fixes

- use action category to identify processing instead of input count ([400ea88](https://github.com/Celasha/Toolasha/commit/400ea887fcaf01ac33c75bd51da2591dc156b466))

## [2.41.4](https://github.com/Celasha/Toolasha/compare/v2.41.3...v2.41.4) (2026-05-09)

### Bug Fixes

- open marketplace with material tabs instead of just first item ([9ff7daf](https://github.com/Celasha/Toolasha/commit/9ff7daf9efda3042a67dae417c6416aa03fad366))

## [2.41.3](https://github.com/Celasha/Toolasha/compare/v2.41.2...v2.41.3) (2026-05-09)

### Bug Fixes

- use game shop price in crafting plan when cheaper than market ([f0e95bf](https://github.com/Celasha/Toolasha/commit/f0e95bfb22ad12dba49d3b75512128cd61057def))

## [2.41.2](https://github.com/Celasha/Toolasha/compare/v2.41.1...v2.41.2) (2026-05-09)

### Bug Fixes

- use action-based filter for no-processing instead of depth limit ([61369d7](https://github.com/Celasha/Toolasha/commit/61369d738f80a4b9f116ee9a20eff05ebe36a86f))

## [2.41.1](https://github.com/Celasha/Toolasha/compare/v2.41.0...v2.41.1) (2026-05-09)

### Bug Fixes

- prioritize maxActionCountInput over generic number input lookup ([8b7e8fa](https://github.com/Celasha/Toolasha/commit/8b7e8fa67c372236aa0b4a69a5e52c506bca7e4d))

## [2.41.0](https://github.com/Celasha/Toolasha/compare/v2.40.7...v2.41.0) (2026-05-09)

### Features

- add task mode, no processing, and missing mats button to crafting plan ([8a8f96a](https://github.com/Celasha/Toolasha/commit/8a8f96a1a86521a8dd8200bb528dfa1e9d8c4639))
- add time cost factor to crafting plan buy-vs-craft decisions ([51e0966](https://github.com/Celasha/Toolasha/commit/51e096633e36b71bbe95e4b413d5d57b4e8ec90b))

### Bug Fixes

- add setting to hide green highlight on protected tasks ([1f322ae](https://github.com/Celasha/Toolasha/commit/1f322ae40816272d9ce6b280ef392bb9935ec7c7))
- clear autofill quantity after single use in buy modals ([8c99961](https://github.com/Celasha/Toolasha/commit/8c99961c16fb8478c296de255a72a331e2f7f71f))
- restrict action header match to current action only ([b5671c7](https://github.com/Celasha/Toolasha/commit/b5671c78fbec5c7c0e06ff8b0bd692a3f13ce0f9))

## [2.40.7](https://github.com/Celasha/Toolasha/compare/v2.40.6...v2.40.7) (2026-05-08)

### Bug Fixes

- correct combat level formula for party level gap debuff ([7a51549](https://github.com/Celasha/Toolasha/commit/7a515498e6698971150c1f56b98cf0ab2f87dba9))

## [2.40.6](https://github.com/Celasha/Toolasha/compare/v2.40.5...v2.40.6) (2026-05-07)

### Bug Fixes

- use incremental cost approach for upgrade advisor enhancement pricing ([0fa2275](https://github.com/Celasha/Toolasha/commit/0fa22753e2f57489fbd50408e1d30a9501feadd5))

## [2.40.5](https://github.com/Celasha/Toolasha/compare/v2.40.4...v2.40.5) (2026-05-07)

### Bug Fixes

- use direct market lookups for upgrade advisor cost to prevent false zero costs ([56d7281](https://github.com/Celasha/Toolasha/commit/56d72818a42c1c753f9945ef5863ba56e3b386a2))

## [2.40.4](https://github.com/Celasha/Toolasha/compare/v2.40.3...v2.40.4) (2026-05-07)

### Bug Fixes

- handle null market prices in upgrade advisor fallback and add debug logging ([0691b78](https://github.com/Celasha/Toolasha/commit/0691b781e3a2877a6345579ec3c85f817e96168f))

## [2.40.3](https://github.com/Celasha/Toolasha/compare/v2.40.2...v2.40.3) (2026-05-07)

### Bug Fixes

- correct upgrade advisor enhancement cost fallback pricing ([4635e80](https://github.com/Celasha/Toolasha/commit/4635e806e3e383d71e0e2ab6948e332e3e30e4e4))

## [2.40.2](https://github.com/Celasha/Toolasha/compare/v2.40.1...v2.40.2) (2026-05-07)

### Bug Fixes

- use market price deltas for upgrade advisor cost calculation ([6b9cc7d](https://github.com/Celasha/Toolasha/commit/6b9cc7da4769af04d176b8718c989c6d6795bd03))

## [2.40.1](https://github.com/Celasha/Toolasha/compare/v2.40.0...v2.40.1) (2026-05-07)

### Bug Fixes

- distinguish magic elements in upgrade advisor tier comparisons ([d4892f9](https://github.com/Celasha/Toolasha/commit/d4892f90637ae08b9849808bcf2c1b80249cf0ea))

## [2.40.0](https://github.com/Celasha/Toolasha/compare/v2.39.5...v2.40.0) (2026-05-07)

### Features

- add combat sim upgrade advisor tab ([a3fe6a4](https://github.com/Celasha/Toolasha/commit/a3fe6a4f849ccff0cc1843bf82469dd71644905b))
- add setting to show dungeon completion time as decimal minutes ([064d645](https://github.com/Celasha/Toolasha/commit/064d6454ad0283f66173f7a8b23965adbfd668e0))

### Bug Fixes

- allow disabling currency token tooltips setting ([c4a2941](https://github.com/Celasha/Toolasha/commit/c4a29415ca506f72bc579f1e1676e22e0b78a911))
- correct dungeon sim profit calculation and comparison deltas ([4aa724e](https://github.com/Celasha/Toolasha/commit/4aa724e764f6f421171073bf966862f386345cc8))
- use correct storage method and key in settings reset ([6fcc73e](https://github.com/Celasha/Toolasha/commit/6fcc73e4e8b669317bc05151df5451ed243e82d4))
- use index 0 for best bid in listing price display ([cf864be](https://github.com/Celasha/Toolasha/commit/cf864bece8e9e7c456ed4561ee7b9bea947e35bf))

## [2.39.5](https://github.com/Celasha/Toolasha/compare/v2.39.4...v2.39.5) (2026-05-07)

### Bug Fixes

- correct 11 combat sim engine discrepancies vs reference implementation ([8e6bbc3](https://github.com/Celasha/Toolasha/commit/8e6bbc36a7c3d56cfe6fa82529cfdb373fbf0a20))
- remove premature storage read in networth chart constructor ([3c8c485](https://github.com/Celasha/Toolasha/commit/3c8c485a705fc94c009fabd339a68b9972d43af2))

## [2.39.4](https://github.com/Celasha/Toolasha/compare/v2.39.3...v2.39.4) (2026-05-07)

### Bug Fixes

- aggregate healingAmplify from buffs in combat sim ([7620a76](https://github.com/Celasha/Toolasha/commit/7620a764955bef03b1defc0305b200f7d74c870b))

## [2.39.3](https://github.com/Celasha/Toolasha/compare/v2.39.2...v2.39.3) (2026-05-06)

### Bug Fixes

- close net worth chart on click outside ([e90306b](https://github.com/Celasha/Toolasha/commit/e90306bd176035bf5b837098522be889712cf4e0))
- limit gear score setting scope to only hide score display ([63d8aaa](https://github.com/Celasha/Toolasha/commit/63d8aaaa66886899c51f9acce179ca9e72e27f12))
- resolve intermittent time-to-level tooltip not appearing ([86bdd20](https://github.com/Celasha/Toolasha/commit/86bdd204934efe459573c594249f987c31545c73))

## [2.39.2](https://github.com/Celasha/Toolasha/compare/v2.39.1...v2.39.2) (2026-05-06)

### Bug Fixes

- force full rebuild after drag-and-drop tile operations ([eb42a34](https://github.com/Celasha/Toolasha/commit/eb42a34a59aab942ed4a29d8340ec345f3c39877))
- limit pin-to-top positioning to item and collection tooltips only ([1df6dae](https://github.com/Celasha/Toolasha/commit/1df6dae167aed72b96aa65401318088fffe84922))
- prevent chest EV display from being blocked by disabled price setting ([690726b](https://github.com/Celasha/Toolasha/commit/690726b22a8b750ca5c917807c203a832f8cbb68))
- restore skill calculator on Shykai page via GM storage fallback ([4522ae6](https://github.com/Celasha/Toolasha/commit/4522ae60e9b0df754954901c27a7e6336199c362))
- show unclaimed enhanced items in Unorganized bucket ([d47a649](https://github.com/Celasha/Toolasha/commit/d47a649174f07fae6c61fbdc1528e6e82520d73e))

## [2.39.1](https://github.com/Celasha/Toolasha/compare/v2.39.0...v2.39.1) (2026-05-06)

### Bug Fixes

- resolve missing enhancement levels in loadout-based combat sim export ([fcb3c4e](https://github.com/Celasha/Toolasha/commit/fcb3c4ed9975bfab3d44a273508f435040dd9cee))

## [2.39.0](https://github.com/Celasha/Toolasha/compare/v2.38.5...v2.39.0) (2026-05-06)

### Features

- add drag and drop for custom inventory tab items ([3af3d37](https://github.com/Celasha/Toolasha/commit/3af3d37e673f872a283f9193f1899b091020d692))

### Bug Fixes

- ceil books needed calculation and guard null trigger dependencies ([3fec882](https://github.com/Celasha/Toolasha/commit/3fec882aaeb3b552cb7018729bf969f3ec019d89))
- correct custom tab tile claiming order for collapsed tabs ([1ea9817](https://github.com/Celasha/Toolasha/commit/1ea9817ec5d99a80797a163c389ac21c6a3f1707))
- decouple listing total price colors from shared color settings ([43e3c1c](https://github.com/Celasha/Toolasha/commit/43e3c1c85e1cb413113efb1608b0cd93d24615ff))
- display house rooms in combat sim Configure tab ([678d547](https://github.com/Celasha/Toolasha/commit/678d547ad859766029d2e4084844140b7cbf4af8))
- pin-top tooltip positioning at low browser zoom levels ([a1f22fe](https://github.com/Celasha/Toolasha/commit/a1f22fe2dab6c4d92782a0f510f77f718bd02e40))
- use live equipment Map to preserve enhancement levels in sim export ([12dd6f7](https://github.com/Celasha/Toolasha/commit/12dd6f7770af2deecf4d5cb2c6b5414693c29902))
- use stored duration when loading combat stats from previous session ([d93411f](https://github.com/Celasha/Toolasha/commit/d93411f43599242673b9e052fa6cca8f7ce1084a))

## [2.38.5](https://github.com/Celasha/Toolasha/compare/v2.38.4...v2.38.5) (2026-05-05)

### Bug Fixes

- guard null friendlies/enemies in combat trigger evaluation ([5743b64](https://github.com/Celasha/Toolasha/commit/5743b64cbfe1e84ce4366a7b0b8f657d42e405dc))

## [2.38.4](https://github.com/Celasha/Toolasha/compare/v2.38.3...v2.38.4) (2026-05-05)

### Bug Fixes

- add comprehensive debug logging to all zone spawn paths ([45dd705](https://github.com/Celasha/Toolasha/commit/45dd705be7607977800c8f8733c4ab098a02ad8e))

## [2.38.3](https://github.com/Celasha/Toolasha/compare/v2.38.2...v2.38.3) (2026-05-05)

### Bug Fixes

- add debug logging and defensive guard for dungeon wave spawn crash ([873449d](https://github.com/Celasha/Toolasha/commit/873449d6c356d5991c4f2a6b4bd2a6503ce9a837))

## [2.38.2](https://github.com/Celasha/Toolasha/compare/v2.38.1...v2.38.2) (2026-05-05)

### Bug Fixes

- guard against null fixedSpawnsMap entries in dungeon waves ([f8c8762](https://github.com/Celasha/Toolasha/commit/f8c8762634a802c738d5183c008b94c55407275b))

## [2.38.1](https://github.com/Celasha/Toolasha/compare/v2.38.0...v2.38.1) (2026-05-05)

### Bug Fixes

- handle unmatched dungeon wave ranges in spawn lookup ([594a483](https://github.com/Celasha/Toolasha/commit/594a483246b3a6d7463bd230d28c79e0b54e3194))
- reset to defaults now uses actual schema default values ([65cc577](https://github.com/Celasha/Toolasha/commit/65cc57751eae58750817ed4b1e2c5975b8fdd50f))

## [2.38.0](https://github.com/Celasha/Toolasha/compare/v2.37.0...v2.38.0) (2026-05-05)

### Features

- add avg completion time and totals to dungeon sim results ([68df358](https://github.com/Celasha/Toolasha/commit/68df358fe96c6a727c5ad7bccfed7f1ebbc2a0dd))

### Bug Fixes

- resolve dungeon sim crash on exact wave key boundary ([d99b792](https://github.com/Celasha/Toolasha/commit/d99b7927f4c47a3e5514483b527d0b98155b9343))

## [2.37.0](https://github.com/Celasha/Toolasha/compare/v2.36.1...v2.37.0) (2026-05-05)

### Features

- change "Buy intermediates" to only buy uncraftable raw materials ([36eea27](https://github.com/Celasha/Toolasha/commit/36eea27aa9e017e7d1b2899a922acc3f0079b357))

### Bug Fixes

- use combatAbilities with positional aura detection for sim export ([d576c25](https://github.com/Celasha/Toolasha/commit/d576c25c4cd99328224550c3ad11b08d19835076))

## [2.36.1](https://github.com/Celasha/Toolasha/compare/v2.36.0...v2.36.1) (2026-05-05)

### Miscellaneous Chores

- add debug logging for self ability import diagnosis ([ca6dc96](https://github.com/Celasha/Toolasha/commit/ca6dc96ec6d701e2689f0b5a0cec27e6e733f36d))

## [2.36.0](https://github.com/Celasha/Toolasha/compare/v2.35.0...v2.36.0) (2026-05-04)

### Features

- add configurable default hours settings for combat sim modes ([ec4fc4d](https://github.com/Celasha/Toolasha/commit/ec4fc4db596bd35bb2b9d327fcb1bf1a10e05cbf))

### Bug Fixes

- add Profit/day column, two-decimal Deaths/hr, and base-item click in inventory search ([6e77e66](https://github.com/Celasha/Toolasha/commit/6e77e664a6d4062b4698ebb2d6b94f83a5aa2433))
- use characterLoadoutMap for ability slot assignment in sim export ([fad3e8c](https://github.com/Celasha/Toolasha/commit/fad3e8c2c1aa3fb421d655733d92923eb7912be4))

## [2.35.0](https://github.com/Celasha/Toolasha/compare/v2.34.0...v2.35.0) (2026-05-03)

### Features

- add early exit and seek best source to all zones combat sim ([473299d](https://github.com/Celasha/Toolasha/commit/473299d61487317cba48f9d498a335842033c666))

### Bug Fixes

- restore GM storage for cross-domain Import from Toolasha on Shykai ([1f5f1ff](https://github.com/Celasha/Toolasha/commit/1f5f1ff57f6b782979c56c35c85a67498c3dcd9f))

## [2.34.0](https://github.com/Celasha/Toolasha/compare/v2.33.1...v2.34.0) (2026-05-03)

### Features

- add topmost-tab priority for custom inventory tabs ([b5f3b4c](https://github.com/Celasha/Toolasha/commit/b5f3b4cc33d75860bfad61b5635bbd8fdb3c73ba))

### Bug Fixes

- resolve history.some is not a function in combat sim comparison panel ([c41bec4](https://github.com/Celasha/Toolasha/commit/c41bec4e70fa778dc548ed87e61fc87cd1186626))

## [2.33.1](https://github.com/Celasha/Toolasha/compare/v2.33.0...v2.33.1) (2026-05-03)

### Bug Fixes

- catch async WS handler rejections and guard action_completed null characterItems ([e65a5fb](https://github.com/Celasha/Toolasha/commit/e65a5fb65076584ce178163a3a9c12e3a7bdb7a4))

## [2.33.0](https://github.com/Celasha/Toolasha/compare/v2.32.4...v2.33.0) (2026-05-03)

### Features

- fix custom tab tile-stealing and add "Add all levels" shortcut for equipment items ([95ea23c](https://github.com/Celasha/Toolasha/commit/95ea23c3cfb9a8ffdbe6b693d2eb82cd942463ce))
- fix preset consumable trigger calculation and add delete result buttons ([506dec4](https://github.com/Celasha/Toolasha/commit/506dec49c96adadc086e42122d0e6b2c6348998a))

### Bug Fixes

- force full layout rebuild when config item count changes to prevent tile cascading ([ec207fb](https://github.com/Celasha/Toolasha/commit/ec207fb4aaccffe42ccc2922d5bfe77dd6f7b92d))
- use equipment presence instead of missing maxEnhancementLevel field to detect expandable items ([741b3c1](https://github.com/Celasha/Toolasha/commit/741b3c1393d8152d96f664cd86b762100845fbe7))

## [2.32.4](https://github.com/Celasha/Toolasha/compare/v2.32.3...v2.32.4) (2026-05-03)

### Bug Fixes

- show all enhancement levels in custom tab item picker, mark owned with indicator ([eea2cce](https://github.com/Celasha/Toolasha/commit/eea2cced159a26e079da4fa04b03a31fdac4d340))
- write profile list to IndexedDB immediately on profile_shared ([3fbdb96](https://github.com/Celasha/Toolasha/commit/3fbdb962a9571d932facee6051195385eca44546))

## [2.32.3](https://github.com/Celasha/Toolasha/compare/v2.32.2...v2.32.3) (2026-05-03)

### Bug Fixes

- replace GM storage with IndexedDB for profile list and dataManager for character/battle data ([e92e0a9](https://github.com/Celasha/Toolasha/commit/e92e0a9e836b987adc2e25ec4732e22341332d71))

## [2.32.2](https://github.com/Celasha/Toolasha/compare/v2.32.1...v2.32.2) (2026-05-03)

### Bug Fixes

- fall back to characterLoadoutMap from init_character_data for Steam users ([c53c2b3](https://github.com/Celasha/Toolasha/commit/c53c2b3828db2100365f11c28b4dcd53de57d41d))

## [2.32.1](https://github.com/Celasha/Toolasha/compare/v2.32.0...v2.32.1) (2026-05-03)

### Miscellaneous Chores

- add diagnostic logging to loadout snapshot pipeline ([7078324](https://github.com/Celasha/Toolasha/commit/70783248d15e18b4caf6e2a3364d74583a8e9d18))

## [2.32.0](https://github.com/Celasha/Toolasha/compare/v2.31.2...v2.32.0) (2026-05-03)

### Features

- add all-zones combat simulation with player import and sortable results ([4e1df65](https://github.com/Celasha/Toolasha/commit/4e1df65d20c8af35da4695f1b11d5c28504a134c))

### Bug Fixes

- register loadouts_updated handler at module load time ([aad1dd1](https://github.com/Celasha/Toolasha/commit/aad1dd18bc97d4d82a71e62681f8d2c6f65e822f))

## [2.31.2](https://github.com/Celasha/Toolasha/compare/v2.31.1...v2.31.2) (2026-05-02)

### Bug Fixes

- guard GM storage calls for environments without GM APIs ([6a519df](https://github.com/Celasha/Toolasha/commit/6a519dfbaa046a2c9e6b0100846fcbf14c93f1d3))

## [2.31.1](https://github.com/Celasha/Toolasha/compare/v2.31.0...v2.31.1) (2026-05-02)

### Bug Fixes

- add "buy intermediates" toggle to crafting plan ([c60c216](https://github.com/Celasha/Toolasha/commit/c60c21688e9c7d3eada8941d1e85f70de2ce02fb))
- add catalytic tea and remove artisan tea from alchemy optimizer ([9f88c2e](https://github.com/Celasha/Toolasha/commit/9f88c2ec6b1e98b611739d1902d660ae0d36aa42))
- add IndexedDB auto-reconnection and storage diagnostics ([39d87e5](https://github.com/Celasha/Toolasha/commit/39d87e52b959332b964395f41272e524f48ba9e9))
- correct double /items/ prefix in milkyway market link URL ([7161bdb](https://github.com/Celasha/Toolasha/commit/7161bdb6a44d72df7d6f674c42388c08fb602218))
- split XP color into separate rate and hours-to-level settings ([ef80baa](https://github.com/Celasha/Toolasha/commit/ef80baa7992c22a07dfc24b76a03cd5ee2273682))

### Miscellaneous Chores

- deprecate Steam build and remove all Steam-specific code ([3a72bbe](https://github.com/Celasha/Toolasha/commit/3a72bbe574484891de7e7461f347f30e70a382fd))

## [2.31.0](https://github.com/Celasha/Toolasha/compare/v2.30.2...v2.31.0) (2026-05-01)

### Features

- add best crafting plan to action panels ([a2dec28](https://github.com/Celasha/Toolasha/commit/a2dec281900d7dde899404cb40b595294f6a28bd))
- add milkyway market link to marketplace order books ([e43abfa](https://github.com/Celasha/Toolasha/commit/e43abfa17c59299121af4b3761ce8d3b2271e644))
- add seals, achievement buffs, and back slot to milkonomy export ([68405c2](https://github.com/Celasha/Toolasha/commit/68405c2c92ba728cf27a2a8d31fe81f999c08135))

### Bug Fixes

- default all collection filters to checked for new users ([2a066ec](https://github.com/Celasha/Toolasha/commit/2a066ec3e0425f343828957c045f60f26e0a2b48))

## [2.30.2](https://github.com/Celasha/Toolasha/compare/v2.30.1...v2.30.2) (2026-05-01)

### Bug Fixes

- hook page MessageEvent prototype and remove instanceof guard ([e8490a5](https://github.com/Celasha/Toolasha/commit/e8490a5255735267ff9427e3af73c34ecc83296e))

## [2.30.1](https://github.com/Celasha/Toolasha/compare/v2.30.0...v2.30.1) (2026-05-01)

### Bug Fixes

- use correct setting key for inventory networth panel ([5fcbea0](https://github.com/Celasha/Toolasha/commit/5fcbea0663323380cd9247d51d9a52b6e1e81c11))

## [2.30.0](https://github.com/Celasha/Toolasha/compare/v2.29.0...v2.30.0) (2026-05-01)

### Features

- add alchemy best items ranking by profit and XP ([1250222](https://github.com/Celasha/Toolasha/commit/12502220111895c604f8c20d3a081941ba3d89eb))

## [2.29.0](https://github.com/Celasha/Toolasha/compare/v2.28.2...v2.29.0) (2026-05-01)

### Features

- add materials availability indicator on production task cards ([89b5a92](https://github.com/Celasha/Toolasha/commit/89b5a92b61465d2a2dacae345fb38b8f3ee20d47))

## [2.28.2](https://github.com/Celasha/Toolasha/compare/v2.28.1...v2.28.2) (2026-05-01)

### Bug Fixes

- use getSetting for sub-settings incorrectly using isFeatureEnabled ([0d455e9](https://github.com/Celasha/Toolasha/commit/0d455e9023f34412e952ad86a1485a41ea13079f))

## [2.28.1](https://github.com/Celasha/Toolasha/compare/v2.28.0...v2.28.1) (2026-05-01)

### Bug Fixes

- decouple tooltip pin-to-top from market prices setting ([97c59a8](https://github.com/Celasha/Toolasha/commit/97c59a80622ceafad06e0082f684df6a7c98568f))

## [2.28.0](https://github.com/Celasha/Toolasha/compare/v2.27.0...v2.28.0) (2026-04-30)

### Features

- add alchemy tea recommendation support ([1596c7d](https://github.com/Celasha/Toolasha/commit/1596c7db8903c4c481031ac3a91321c2611dcaf4))
- add timing display to queue hover tooltip ([7e57ba3](https://github.com/Celasha/Toolasha/commit/7e57ba3455c4fa1dab74d5dc3064261a2610b4d7))

### Bug Fixes

- collection badge setting not persisting after refresh ([d3c036d](https://github.com/Celasha/Toolasha/commit/d3c036da3b4f66051551d8fe493e6eb813d74a38))
- labyrinth best-level badge position shifting after edit/save ([ea80a49](https://github.com/Celasha/Toolasha/commit/ea80a4902416322d7803cf8dbcbe702c5cd0753c))
- preserve customCheck when converting features to registry format ([51cb2a4](https://github.com/Celasha/Toolasha/commit/51cb2a46ccc1219cb3c882e28c978998a2f87c5d))
- re-render trade history display when DOM element is removed ([3177897](https://github.com/Celasha/Toolasha/commit/3177897a73ca5100e9d96b57c09254ad28e2e34e))
- show trade history when order book has only one side ([c785da8](https://github.com/Celasha/Toolasha/commit/c785da8b45e20930f60aaccefe6f082db7bb5999))

### Miscellaneous Chores

- remove stale debug console.log statements ([cad180c](https://github.com/Celasha/Toolasha/commit/cad180ccad7705024d8b4c7674914b120d5d98c0))

## [2.27.0](https://github.com/Celasha/Toolasha/compare/v2.26.0...v2.27.0) (2026-04-30)

### Features

- add staleness indicator to collection skilling badges ([fabe9ab](https://github.com/Celasha/Toolasha/commit/fabe9abaebb867cbc0d222b9208aad49ac06bcd0))

### Bug Fixes

- count failed attempts in alchemy history trackers ([8b97a9b](https://github.com/Celasha/Toolasha/commit/8b97a9b73c1c9bf5d761c6f8e5b24f577247cf00))
- decouple level progress from profit detail toggle ([d877757](https://github.com/Celasha/Toolasha/commit/d8777574ceae58f89a3560eb0ba7548182c3d1d2))

### Miscellaneous Chores

- add diagnostic logging for alchemy coinify display ([2e5cee2](https://github.com/Celasha/Toolasha/commit/2e5cee267bbaf12a93ad0b85b42db9ae4eeadcb0))

## [2.26.0](https://github.com/Celasha/Toolasha/compare/v2.25.1...v2.26.0) (2026-04-29)

### Features

- add Sim Character button to profile page ([81dbbf2](https://github.com/Celasha/Toolasha/commit/81dbbf2e8b63df65b1201f61345b588c7634e5af))

### Bug Fixes

- anchor abilities panel to bottom of screen and make it draggable ([b4cd9d7](https://github.com/Celasha/Toolasha/commit/b4cd9d750929088c8150a59199632a2d6d4efe12))
- initialize task Go merge when profit calculator is disabled ([7e52bd0](https://github.com/Celasha/Toolasha/commit/7e52bd030c2dfa4445114e3825391a22a61c81e4))
- reload pinned actions using correct character ID after switch ([ae586c7](https://github.com/Celasha/Toolasha/commit/ae586c7f75a90d779cb97774ae29a643be0be02d))

## [2.25.1](https://github.com/Celasha/Toolasha/compare/v2.25.0...v2.25.1) (2026-04-29)

### Bug Fixes

- exclude Toolasha zone-index span from task description text in profit display ([1363340](https://github.com/Celasha/Toolasha/commit/13633401830ef36cca5f46a31a90f8057fa621ac))

## [2.25.0](https://github.com/Celasha/Toolasha/compare/v2.24.8...v2.25.0) (2026-04-29)

### Features

- add inline Auto/Manual mode toggle to enhancement calculator ([eed0222](https://github.com/Celasha/Toolasha/commit/eed0222bd41f4a8eba941eb0621f8363c61f5190))

### Bug Fixes

- strip zone suffix from monster name before lookup in combat task estimate ([6184df0](https://github.com/Celasha/Toolasha/commit/6184df0a14821bb780ce605f8122a76907c65dd4))

## [2.24.8](https://github.com/Celasha/Toolasha/compare/v2.24.7...v2.24.8) (2026-04-29)

### Miscellaneous Chores

- add diagnostic logging for task identification failures ([7abc65c](https://github.com/Celasha/Toolasha/commit/7abc65ccee73a740d597945f9ef3653f1a0ec078))

## [2.24.7](https://github.com/Celasha/Toolasha/compare/v2.24.6...v2.24.7) (2026-04-29)

### Bug Fixes

- use lazy runtime accessor for loadout-snapshot in task display ([da169b3](https://github.com/Celasha/Toolasha/commit/da169b3301a0e6b942f4023515e83a6d6a54c3c5))

## [2.24.6](https://github.com/Celasha/Toolasha/compare/v2.24.5...v2.24.6) (2026-04-29)

### Bug Fixes

- deduplicate loadout-snapshot instance across split bundles ([3c48a4f](https://github.com/Celasha/Toolasha/commit/3c48a4fef1843163d9bee57f1dcf86d51a44ea1a))

## [2.24.5](https://github.com/Celasha/Toolasha/compare/v2.24.4...v2.24.5) (2026-04-29)

### Bug Fixes

- load loadout snapshots after character ID is available ([1841289](https://github.com/Celasha/Toolasha/commit/1841289c5ed01a6d8d2f48728bab274d6c975d11))

## [2.24.4](https://github.com/Celasha/Toolasha/compare/v2.24.3...v2.24.4) (2026-04-29)

### Bug Fixes

- refresh task combat loadout dropdown when loadouts_updated fires ([966a4dc](https://github.com/Celasha/Toolasha/commit/966a4dc17ebdcbfd6417dae5267f4c479b72569c))

## [2.24.3](https://github.com/Celasha/Toolasha/compare/v2.24.2...v2.24.3) (2026-04-29)

### Bug Fixes

- await loadout snapshot initialization to prevent race condition ([4f515eb](https://github.com/Celasha/Toolasha/commit/4f515ebd8c48b5f2915ba9252afb9eb30b224b22))
- re-query input and action details at click time in quick input buttons ([4a23387](https://github.com/Celasha/Toolasha/commit/4a2338770b828c778a08ab794f09f351d9fb87b5))

## [2.24.2](https://github.com/Celasha/Toolasha/compare/v2.24.1...v2.24.2) (2026-04-29)

### Bug Fixes

- make action sort mode per-character instead of global ([5f1c9fd](https://github.com/Celasha/Toolasha/commit/5f1c9fd6cb90b149de9a5df61fb9bc998e821fe9))
- prevent empty alchemy history sessions from queue changes ([52a9fa5](https://github.com/Celasha/Toolasha/commit/52a9fa53c7d8567f8d9ff460516a5e1841b88649))
- prevent labyrinth best-level badge from breaking extension ([8ce4ee6](https://github.com/Celasha/Toolasha/commit/8ce4ee68dcc9cc2f94b675a736fdd0028d5ef9d3))
- target correct CSS class for labyrinth panel width override ([bfd5284](https://github.com/Celasha/Toolasha/commit/bfd5284b368795f2a70f7ff5ecdf10c20ff223a6))

## [2.24.1](https://github.com/Celasha/Toolasha/compare/v2.24.0...v2.24.1) (2026-04-28)

### Bug Fixes

- support live setting toggle for queue monitor ([08f13e6](https://github.com/Celasha/Toolasha/commit/08f13e65bf25d70ed9662e19e03bd24cc302f7de))

## [2.24.0](https://github.com/Celasha/Toolasha/compare/v2.23.0...v2.24.0) (2026-04-28)

### Features

- add combat task time and profit estimator ([cc425d2](https://github.com/Celasha/Toolasha/commit/cc425d2b1f26d289012c620d52ad37f9d640ddee))
- add cross-character queue monitor ([325eba4](https://github.com/Celasha/Toolasha/commit/325eba43544ad1a14b453c0b63b7520606480df5))
- add decompose session history tracking and viewer ([9e456d1](https://github.com/Celasha/Toolasha/commit/9e456d1d694f4d5620f5f1e9adb82c5791c102bb))
- add per-pane message filters to pop-out chat ([059d73d](https://github.com/Celasha/Toolasha/commit/059d73ddf61f4a28031cdae6d3f89c222a9c162c))

## [2.23.0](https://github.com/Celasha/Toolasha/compare/v2.22.2...v2.23.0) (2026-04-27)

### Features

- add All Off / Restore buttons to settings panel ([95291c5](https://github.com/Celasha/Toolasha/commit/95291c5c5184312427e07435c8b0b10ac88932ba))

### Bug Fixes

- correct actionPanel_showExpPerHour label and help text ([9a9f4ae](https://github.com/Celasha/Toolasha/commit/9a9f4aea46be579141554dfcd8e26e8c6b5fa3e9))

## [2.22.2](https://github.com/Celasha/Toolasha/compare/v2.22.1...v2.22.2) (2026-04-27)

### Bug Fixes

- restore querySelectorAll descent in DOMObserver.onClass for container nodes ([620caff](https://github.com/Celasha/Toolasha/commit/620caffa964e3a1f260075e75706465bc6fe6449))
- sort combat statistics drop list by total value descending ([49ea6f3](https://github.com/Celasha/Toolasha/commit/49ea6f3073a14f5a06dbf8a62153f351456c15a8))
- split action panel profit setting into tile and detail controls ([0eeee58](https://github.com/Celasha/Toolasha/commit/0eeee5801f3703c1450107e512e2c9be422420e3))
- use substring class selector for missing mats badge to survive game updates ([87e7691](https://github.com/Celasha/Toolasha/commit/87e7691d6ff6df3e24992b496d36897e03d8211e))
- use top bid (bids[0]) instead of lowest bid when reading order books ([4f5cac8](https://github.com/Celasha/Toolasha/commit/4f5cac89ea02adcf8d7da0e4652588e3210ac1db))

### Code Refactoring

- remove diagnostic logs from alchemy profit display ([ce314ea](https://github.com/Celasha/Toolasha/commit/ce314ea0399a4d1837562d2c2ad06dac70f02d81))

## [2.22.1](https://github.com/Celasha/Toolasha/compare/v2.22.0...v2.22.1) (2026-04-27)

### Bug Fixes

- remove redundant querySelectorAll descent in DOMObserver.onClass ([0203a8d](https://github.com/Celasha/Toolasha/commit/0203a8d2403b6b389bdeb9b3b21a6bb3af36c809))

### Code Refactoring

- exclude taskDamage from player damage roll in combat sim ([af25935](https://github.com/Celasha/Toolasha/commit/af259355e66de26e0c3dd9e9db9e0e01e221fe99))
- remove leftover debug logging from combat sim ([5d636c6](https://github.com/Celasha/Toolasha/commit/5d636c6ddfd1de2692afba138f241576dbf30d38))

## [2.22.0](https://github.com/Celasha/Toolasha/compare/v2.21.0...v2.22.0) (2026-04-26)

### Features

- add consumable editing and comparison table to combat sim ([0cdbe7c](https://github.com/Celasha/Toolasha/commit/0cdbe7c030e55266958aa8f52554728c038e2ab3))

### Bug Fixes

- use loose equality when resetting absent monster combat stats to zero ([7d61522](https://github.com/Celasha/Toolasha/commit/7d61522610983ef540f023a5b07613b05354bcd6))

## [2.21.0](https://github.com/Celasha/Toolasha/compare/v2.20.1...v2.21.0) (2026-04-25)

### Features

- add drag-and-drop tab reordering for character panel ([6367cbb](https://github.com/Celasha/Toolasha/commit/6367cbb11b72edafacda5972d43aed75ccfe5509))
- add setting to toggle protection items in enhancement material limit ([ebbe621](https://github.com/Celasha/Toolasha/commit/ebbe621307e902d09bbd69be364a6b76735797cc))
- add zone-level protection toggle to task reroll protection ([41921ff](https://github.com/Celasha/Toolasha/commit/41921ffc640db88e5df19cbf3dca2e31a71565de))

### Bug Fixes

- include gathering dropTable items in collection time-to-tier sort ([9077a6a](https://github.com/Celasha/Toolasha/commit/9077a6a53715c73cbf4b527b293a989199731164))

## [2.20.1](https://github.com/Celasha/Toolasha/compare/v2.20.0...v2.20.1) (2026-04-24)

### Bug Fixes

- add 3-second lockdown to task reroll protection ([2f78f28](https://github.com/Celasha/Toolasha/commit/2f78f289dd070841a792b5a4020b318ccf7dad33))

## [2.20.0](https://github.com/Celasha/Toolasha/compare/v2.19.2...v2.20.0) (2026-04-24)

### Features

- add task reroll protection with configurable protected zones ([f5cc111](https://github.com/Celasha/Toolasha/commit/f5cc111aa134ee32ec48cfe1e868e8e7ae1849fa))

### Bug Fixes

- correct combat sim trigger handling and null enemies crash ([ea01ff5](https://github.com/Celasha/Toolasha/commit/ea01ff593295b0a71ccacbc33b0de995fb8288dc))

## [2.19.2](https://github.com/Celasha/Toolasha/compare/v2.19.1...v2.19.2) (2026-04-23)

### Bug Fixes

- add dungeon key costs to combat sim profit calculations ([1aed228](https://github.com/Celasha/Toolasha/commit/1aed228d2f7d1b201893ea23c35d44493d333b1e))

## [2.19.1](https://github.com/Celasha/Toolasha/compare/v2.19.0...v2.19.1) (2026-04-23)

### Bug Fixes

- limit combat sim tier dropdown to T0-T5 for zones and T0-T2 for dungeons ([1a7af0f](https://github.com/Celasha/Toolasha/commit/1a7af0f6207333388b88edfee417fcb4c4ddb2e5))
- use dungeon completion rewards instead of monster drops for dungeon sims ([79affc5](https://github.com/Celasha/Toolasha/commit/79affc54f2d5b1c96454c1f7a1a7ba21bedcf47c))

## [2.19.0](https://github.com/Celasha/Toolasha/compare/v2.18.2...v2.19.0) (2026-04-23)

### Features

- add session history, loadout selection, and auto-labeled comparisons to combat sim ([7e427f3](https://github.com/Celasha/Toolasha/commit/7e427f3390a65877f9e0d6e92e843b9767c5bc02))
- add tooltip valuations for task tokens, labyrinth tokens, seals, and cowbells ([6c5b7c1](https://github.com/Celasha/Toolasha/commit/6c5b7c1661b0dd9fd7d990f752f9cfd33e5b67f9))

### Bug Fixes

- add deltas to per-day columns in combat sim results ([de7ad59](https://github.com/Celasha/Toolasha/commit/de7ad598b4160c6c1610cdf5b715cf1c63f4b969))
- clear stale action stats and battle counter on action switch ([2ee57cb](https://github.com/Celasha/Toolasha/commit/2ee57cb44d7b3d7140338425bf9b6d945da3686c))
- scope pinned actions storage per character ([7a90c65](https://github.com/Celasha/Toolasha/commit/7a90c658e16c8fbbea08a471a1efc083d28fd365))
- use highest bid for top order price in trade history display ([05fc3f6](https://github.com/Celasha/Toolasha/commit/05fc3f66241951afc358297a3d39eeab0a228d39))

## [2.18.2](https://github.com/Celasha/Toolasha/compare/v2.18.1...v2.18.2) (2026-04-22)

### Bug Fixes

- add quantity/day columns and fix overlapping text in combat sim ([935538d](https://github.com/Celasha/Toolasha/commit/935538d5384b4c9ed1195fe0f350182bee4ee53a))

## [2.18.1](https://github.com/Celasha/Toolasha/compare/v2.18.0...v2.18.1) (2026-04-22)

### Bug Fixes

- add per-day gold columns to combat sim results ([33aca03](https://github.com/Celasha/Toolasha/commit/33aca030d50296a8a2dc47fd7a189bb6b4059be6))

## [2.18.0](https://github.com/Celasha/Toolasha/compare/v2.17.2...v2.18.0) (2026-04-22)

### Features

- add loadout editor and comparison deltas to combat sim ([3236ff6](https://github.com/Celasha/Toolasha/commit/3236ff68a44ce5b7a83e4355a57d50b23b0aaf4d))

## [2.17.2](https://github.com/Celasha/Toolasha/compare/v2.17.1...v2.17.2) (2026-04-22)

### Bug Fixes

- show per-player data in combat sim results for party sims ([dc03026](https://github.com/Celasha/Toolasha/commit/dc03026f6cdd405c69d203e7f8db2634915ee2e6))

## [2.17.1](https://github.com/Celasha/Toolasha/compare/v2.17.0...v2.17.1) (2026-04-21)

### Bug Fixes

- show only self XP/hr in combat sim results ([43ce37a](https://github.com/Celasha/Toolasha/commit/43ce37a5fc6a7779a35f44010dee02179540c59b))

## [2.17.0](https://github.com/Celasha/Toolasha/compare/v2.16.0...v2.17.0) (2026-04-21)

### Features

- add in-game Combat Simulator ([84d9763](https://github.com/Celasha/Toolasha/commit/84d9763fe14dbcb8cf584ba4c91226220bb97825))

### Bug Fixes

- add missing daily profit rate to gathering tooltip ([9818e86](https://github.com/Celasha/Toolasha/commit/9818e860e3a770597ac9cae3287b779041258dba))

### Miscellaneous Chores

- bump Steam bundle size limit to 6MB for combat sim engine ([478414e](https://github.com/Celasha/Toolasha/commit/478414e8bc3639ea823b4f7ed76c634fff83bf11))

## [2.16.0](https://github.com/Celasha/Toolasha/compare/v2.15.0...v2.16.0) (2026-04-20)

### Features

- add Enhancement XPH Calculator ([22bf42e](https://github.com/Celasha/Toolasha/commit/22bf42e863fd66353c1249a1b0fd52dfa2f67b56))

### Bug Fixes

- raise dungeon tracker z-index to floating panel level when expanded ([b992489](https://github.com/Celasha/Toolasha/commit/b992489914ad7ced619dc01911302fd37687bbd1))
- use highest bid (last element) for top order price on buy listings ([9984e68](https://github.com/Celasha/Toolasha/commit/9984e6829b192d2b315227de80cce0e238d6abb7))

## [2.15.0](https://github.com/Celasha/Toolasha/compare/v2.14.0...v2.15.0) (2026-04-19)

### Features

- add budget calculator to production action panels ([9f22477](https://github.com/Celasha/Toolasha/commit/9f22477450ebdf00963becc2c3e191f47e75bde9))

## [2.14.0](https://github.com/Celasha/Toolasha/compare/v2.13.3...v2.14.0) (2026-04-19)

### Features

- add chat history extender to preserve evicted messages ([24a0a3b](https://github.com/Celasha/Toolasha/commit/24a0a3b86b0ab30ab8c31e814590a47559eab9ad))
- add customizable quick input presets for action panels ([7ed4ac1](https://github.com/Celasha/Toolasha/commit/7ed4ac1f198b2646a829e61a6e40992ada8f2a40))
- add option to hide Labyrinth ping badge in nav sidebar ([66c2ce7](https://github.com/Celasha/Toolasha/commit/66c2ce7257a827b6a49ea71f193defef5770db60))

### Bug Fixes

- preserve market listings expand state across net worth re-renders ([fd4b240](https://github.com/Celasha/Toolasha/commit/fd4b240b61d4c88a56f591b61fdebbdc8500a2d3))
- prevent negative count and focus input after View Action navigation ([1f2d448](https://github.com/Celasha/Toolasha/commit/1f2d448bc8e40e6e10da96d33d67e81485f4ba15))
- show limiting material icon in enhancing time display ([5851deb](https://github.com/Celasha/Toolasha/commit/5851deb9f829ee9294817622ac3bdfa8bd74d688))

## [2.13.3](https://github.com/Celasha/Toolasha/compare/v2.13.2...v2.13.3) (2026-04-18)

### Bug Fixes

- reconcile stale active listings against myMarketListings snapshots ([f4688b3](https://github.com/Celasha/Toolasha/commit/f4688b30d8ee37d4d567cd188d4f6c2c33393bf1))

## [2.13.2](https://github.com/Celasha/Toolasha/compare/v2.13.1...v2.13.2) (2026-04-18)

### Code Refactoring

- replace volatile target-based time with stable material time in enhancing display ([3165a39](https://github.com/Celasha/Toolasha/commit/3165a39429b981c772e742d0a26129f44e98deee))

## [2.13.1](https://github.com/Celasha/Toolasha/compare/v2.13.0...v2.13.1) (2026-04-18)

### Bug Fixes

- export correct ability levels and triggers for non-equipped loadout abilities ([60fafae](https://github.com/Celasha/Toolasha/commit/60fafae972c74a8baffcfa6c4de131aff1554c4c))
- guard against null characterItems in items_updated handler ([e6739c2](https://github.com/Celasha/Toolasha/commit/e6739c2eb5257513f3ba3addb10fde1a5d3086bf))
- lower dungeon tracker z-index below game countdown overlays ([12acb27](https://github.com/Celasha/Toolasha/commit/12acb27c2d0b6dfdbddec711abe2d48468ea660c))
- populate market listings breakdown in net worth calculator ([22e47fc](https://github.com/Celasha/Toolasha/commit/22e47fc2b5e4a84186f188e90ab8a9fc66f33243))
- use repeat count for enhancement missing mats when repeat is finite ([bb6a286](https://github.com/Celasha/Toolasha/commit/bb6a286e6c076883aa8bb9d3f5e972493b343033))

## [2.13.0](https://github.com/Celasha/Toolasha/compare/v2.12.1...v2.13.0) (2026-04-17)

### Features

- add material-based countdown timer for enhancement actions ([9c80cd7](https://github.com/Celasha/Toolasha/commit/9c80cd764e1028971dd6258a1566d18c65448b55))

### Bug Fixes

- detect marketplace navigation via CSS visibility instead of DOM mutations ([9b4f086](https://github.com/Celasha/Toolasha/commit/9b4f0863c7c3142637b0e19fa15089cd3b42a878))
- persist net worth chart range selection across sessions ([fe6b630](https://github.com/Celasha/Toolasha/commit/fe6b63081e3a09bf046ad4748ff9388000349c3d))

## [2.12.1](https://github.com/Celasha/Toolasha/compare/v2.12.0...v2.12.1) (2026-04-17)

### Bug Fixes

- add per-row delete button to market history ([a84dc6b](https://github.com/Celasha/Toolasha/commit/a84dc6bd4b6d35a1e5c42459855fa4483f39b71b))
- clear battle counter on combat exit and hide scroll sim for combat loadouts ([d8cd43a](https://github.com/Celasha/Toolasha/commit/d8cd43aa04c53322bbbbaac6cbfc42c255c231be))
- eliminate custom tab flicker when enhancing items ([482b9bc](https://github.com/Celasha/Toolasha/commit/482b9bc53847675674ea07f6d1d25e574ddbcc5d))
- resolve view action button failing for refined items ([4f8a972](https://github.com/Celasha/Toolasha/commit/4f8a972b9f6c6656e324803835e0e13ab0bbfe0f))

### Code Refactoring

- move combat sim loadout export from loadout page to score panel dropdown ([384741f](https://github.com/Celasha/Toolasha/commit/384741f6bbe5110eda7deba1a43a3cc4702f041a))

## [2.12.0](https://github.com/Celasha/Toolasha/compare/v2.11.0...v2.12.0) (2026-04-17)

### Features

- add battle/wave counter to combat action bar ([89471be](https://github.com/Celasha/Toolasha/commit/89471bef9395a5ace516b62edec3dad48fecc8b3))
- add per-loadout scroll simulation for profit/XP calculations ([49648bd](https://github.com/Celasha/Toolasha/commit/49648bd189eccf82b7105b4c913194fffb3381bd))

### Bug Fixes

- correct three row-matching bugs in My Listings price display ([aa7da12](https://github.com/Celasha/Toolasha/commit/aa7da1270c4d23a52ce811ced1da0a922b371b80))
- remove redundant quantity from coin line in net worth breakdown ([ea6d6c1](https://github.com/Celasha/Toolasha/commit/ea6d6c12f264ee24525f7330ea9a7821fd1d58e8))
- rename "Seal of" to "Scroll of" following game update ([ead6bf5](https://github.com/Celasha/Toolasha/commit/ead6bf5d92a7674a44b7a694d353f6836a5e8e53))
- update Milkonomy external link URL ([753658a](https://github.com/Celasha/Toolasha/commit/753658a7f642600d7bb0daf5cc0561092d768c1f))

## [2.11.0](https://github.com/Celasha/Toolasha/compare/v2.10.1...v2.11.0) (2026-04-16)

### Features

- add Claim Reward proxy button to task panel header ([0061b3e](https://github.com/Celasha/Toolasha/commit/0061b3ef59a22c30b3f30da86b9c1940ca03d2aa))
- generate Tib character sheet from a saved loadout snapshot ([b72d009](https://github.com/Celasha/Toolasha/commit/b72d0099d65632b20c147cd7935d4392be1e1f7b))

### Bug Fixes

- guard loadout enhancement overlays against mid-render and stale inventory ([ea1c9aa](https://github.com/Celasha/Toolasha/commit/ea1c9aaa83e24894371e03027d2fb37136649d89))
- populate XP/h columns on main player leaderboard ([0b2b684](https://github.com/Celasha/Toolasha/commit/0b2b6849d28665b2aca8bc7f6d09b0ac0c7bd360))
- show + prefix on net worth toggle from initial render ([0c18fe2](https://github.com/Celasha/Toolasha/commit/0c18fe2dfc73f8fc6cd37d6c14e25106161277db))
- show Coin as explicit line item in inventory breakdown ([d6b061f](https://github.com/Celasha/Toolasha/commit/d6b061fb8de1149005eedafb7cf33df8a7d31106))
- use direct index lookup for enhanced item order books in Top Order Price ([5d6ae04](https://github.com/Celasha/Toolasha/commit/5d6ae04b51f7bdf81af0c31de6d29bd3bc66e497))

## [2.10.1](https://github.com/Celasha/Toolasha/compare/v2.10.0...v2.10.1) (2026-04-15)

### Bug Fixes

- resolve exclusion chip names from game data instead of search list ([1e08a4b](https://github.com/Celasha/Toolasha/commit/1e08a4b9c97ed7f785c24086ce6817ed1880ed1e))

## [2.10.0](https://github.com/Celasha/Toolasha/compare/v2.9.2...v2.10.0) (2026-04-14)

### Features

- add Clear All button to exclusion popup and fix double-exclusion ([20ce818](https://github.com/Celasha/Toolasha/commit/20ce8182e18c725f8c04fd74210fcc050b4f3bb8))

### Bug Fixes

- exclude Coin from currency category grouping in net worth ([6ab4118](https://github.com/Celasha/Toolasha/commit/6ab41182bbac5c258e9c9ad4c0ce602f2c274b98))
- restore correct amounts for excluded items in exclusion popup ([84df111](https://github.com/Celasha/Toolasha/commit/84df111329513dae00d224ca995997710a6119e2))

### Styles

- center tab names and right-align count/value in custom tab headers ([7846de3](https://github.com/Celasha/Toolasha/commit/7846de3b05a39d3cfc12ab955a0f46bfa2f11392))

## [2.9.2](https://github.com/Celasha/Toolasha/compare/v2.9.1...v2.9.2) (2026-04-14)

### Bug Fixes

- add expandable detail view for multi-item exclusions ([65943bf](https://github.com/Celasha/Toolasha/commit/65943bfaa0034e9a5b1e3e141d0373179c71a7b8))

## [2.9.1](https://github.com/Celasha/Toolasha/compare/v2.9.0...v2.9.1) (2026-04-14)

### Bug Fixes

- eliminate blank padding on chart x-axis edges ([75d78d8](https://github.com/Celasha/Toolasha/commit/75d78d8df8efb67f34e8b051cbac44af6c15a09e))

### Performance Improvements

- avoid blocking on 3s debounced save in exclusion toggles ([9f1f957](https://github.com/Celasha/Toolasha/commit/9f1f9571b4332d8737f26ff28505730c76c2e78b))

## [2.9.0](https://github.com/Celasha/Toolasha/compare/v2.8.1...v2.9.0) (2026-04-14)

### Features

- add net worth exclusions and Non-Excluded history chart line ([90fe8d7](https://github.com/Celasha/Toolasha/commit/90fe8d73a64401c483e24f37d53d29346a99e9c9))

### Bug Fixes

- show wisdom tea on gold tab and gourmet tea on XP tab for cooking/brewing ([2a2f2bf](https://github.com/Celasha/Toolasha/commit/2a2f2bf80106b0b536d96491bf5ea2b654a5ff9f))

### Styles

- rename "Networth" to "Net Worth" in all user-facing text ([01d427e](https://github.com/Celasha/Toolasha/commit/01d427e18c6a6c27d17dac635f4d1acf4282dae6))

## [2.8.1](https://github.com/Celasha/Toolasha/compare/v2.8.0...v2.8.1) (2026-04-12)

### Bug Fixes

- make action panel display settings take effect without page reload ([c346437](https://github.com/Celasha/Toolasha/commit/c346437db308af221e4ec1115cec0e1c2f27b252))

## [2.8.0](https://github.com/Celasha/Toolasha/compare/v2.7.3...v2.8.0) (2026-04-12)

### Features

- add click-to-delete datapoints from networth history chart ([0dbaef6](https://github.com/Celasha/Toolasha/commit/0dbaef6fdb1fcde6269966a24a35bc25a1b4a198))
- add pin/ban tea constraints to tea recommendation popup ([8321ccf](https://github.com/Celasha/Toolasha/commit/8321ccfed5575ab5be2652f93bf7ef3a154a0685))

### Bug Fixes

- divide tooltip per-action profit by effective actions rate ([7b5f310](https://github.com/Celasha/Toolasha/commit/7b5f31070f956da0ccb2ea60e51fcb6ec516be1d))
- force full layout rebuild when inventory tile count changes ([ccaec79](https://github.com/Celasha/Toolasha/commit/ccaec79ff9b818b2b3bd6de45b05aacbeb58c91c))
- prevent duplicate action entries inflating queued material counts ([cfea250](https://github.com/Celasha/Toolasha/commit/cfea2504de2aae1577ffa4a4c4427bf7a43a4304))

## [2.7.3](https://github.com/Celasha/Toolasha/compare/v2.7.2...v2.7.3) (2026-04-12)

### Styles

- reduce inventory tab category header size for compactness ([4b61244](https://github.com/Celasha/Toolasha/commit/4b61244973f4be10e15386be3f3376553369d570))

## [2.7.2](https://github.com/Celasha/Toolasha/compare/v2.7.1...v2.7.2) (2026-04-12)

### Bug Fixes

- prevent duplicate reroll cost display for identical tasks ([07694ff](https://github.com/Celasha/Toolasha/commit/07694ffe5ba62b4ae74d26e06b2a80c87fdbc786))

## [2.7.1](https://github.com/Celasha/Toolasha/compare/v2.7.0...v2.7.1) (2026-04-11)

### Bug Fixes

- apply KMB formatting to Profit and Primary Outputs labels in action panel ([9e7a6e7](https://github.com/Celasha/Toolasha/commit/9e7a6e7758001a8442e8af43ec7c2a6fe53fedec))
- correct double-counted efficiency in production action totals ([0fc6738](https://github.com/Celasha/Toolasha/commit/0fc6738c2433b393f1e74ffb4a3d12d7727a8956))
- show average in parentheses alongside output range totals ([0d64bd2](https://github.com/Celasha/Toolasha/commit/0d64bd240142ff764a84f4d69126108b5d6a5e97))

### Performance Improvements

- debounce order books cache saves and evict stale entries on load ([d7fbecd](https://github.com/Celasha/Toolasha/commit/d7fbecd2210520a3ee2e06a135de675eacc05f42))

## [2.7.0](https://github.com/Celasha/Toolasha/compare/v2.6.2...v2.7.0) (2026-04-11)

### Features

- add custom price overrides for profit calculations ([93d7f77](https://github.com/Celasha/Toolasha/commit/93d7f775c3fa22cf12f066a4d886962a9f5ce7f3))
- use shop prices as cost floor for production material costs ([2cb98b0](https://github.com/Celasha/Toolasha/commit/2cb98b0795557bac8def675ecfa954f9441d099d))

### Code Refactoring

- unify price resolution and fix tooltip accuracy for refined items ([afb5510](https://github.com/Celasha/Toolasha/commit/afb55107e7a8e64a0f3276bf515cd9cccd22439a))

## [2.6.2](https://github.com/Celasha/Toolasha/compare/v2.6.1...v2.6.2) (2026-04-11)

### Bug Fixes

- handle ★ ↔ (R) refined item name resolution and skip profit for untradable items ([75f90d8](https://github.com/Celasha/Toolasha/commit/75f90d8835fae82d6ed8a8a4a8e330275abb8b92))

### Miscellaneous Chores

- remove diagnostic log from loadout snapshot rendering ([743d77d](https://github.com/Celasha/Toolasha/commit/743d77d93749aab37bf09cee1525d253dee8dac9))
- retrigger release-please ([fbe2842](https://github.com/Celasha/Toolasha/commit/fbe28424d91131197f80d056fe61180a5de52e6e))

## [2.6.1](https://github.com/Celasha/Toolasha/compare/v2.6.0...v2.6.1) (2026-04-11)

### Miscellaneous Chores

- format CHANGELOG.md after release-please update ([9d5ae7d](https://github.com/Celasha/Toolasha/commit/9d5ae7dce3a7ea091dc81b7b5cb17859bd61814c))

## [2.6.0](https://github.com/Celasha/Toolasha/compare/v2.5.1...v2.6.0) (2026-04-11)

### Features

- add "Filled or Active" status filter to market history ([48df8dc](https://github.com/Celasha/Toolasha/commit/48df8dcfb89b2ea8334f22aca70c489d50f0a7bc))
- show rolled-up value on collapsed custom inventory tab headers ([2ca8947](https://github.com/Celasha/Toolasha/commit/2ca8947f73e9e01dcab106e0f04ad641b6adea2c))

### Bug Fixes

- make custom tabs import apply layout immediately ([5e32ce2](https://github.com/Celasha/Toolasha/commit/5e32ce2012deb5ccd98874e3722bed40a36e8216))
- resolve loadout snapshots not showing in custom tab editor on production builds ([644043f](https://github.com/Celasha/Toolasha/commit/644043f8b6094574c4864dadceb3614a482cca08))
- show partially-filled cancelled orders as filled in market history ([d58697d](https://github.com/Celasha/Toolasha/commit/d58697dfef0397e0ccbd80f5e58023d01e97f6b9))

## [2.5.1](https://github.com/Celasha/Toolasha/compare/v2.5.0...v2.5.1) (2026-04-10)

### Bug Fixes

- allow time-till-level tooltip to work without XP/hr sidebar enabled ([368e2d0](https://github.com/Celasha/Toolasha/commit/368e2d044bb8acdf47baa156f14dcdb36121ad2e))
- disable collection filters and skilling badges when toggled off ([feb43ac](https://github.com/Celasha/Toolasha/commit/feb43acfa23398e09630a4311d9db8410c89273a))
- remove duplicate Iron Cow Mode checkbox from settings UI ([989ea99](https://github.com/Celasha/Toolasha/commit/989ea996cdb51fe184aa4e522e73e6355de835ce))
- restore task Go merge and queued indicator in Iron Cow mode ([cfb0959](https://github.com/Celasha/Toolasha/commit/cfb0959f9553fecf1dc1f6ca8ad3218f8405c003))

## [2.5.0](https://github.com/Celasha/Toolasha/compare/v2.4.0...v2.5.0) (2026-04-10)

### Features

- add line breaks and move-to-top to custom tab item editor ([9c6ce2c](https://github.com/Celasha/Toolasha/commit/9c6ce2ccdb5bd98c99861c65edf5fc7cc120ef0c))

## [2.4.0](https://github.com/Celasha/Toolasha/compare/v2.3.1...v2.4.0) (2026-04-10)

### Features

- pre-fill action count when navigating via "View Action" from missing materials ([ac40f58](https://github.com/Celasha/Toolasha/commit/ac40f58c14c0a136adbd8686925cef924e77d73a))
- show level gap and tooltip on Automations best-level badges ([140f827](https://github.com/Celasha/Toolasha/commit/140f82746bb4eb35891a4aa7a1b094f719cf6d61))

## [2.3.1](https://github.com/Celasha/Toolasha/compare/v2.3.0...v2.3.1) (2026-04-09)

### Code Refactoring

- move "add all items" toggle into tab editor ([4016d10](https://github.com/Celasha/Toolasha/commit/4016d104c1403d948ea076d275fbc00daf47bf65))

## [2.3.0](https://github.com/Celasha/Toolasha/compare/v2.2.2...v2.3.0) (2026-04-09)

### Features

- add configurable tile spacing setting for Toolasha tab ([eb39e5e](https://github.com/Celasha/Toolasha/commit/eb39e5e896b76ff5193f40a47b11da8203ddd900))

### Bug Fixes

- exclude collapsed-tab enhanced items from Unorganized bucket ([902ed44](https://github.com/Celasha/Toolasha/commit/902ed44fcd3a46f042c78d96ccc4f9f93e94539f))
- only show hidden-items warning when owned items are absent from DOM ([5e25f99](https://github.com/Celasha/Toolasha/commit/5e25f9960e2184e3f9281e5fac73ba065f7d6976))
- prevent concurrent layout calls and update layout on editor item changes ([1bacc33](https://github.com/Celasha/Toolasha/commit/1bacc33d98e358afb4da04675a20b6df741af50f))
- update Unorganized chevron immediately on toggle ([2845a25](https://github.com/Celasha/Toolasha/commit/2845a253994ec2f07c3c49da510d750e369238f7))

### Styles

- compact inventory panel header rows and unify button styles ([ca3e209](https://github.com/Celasha/Toolasha/commit/ca3e209b99bd0ada2187e655d3fa1bfdb43d66e9))

## [2.2.2](https://github.com/Celasha/Toolasha/compare/v2.2.1...v2.2.2) (2026-04-09)

### Bug Fixes

- remove ownership filter from item search; increase tab header color opacity ([8e64979](https://github.com/Celasha/Toolasha/commit/8e64979da78c566bfed11f546cbfb8b1bdaa337b))

## [2.2.1](https://github.com/Celasha/Toolasha/compare/v2.2.0...v2.2.1) (2026-04-09)

### Bug Fixes

- sort category items and category list by game sortIndex ([6057eff](https://github.com/Celasha/Toolasha/commit/6057effdf30efd65132e5bd2e6a3d833feacb087))

## [2.2.0](https://github.com/Celasha/Toolasha/compare/v2.1.0...v2.2.0) (2026-04-09)

### Features

- add "Add to Tab" button to item action menu ([53d8c27](https://github.com/Celasha/Toolasha/commit/53d8c279fb15f14f4c65172c2d59d15ab3f19f77))
- add "From Loadout" section in tab editor to bulk-add loadout items ([5061283](https://github.com/Celasha/Toolasha/commit/50612830d27250fd457665422faafe2a8a0e5b38))
- add color picker and hex input to custom tab color selector ([1b83c2c](https://github.com/Celasha/Toolasha/commit/1b83c2c52b6cd6e059248ab95f16c8a038e6b55c))
- add drag-and-drop item reordering in tab editor ([a9e5e60](https://github.com/Celasha/Toolasha/commit/a9e5e60fd699ca2539fae0071b1dd92b3482fbed))
- add export/import for custom inventory tab layouts ([8fcc6db](https://github.com/Celasha/Toolasha/commit/8fcc6db7b69c8eb93c4d33e6fa57f54581ef20c9))

### Bug Fixes

- pin tab editor footer buttons outside the scrollable modal body ([cfd2b7b](https://github.com/Celasha/Toolasha/commit/cfd2b7b31f2f5562cb4c929bd929d2b89ba76919))
- show summed badge value in custom tab section headers ([4bb15a2](https://github.com/Celasha/Toolasha/commit/4bb15a299dde6833765c95f488535f8b2f591b6d))
- show warning indicator when custom tab items are hidden by collapsed inventory category ([e6cc182](https://github.com/Celasha/Toolasha/commit/e6cc1829bdfd3afe9ed2a67e6544ce11657b6f05))
- sort Unorganized section by game sortIndex ([b3d97be](https://github.com/Celasha/Toolasha/commit/b3d97be8311366c4263fc468ef92670eae6af04b))
- support per-enhancement-level item assignment in custom tabs ([c1924b1](https://github.com/Celasha/Toolasha/commit/c1924b1cb65740421f24c16b3e123fda2c95c140))

### Code Refactoring

- move material tab click handler outside loop to fix no-loop-func lint warning ([cdb8fce](https://github.com/Celasha/Toolasha/commit/cdb8fcefd4fc81f58d55f6544d290451f1cd37b8))

### Styles

- fix Prettier formatting ([b56443b](https://github.com/Celasha/Toolasha/commit/b56443bcb43e073d2d95067322cacf1cb35d26e9))

## [2.1.0](https://github.com/Celasha/Toolasha/compare/v2.0.0...v2.1.0) (2026-04-08)

### Features

- add Clear All button and category remove in tab editor; fix layout order collision ([363120d](https://github.com/Celasha/Toolasha/commit/363120d96ff39ee3a421bfc6698678bdcf4b51e6))

### Bug Fixes

- re-sort custom tabs layout when inventory sort mode changes ([a44da6f](https://github.com/Celasha/Toolasha/commit/a44da6f71e2510c4750e50bcc08c6e87087f8b36))

## [2.0.0](https://github.com/Celasha/Toolasha/compare/v1.67.0...v2.0.0) (2026-04-08)

### ⚠ BREAKING CHANGES

- add Custom Inventory Tabs with drag-and-drop reordering

### Features

- add Custom Inventory Tabs with drag-and-drop reordering ([9d03ca5](https://github.com/Celasha/Toolasha/commit/9d03ca541b5e00470fb1f7610eff849d52fb13ce))

## [1.67.0](https://github.com/Celasha/Toolasha/compare/v1.66.0...v1.67.0) (2026-04-05)

### Features

- add "time to next tier" sort to Collections panel ([ae8d4a3](https://github.com/Celasha/Toolasha/commit/ae8d4a3a1e10a03b5367c7c07650f5870cb6c292))

### Code Refactoring

- decouple queue length estimator from estimated listing age ([2c38628](https://github.com/Celasha/Toolasha/commit/2c38628f45a20a2c7f7b3020af8e1a25e1c70129))
- move and rename combatStats_keyPricing to profitCalc_keyPricingMode ([6d2cbc5](https://github.com/Celasha/Toolasha/commit/6d2cbc56086c8c3c8f1facdb0d7a39b83b7b0323))

## [1.66.0](https://github.com/Celasha/Toolasha/compare/v1.65.5...v1.66.0) (2026-04-05)

### Features

- add Iron Cow mode to disable market and profit settings ([b0f038d](https://github.com/Celasha/Toolasha/commit/b0f038d5673b916e714d2f7d8d2d0647feb93437))

### Bug Fixes

- add mwilinks to external navigation links ([93b3dc8](https://github.com/Celasha/Toolasha/commit/93b3dc8146653c00e5ff96b93368a61fd3bf4e7a))

## [1.65.5](https://github.com/Celasha/Toolasha/compare/v1.65.4...v1.65.5) (2026-04-04)

### Bug Fixes

- restrict mirror path base item lookup to refined items only ([9b8853e](https://github.com/Celasha/Toolasha/commit/9b8853eb55f56e4204fde6815ff427809093f349))
- use same-item costs to determine mirror optimization trigger level ([187095a](https://github.com/Celasha/Toolasha/commit/187095a9ed73fec07917878bcfb6f29f23f4ef60))

## [1.65.4](https://github.com/Celasha/Toolasha/compare/v1.65.3...v1.65.4) (2026-04-04)

### Bug Fixes

- revert erroneous refined item exclusion from protection pricing ([9a3aa6a](https://github.com/Celasha/Toolasha/commit/9a3aa6a09900fb1a2116949c540adb5ebaa66aac))

## [1.65.3](https://github.com/Celasha/Toolasha/compare/v1.65.2...v1.65.3) (2026-04-04)

### Bug Fixes

- exclude refined items from enhancement protection and mirror path costs ([214b050](https://github.com/Celasha/Toolasha/commit/214b050086b7aad671d9e4c02b726c884627031f))
- skip dedup for actions_updated to process isDone:true removals ([08b38c4](https://github.com/Celasha/Toolasha/commit/08b38c4d9981ecb37b9fbc97b6563fec9e061bb1))

## [1.65.2](https://github.com/Celasha/Toolasha/compare/v1.65.1...v1.65.2) (2026-04-02)

### Bug Fixes

- break enhancement panel mutation watcher feedback loop ([ac534cb](https://github.com/Celasha/Toolasha/commit/ac534cbf87ca9d2284948c7d0b8539ba8e343fb8))

## [1.65.1](https://github.com/Celasha/Toolasha/compare/v1.65.0...v1.65.1) (2026-04-02)

### Bug Fixes

- autofill missing mats quantity from live inventory on each buy modal ([4bbb2c2](https://github.com/Celasha/Toolasha/commit/4bbb2c2b52444d455b448eef9c628936f788ea2e))

## [1.65.0](https://github.com/Celasha/Toolasha/compare/v1.64.0...v1.65.0) (2026-04-02)

### Features

- add option to pin item tooltips to top-center of screen ([41bfee3](https://github.com/Celasha/Toolasha/commit/41bfee35a540d058a793ff2eb3c693481bdfed40))

## [1.64.0](https://github.com/Celasha/Toolasha/compare/v1.63.1...v1.64.0) (2026-04-02)

### Features

- add expandable chest rows in net worth inventory panel ([7e2f171](https://github.com/Celasha/Toolasha/commit/7e2f171a1f96597738a606560d4c44d9586aeee4))
- deduct chest key cost from dungeon chest EV in net worth and tooltips ([2d8609f](https://github.com/Celasha/Toolasha/commit/2d8609f6c3a30393f5ddc77728f5ac565745700b))

### Code Refactoring

- eliminate top 5 duplications across profit and market modules ([25cd3d0](https://github.com/Celasha/Toolasha/commit/25cd3d0360b1381030b51f9d8c8f967815177467))

## [1.63.1](https://github.com/Celasha/Toolasha/compare/v1.63.0...v1.63.1) (2026-04-01)

### Bug Fixes

- update alchemy profit display to reflect live catalyst selection ([0282ef7](https://github.com/Celasha/Toolasha/commit/0282ef7f8159edde043de99d6369124eb070351c))

## [1.63.0](https://github.com/Celasha/Toolasha/compare/v1.62.0...v1.63.0) (2026-04-01)

### Features

- add pricing mode naming convention setting ([36efea9](https://github.com/Celasha/Toolasha/commit/36efea9e516d4f37093fcad99e866f1b45838e81))

## [1.62.0](https://github.com/Celasha/Toolasha/compare/v1.61.1...v1.62.0) (2026-03-31)

### Features

- add Buy on Marketplace button to ability book calculator ([154c59a](https://github.com/Celasha/Toolasha/commit/154c59aad4014a5f7838f340f812382606626048))

### Bug Fixes

- split collection filter 10k+ into 10k-100k and 100k+ ([4f824a8](https://github.com/Celasha/Toolasha/commit/4f824a8d69074bba956f940b119427ed6758cc5b))

## [1.61.1](https://github.com/Celasha/Toolasha/compare/v1.61.0...v1.61.1) (2026-03-30)

### Bug Fixes

- include coin costs in crafting cost calculation ([121c021](https://github.com/Celasha/Toolasha/commit/121c021c2af40156830d33e2d47fee1ad5f9cd13))

## [1.61.0](https://github.com/Celasha/Toolasha/compare/v1.60.5...v1.61.0) (2026-03-30)

### Features

- store character gameMode in dataManager ([20801e3](https://github.com/Celasha/Toolasha/commit/20801e39d696c33ccb0902ea2401507c14395e05))

### Bug Fixes

- harden dungeon tracker scrubbing, debounce, and deduplication ([1003dc9](https://github.com/Celasha/Toolasha/commit/1003dc93e4bda4b42a0c2878af370946f1f12507))
- use border-right on chart bars to ensure visible separator ([8103197](https://github.com/Celasha/Toolasha/commit/8103197de1431dff3e1d68c2107a788e1e4e1d25))

## [1.60.5](https://github.com/Celasha/Toolasha/compare/v1.60.4...v1.60.5) (2026-03-29)

### Bug Fixes

- color task profit and efficiency rating by profit/loss ([9fcc247](https://github.com/Celasha/Toolasha/commit/9fcc2470ef7196980f8e1b5d20ea110b6d1c3db6))

## [1.60.4](https://github.com/Celasha/Toolasha/compare/v1.60.3...v1.60.4) (2026-03-29)

### Bug Fixes

- apply collection filters when catsEl is replaced on first load ([ea94ec8](https://github.com/Celasha/Toolasha/commit/ea94ec8b34ea530a2ce84052a57813cec1b63c4c))
- use KMB formatting for task efficiency rating value ([3ea9090](https://github.com/Celasha/Toolasha/commit/3ea9090c8138edf6016d358e03636c8c0f444cef))

## [1.60.3](https://github.com/Celasha/Toolasha/compare/v1.60.2...v1.60.3) (2026-03-29)

### Bug Fixes

- correct per-action and N-actions breakdowns to handle efficiency consistently ([9e1b7d1](https://github.com/Celasha/Toolasha/commit/9e1b7d1bf80f80028c6af26d676489f12f157d96))

### Code Refactoring

- make ask the sole driver for base item crafting cost in enhancement path ([4326459](https://github.com/Celasha/Toolasha/commit/43264595aa1ae912dc107285c5b02f4a047865f7))
- rename pricing modes to Buy/Sell ask/bid labels throughout UI ([d0e94b0](https://github.com/Celasha/Toolasha/commit/d0e94b0e0e04c23af4d8ed1f487a1b88ae85eb7a))

## [1.60.2](https://github.com/Celasha/Toolasha/compare/v1.60.1...v1.60.2) (2026-03-29)

### Bug Fixes

- fall back to production cost when only ask or bid is missing in crafting path tooltip ([8c4e7ba](https://github.com/Celasha/Toolasha/commit/8c4e7ba29510d131d301e9afc049f843455efb4b))

## [1.60.1](https://github.com/Celasha/Toolasha/compare/v1.60.0...v1.60.1) (2026-03-29)

### Bug Fixes

- fix config shadowing and add crafting cost option for enhancement path base item ([f37b621](https://github.com/Celasha/Toolasha/commit/f37b621f3cfe78ea5e69b27aef20fe42bc0bc48f))

## [1.60.0](https://github.com/Celasha/Toolasha/compare/v1.59.2...v1.60.0) (2026-03-29)

### Features

- add setting to use crafting cost for base item in enhancement path ([4c975c5](https://github.com/Celasha/Toolasha/commit/4c975c5b2171fa82f825f979ad7b5447c9b3e364))

## [1.59.2](https://github.com/Celasha/Toolasha/compare/v1.59.1...v1.59.2) (2026-03-29)

### Miscellaneous Chores

- trigger release-please regeneration ([c1de77f](https://github.com/Celasha/Toolasha/commit/c1de77f69ceb14df919aec18198e9450e7f29741))

## [1.59.1](https://github.com/Celasha/Toolasha/compare/v1.59.0...v1.59.1) (2026-03-29)

### Bug Fixes

- prevent Show Uncollected toggle from getting stuck checked ([e39cd66](https://github.com/Celasha/Toolasha/commit/e39cd66a2c8be82499d22adc0ad192ccb6923a90))

## [1.59.0](https://github.com/Celasha/Toolasha/compare/v1.58.0...v1.59.0) (2026-03-29)

### Features

- add sort by items/gold cost to next tier in collection filters ([e216160](https://github.com/Celasha/Toolasha/commit/e216160c1e8aafac779b46f572e2c286243a201a))

## [1.58.0](https://github.com/Celasha/Toolasha/compare/v1.57.1...v1.58.0) (2026-03-29)

### Features

- add Collection Filters feature ([6802499](https://github.com/Celasha/Toolasha/commit/6802499e9a1e58cbae77ba0e99973fc93f0983ef))

## [1.57.1](https://github.com/Celasha/Toolasha/compare/v1.57.0...v1.57.1) (2026-03-28)

### Bug Fixes

- fall back to production cost for unpriced crafting materials ([c2f575c](https://github.com/Celasha/Toolasha/commit/c2f575c914b0f6ce1e8dadef6d87098116989c2f))

### Code Refactoring

- make Philosopher's Mirror color configurable ([1c21e2b](https://github.com/Celasha/Toolasha/commit/1c21e2b5dec49ade06da844140eee1d136d96f2d))

## [1.57.0](https://github.com/Celasha/Toolasha/compare/v1.56.0...v1.57.0) (2026-03-28)

### Features

- improve networth history chart with category lines and UX fixes ([8e8c4c4](https://github.com/Celasha/Toolasha/commit/8e8c4c4480e8de0389ee347d3722e75068852546))

## [1.56.0](https://github.com/Celasha/Toolasha/compare/v1.55.1...v1.56.0) (2026-03-28)

### Features

- show per-category rate stats in networth history chart stats row ([a48db9b](https://github.com/Celasha/Toolasha/commit/a48db9b1de27f5254b3731958dde526ae95db17e))

## [1.55.1](https://github.com/Celasha/Toolasha/compare/v1.55.0...v1.55.1) (2026-03-28)

### Bug Fixes

- use dynamic artisan tea and correct pricing mode in base item production cost ([163ee28](https://github.com/Celasha/Toolasha/commit/163ee2816eee84611adc80b72522ea2338941ade))
- use KMB formatting for all coin and profit values ([b59f25b](https://github.com/Celasha/Toolasha/commit/b59f25bb77f3c42b176f4abd946da73fb92ad243))

## [1.55.0](https://github.com/Celasha/Toolasha/compare/v1.54.0...v1.55.0) (2026-03-28)

### Features

- add per-category line toggles to networth history chart ([230e870](https://github.com/Celasha/Toolasha/commit/230e8700291f1df28fec450ae101067fa12125d0))

### Bug Fixes

- show correct session number in tracker header on load ([c4c6147](https://github.com/Celasha/Toolasha/commit/c4c6147d2bb1319c699e7ddfad8c49916eaacdeb))

## [1.54.0](https://github.com/Celasha/Toolasha/compare/v1.53.3...v1.54.0) (2026-03-28)

### Features

- sort completed tasks to top when using Sort Tasks button ([d72f308](https://github.com/Celasha/Toolasha/commit/d72f308f6d9d7475204129f13b56b0a0458402cb))

### Bug Fixes

- clean up tooltip display when output item has no market data ([6ab8509](https://github.com/Celasha/Toolasha/commit/6ab8509c793aa847989c52cfeda8b5700677707f))
- exclude enhanced items from material requirement inventory count ([dcf8de0](https://github.com/Celasha/Toolasha/commit/dcf8de07d4074a33c756206d38800a25734f8371))

## [1.53.3](https://github.com/Celasha/Toolasha/compare/v1.53.2...v1.53.3) (2026-03-28)

### Bug Fixes

- remove efficiency multiplier from per-action material cost display ([3e4178b](https://github.com/Celasha/Toolasha/commit/3e4178bed6df6b90225a190fb8e5b1b4c00e5df5))
- reserve upgrade item from input count when same item is used for both ([0021e22](https://github.com/Celasha/Toolasha/commit/0021e2294aed9d1030be242c59d797ebd05a1c89))

## [1.53.2](https://github.com/Celasha/Toolasha/compare/v1.53.1...v1.53.2) (2026-03-27)

### Bug Fixes

- apply disabledBy state after settings panel is in the document ([63798a6](https://github.com/Celasha/Toolasha/commit/63798a6a8e28dfc381bacdc4d2670b194194b3c2))

## [1.53.1](https://github.com/Celasha/Toolasha/compare/v1.53.0...v1.53.1) (2026-03-27)

### Bug Fixes

- default enhancement tracker to latest session on load ([7234db4](https://github.com/Celasha/Toolasha/commit/7234db49b40571f4805fde09317f92aa52dc27f2))
- read disabledBy state from currentSettings on panel open ([b32e488](https://github.com/Celasha/Toolasha/commit/b32e488e5b4a0dac12e4463e2bfbbf7e2643c734))

### Miscellaneous Chores

- add [@icon](https://github.com/icon) to userscript header ([b7179de](https://github.com/Celasha/Toolasha/commit/b7179de276c9ce9c200d96a7f4614a876a948378))

## [1.53.0](https://github.com/Celasha/Toolasha/compare/v1.52.0...v1.53.0) (2026-03-27)

### Features

- add loadout snapshot system for accurate profit calculations ([149fcbe](https://github.com/Celasha/Toolasha/commit/149fcbe0fc9960bfb3431083bec8cb3e84b4bf11))

## [1.52.0](https://github.com/Celasha/Toolasha/compare/v1.51.1...v1.52.0) (2026-03-26)

### Features

- add profit mode toggle button to action panel title bar ([0c4b4ba](https://github.com/Celasha/Toolasha/commit/0c4b4baa3b8a67bc262cedb0ef0bff7c39deaa65))

### Miscellaneous Chores

- **main:** release 1.51.1 ([778e102](https://github.com/Celasha/Toolasha/commit/778e102222e28216396ec4915ab76d417ae9255d))
- sync version and format release notes ([461f1a5](https://github.com/Celasha/Toolasha/commit/461f1a5f4367b4474d39cf7a88c5f34e4383c37a))
- trigger release-please re-run ([77644bc](https://github.com/Celasha/Toolasha/commit/77644bc1af7a4c8b26279910d9fd64195235fa48))
- trigger release-please re-run after tag fix ([8d68a42](https://github.com/Celasha/Toolasha/commit/8d68a426569a692b0a5eceeacfa8b8637d009645))
- trim CHANGELOG to last 10 releases ([1f6958e](https://github.com/Celasha/Toolasha/commit/1f6958ee6a8ae74f6189ab11001c60b3e9d40065))

## [1.51.1](https://github.com/Celasha/Toolasha/compare/v1.51.0...v1.51.1) (2026-03-26)

### Bug Fixes

- call disable() on all features during character switch ([20b89ae](https://github.com/Celasha/Toolasha/commit/20b89aedbd5f133d656eb33d3e4caff3f68f8831))

## [1.51.0](https://github.com/Celasha/Toolasha/compare/v1.50.0...v1.51.0) (2026-03-26)

### Features

- add ask/bid prices to Labyrinth Shop tab ([04f91d6](https://github.com/Celasha/Toolasha/commit/04f91d621ab13c314b151005b3226ddfff7b9ceb))

## [1.50.0](https://github.com/Celasha/Toolasha/compare/v1.49.5...v1.50.0) (2026-03-26)

### Features

- add Materials tab to pinned actions page ([286691c](https://github.com/Celasha/Toolasha/commit/286691c1c2833532d661aa665da2e05243796f9e))
- add z-index tier system and bring-to-front for floating panels ([644aef3](https://github.com/Celasha/Toolasha/commit/644aef32c65304c7e39a68a25a914184599626f6))

## [1.49.5](https://github.com/Celasha/Toolasha/compare/v1.49.4...v1.49.5) (2026-03-25)

### Bug Fixes

- correct milkonomy export equipment handling for non-self profiles ([71c1bf2](https://github.com/Celasha/Toolasha/commit/71c1bf286a1953507969fab24d76aa9ac21c96b3))

## [1.49.4](https://github.com/Celasha/Toolasha/compare/v1.49.3...v1.49.4) (2026-03-25)

### Bug Fixes

- always include enhanceLevel in milkonomy export for other profiles ([5a76675](https://github.com/Celasha/Toolasha/commit/5a76675b651002acf9007ca10ce04f6314f7f6a2))

## [1.49.3](https://github.com/Celasha/Toolasha/compare/v1.49.2...v1.49.3) (2026-03-25)

### Bug Fixes

- improve missing mats accuracy and enhancement display polish ([c363b42](https://github.com/Celasha/Toolasha/commit/c363b424da880a5d3fea2d8a92a89c79df32dca0))
- persist collapsed state of settings groups ([6cb7304](https://github.com/Celasha/Toolasha/commit/6cb730455939fb36e66552ef24538ba45e1e772e))

## [1.49.2](https://github.com/Celasha/Toolasha/compare/v1.49.1...v1.49.2) (2026-03-25)

### Code Refactoring

- convert enhancement tooltip costs to table format ([e2cacc2](https://github.com/Celasha/Toolasha/commit/e2cacc23c24bdb4a9f0fcf8470e67750205772d8))

## [1.49.1](https://github.com/Celasha/Toolasha/compare/v1.49.0...v1.49.1) (2026-03-25)

### Bug Fixes

- use tooltip color settings for enhancement total cost ([5c8a1f6](https://github.com/Celasha/Toolasha/commit/5c8a1f694b5c7783e542e7f0a9349d674fd19e30))

## [1.49.0](https://github.com/Celasha/Toolasha/compare/v1.48.1...v1.49.0) (2026-03-25)

### Features

- add missing mats marketplace button to enhancement panels ([ba55e1a](https://github.com/Celasha/Toolasha/commit/ba55e1aeda0aaae5168e3bff1f906142277825ac))

---

_Older entries have been trimmed. Full history is available in the [git log](https://github.com/Celasha/Toolasha/commits/main)._
