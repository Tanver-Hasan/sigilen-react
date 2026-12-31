# React SDK release checks

Status: alpha. The published alpha.1 has only the root export. The organization administration entry is source-only until a new GitHub release includes it.

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:package`. Build the SDK **before** installing the samples: npm takes a snapshot of the local package. Test the adapter with React 18 and 19 and the samples with React 19. Verify your application's callback route, hydration and issuer permissions separately.

Before tagging, synchronize the version, lockfile, changelog, README and wiki, including the source-only notice. Release requires matching `CONTRACT.md`, Node 22/24/26 checks and clean consumer imports of both entries using the pinned browser peer. The workflow publishes the tested Node 22/React 19 archive with `SHA256SUMS` and compares the public download. Do not replace an existing release.
