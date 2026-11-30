# Known issues and limits

- Escape timing and warning legibility still need playtesting in crowded fights and between dragons at very different growth stages.
- The scripted Milestone 6 routes fell short of adulthood. Timing with human players, competitors, different species and a full island still needs playtesting. See [balancing](BALANCING.md).
- AI dragons use bounded local route probes, sight and roar cues, remembered food and water, and a patrol home. They can still stall at steep banks or crowded feeding sites. Long-duration territory behavior needs playtesting.
- Wildlife groups use local attraction and obstacle avoidance. Herds can bunch up near difficult terrain, and predators can temporarily deplete prey around individual habitats. Full-night and multihour ecological balance still need playtesting.
- River mouths and steep banks can require following the shore to a gentler exit. Rock shelters use simple collision volumes. The current territory uses natural nest sites.
- Dragon scale affects terrain, water and static tree/rock collision, attack reach, model size and camera distance. Low-speed bodies can still overlap. High-speed contact is swept and has a cooldown. Wings use coarse hit zones that approximate the animated membrane. The browser run checked a fed dragon through early growth. The adult crossing used the full authority with a scripted pilot. Adult and elder camera comfort across the full island still needs a manual playtest.
- Leg and jaw injuries and moderated global chat remain deferred. Wings, burns, and bleeding are the supported injuries. Full-day and contested-island balance still needs playtesting.
- Guest progress is bound to this browser cookie and the server database. Crash recovery uses the latest committed checkpoint. Spectating is a terrain-only lookout at the prior death site.
- The 50-dragon tests cover simulated populations and a two-browser mixed session. Higher concurrent socket counts, sustained 50-player load and the 100-slot gate still need validation.
- Hardware acceleration is recommended for the current renderer. Software-only rendering stayed below the frame-rate goal in the recorded runs. The Vite bundle emits a size warning. The last dependency audit reported one low-severity advisory in the development bundler’s transitive esbuild dependency.

