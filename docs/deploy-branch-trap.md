# The deploy that said "complete": what was proved and what was not

Corrected on 8 December 2026 after the CORTEX agent tested the same ground.

## What is true

1. **The production alias trails the deployment.** `wrangler pages deploy` finishes, and
   `https://<project>.pages.dev` can serve the previous build for ten to twenty seconds. A check that reads
   the production domain four seconds after the deploy and calls it stale is wrong, and a guard that races
   its own deploy fails good builds. Poll the production host for up to 45 seconds before concluding anything.
2. **"Take a peek over at https://<id>.<project>.pages.dev" is not a preview signal.** Every production
   deploy prints a per-deployment alias URL. A preview is proved by reading the Pages API for the
   deployment's environment and branch, never by the shape of the URL wrangler prints.
3. **The branch rule stands.** `wrangler pages deploy` deploys the branch it sees, and a branch that is not
   the project's production branch lands on a preview alias while still printing `Deployment complete!`.
   This is why the local branch is named `main` here, matching the project.

## What was not proved

On this product the first post-git deploy was read as "production kept the old build" from a curl taken about
four seconds after the deploy finished. That observation is equally explained by the propagation delay above,
so it does **not** prove the deploy landed on a preview. What is proved is that the next deploy was read as
correct, and that the served bytes are the only thing worth trusting either way.

## The rule that survives all of it

A deploy is done when a string that only exists in the new build is readable from the production host, and
that read is retried for up to 45 seconds. `Deployment complete` and any URL wrangler prints prove a bundle
was uploaded, not that it is the one people get.
