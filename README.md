# Unofficial MLE S20 playoff odds

A website that counts every possible finish to Minor League Esports Season 20. Every two hours it checks MLE's public results, recounts any bracket that changed, and publishes the site. This is a fan project and is not run by MLE.

Playoff spots and tiebreakers follow MLE rulebook sections 1.7 to 1.9.

## Set it up once

1. Create a new **public** repository on GitHub. Leave "Add a README" off.
2. In the empty repository, choose **uploading an existing file**. Drag in everything from this folder (`site`, `update`, `README.md` and `.github`), then press **Commit changes**.
   - `.github` is hidden on a Mac. Press Command + Shift + Period in Finder to see it.
   - If it still doesn't upload, choose **Add file > Create new file**, name it `.github/workflows/update.yml`, and paste in the contents of that file.
3. Go to **Settings > Pages** and set **Source** to **GitHub Actions**.
4. Go to **Actions > Update odds and publish site > Run workflow**. When it turns green, your site is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

The branch must be called `main`. A run from before step 3 will show as failed. That is expected.

## Make changes later

Edit a file on GitHub (pencil icon) and commit. The site republishes by itself in a minute or two.

| To change | Edit |
|---|---|
| Wording, colors, layout | `site/index.html` |
| A score the MLE site has wrong or missing | `update/corrections.json` |
| Tiebreakers or who qualifies | `site/engine.js`, then run the workflow with "Recount every bracket" ticked |
| The "Depends" drop-down | `site/routes.js` |
| How often it checks | the `cron` line in `.github/workflows/update.yml` |

Don't edit `site/data`. The job writes those files.

### Correcting a score

Add an entry to `update/corrections.json`. The score is in the same order as the teams, and there is a comma between entries:

```json
{ "league": "Academy League", "mode": "Doubles", "match": 5, "teams": ["Spartans", "Outlaws"], "score": [3, 2] }
```

A correction always wins over the MLE site, so remove it if it turns out to be wrong.

## If a run fails

The site keeps showing the last good results. The job stops on purpose if the MLE files are missing, change format, or suddenly lose many results. Open the failed run under **Actions** to read why.
