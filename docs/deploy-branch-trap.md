# The deploy that said "complete" and shipped nothing

On 8 December 2026 the source moved into a git repository. The next `wrangler pages deploy` printed
`Deployment complete!` and a fresh URL, and production kept serving the previous build. Nothing in the
command failed.

The cause: wrangler reads the current git branch and treats a branch other than the project's production
branch as a *preview*. Before the repo existed there was no branch, so every deploy went to production.
The repository had been created with git's default branch name `master`, so from then on every deploy
landed on a preview alias while the output still looked like a release.

It was caught by reading the served bytes, not by the deploy output:

    curl -s https://aethon-eon.pages.dev/eon.js | grep -c sessLoad
    0          # production did not have the new code
    curl -s https://ai-preview.aethon-eon.pages.dev/eon.js | grep -c sessLoad
    2          # the preview did

The fix is that the local branch is named `main`, which is the project's production branch, so a plain
deploy is a production deploy again.

The rule: a deploy is not done when wrangler prints a URL. It is done when a string that only exists in
the new build is readable from the production host. `Deployment complete` and a hash URL prove a bundle
was uploaded, not that it is the one people get.
