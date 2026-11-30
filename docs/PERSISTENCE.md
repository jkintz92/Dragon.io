# Guest saves and recovery

The standalone Node 24 authority uses the bundled SQLite engine. Its default database is `data/island.sqlite`, which stays local. Set `DRAGON_DB` to an alternate path for test worlds, population settings, or a recovered backup. The Wrangler development adapter writes through the existing SQLite-backed Durable Object. The public deployment has not received this milestone.

## What survives

- Guest identity uses a random 256-bit opaque credential set in an HttpOnly, SameSite=Strict cookie, with Secure on HTTPS. The server stores its SHA-256 hash. The cookie's configured lifetime is 180 days. This identity is tied to the browser profile, and clearing site data or using another profile makes a different guest.
- A safe logout parks the same life without producing remains. It preserves position when legal, mass, reserves, injury severity and remaining duration, appearance, current life accomplishments and active lifetime. The island stays live for other players. A disconnected dragon remains vulnerable and only parks after the grace period and once safe. Another tab cannot control the same life simultaneously.
- The checkpoint contains the arena clock, living dragons and wildlife, remaining carcasses, harvested forage cooldowns, changed vegetation, guest ownership, saved lives, records, and cosmetic unlock state. Admissions, disconnects, saves and defeats commit immediately. During normal play a periodic checkpoint commits every 15 seconds. An unclean stop can roll back the time since the last commit. Graceful shutdown writes one final checkpoint. World time pauses when the process is offline.

## Database format and migration

A new or empty database initializes the schema at SQLite `user_version=1`. A single row in the `island` table stores format-version-1 data. One SQLite upsert commits the island and guest ownership together. The server refuses unsupported newer schema versions and rejects saved worlds with more dragons than the configured capacity or incompatible AI population settings. Use a separate database when switching between competitive and human-only modes. Milestone 5 records a terrain revision in the checkpoint. When opening an older island, the server keeps guest progress, relocates affected live dragons to nearby legal ground where available, aligns carcasses to the new terrain, and seeds the added habitats. Recent roars and tracks expire across restarts.

## Back up and restore

1. Stop the local server cleanly. Once SQLite has closed its write-ahead log, copy `data/island.sqlite` to a separate file. Keep the original and the backup separate.
2. Set `DRAGON_DB` to the copy and start the authority with the same population settings. Open the same browser profile and confirm that the right dragon and records are available before replacing a working database.
3. Keep the browser profile that holds the guest cookie. The database backup by itself cannot recreate a missing credential.

A browser restart and a server restart using the same SQLite data are covered by the continuity browser test. Unit tests also reload the same saved mass, resources, carcasses, health, records and cosmetics.
