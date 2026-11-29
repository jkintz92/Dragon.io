# Known issues and limits

- Growth is balanced against repeatable solo scripted routes. Timing with human players, competitors, different species and a full island still needs playtesting. See [balancing](BALANCING.md).
- Rabbits, sheep, cattle and wolves roam and react to nearby line-of-sight threats. Navigation uses reactive obstacle avoidance. Wildlife can bunch up along difficult boundaries. Herd, pack, and more advanced ecological behavior are later work.
- The three approved prototype regions each have static freshwater. The island has no full in-world map or water marker system. Streaming weather, rivers, swimming and thermals are later work.
- Dragon scale affects terrain, water and static tree/rock collision, attack reach, model size and camera distance. Dragons, wildlife and training effigies can overlap one another. Fine-grained anatomy and dynamic creature contact are later combat work. The browser run checked a fed dragon and initial growth; a full visual elder-size traversal remains to be tested.
- The server keeps guest lives in memory. Disconnect frees the slot without a carcass. Persistent identity, restart recovery, safe logout and durable records are Milestone 4 work.
- The default 50 slots are a configured admission limit. Competitive AI and 50/100-slot capacity validation are still outstanding.
- Hardware acceleration is recommended for the current renderer. Software-only rendering stayed below the frame-rate goal in the recorded runs. The Vite bundle emits a size warning. The last dependency audit reported one low-severity advisory in the development bundler’s transitive esbuild dependency.

