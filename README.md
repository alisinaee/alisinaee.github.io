# Résumé site

Rows of moving text at 45°, with real refracting glass on top. The rows are the menu too: tap **Menu**, pick a row, and it flips into that section. Everything on the page comes from one file, `data/content.json`, and can be edited in the browser.

## Run it

```bash
npm install
npm run dev
```

| Address | What it is |
| --- | --- |
| http://localhost:5173 | the site |
| http://localhost:5173/admin | the admin panel, with the playground |
| http://localhost:5173/lab | the playground by itself, without a password |

`/lab` exists only while you work on your own computer. It is not part of the published site.

## Playground

Open **Playground** in the admin panel. It has a slider for every part of the glass, the rows and the text, next to a large preview of your site. You can click through the preview, and pull its boxes and buttons. **Save** puts the look on the site. This works on the published site too.

| Button | What it does |
| --- | --- |
| **Saved** | brings back what your site uses now |
| **Default**, **iOS regular** and the others | change only the glass; your rows and boxes stay |
| **Keep this one** | keeps a look for later, on all your devices |
| **Hold to compare** | shows the saved look while you hold it |
| **Copy values** | copies all settings as text |

## Edit the content

Choose the admin password once, in the terminal:

```bash
npm run password
```

Then sign in at `/admin`. The same command sets a new password if you lose the old one. Without a password, the server also prints a one-time setup link when it starts.

Every save keeps a backup; the last 20 are in `data/backups`.

## Put it online

**With Node** (20 or newer), so the admin panel works online:

```bash
npm run build
npm start
```

It needs no packages at run time, only `dist/`, `server/`, `src/shared/`, `data/` and `package.json`.

| Setting | Meaning |
| --- | --- |
| `PORT` | port, 3000 if not set |
| `HOST` | address to listen on, `0.0.0.0` if not set |
| `DATA_DIR` | folder with `content.json` and `media/`, `data/` if not set. Keep it on a disk that survives a new release |
| `ADMIN_PASSWORD` | first admin password, used only when none is set yet |
| `TRUST_PROXY` | set it to `1` behind a proxy that adds HTTPS, such as nginx or Caddy |

Use HTTPS online, or the admin password travels unprotected.

**On GitHub Pages**, with the admin panel working online and no server:

This repository includes `.github/workflows/deploy.yml`, so both the site and the admin panel run on GitHub Pages.

1. Use a public repository named `<your name>.github.io` with the branch `main`.
2. In GitHub, open **Settings → Pages** and set the source to **GitHub Actions**.
3. Push to `main`. The workflow runs the tests, builds the site, exports it (including `/admin`) and deploys it automatically.

To edit the site online, open `/admin` and sign in with your username and password. In browser mode, changes save in your browser so you can edit and preview everything right away. To publish changes live to everyone, open **Account** in the panel and connect a fine-grained GitHub personal access token for that one repository with **Contents: Read and write** (there is a prepared link there). Each **Save** then makes one commit to `main` and updates the live site in about a minute. Kept looks are saved to `data/looks.json` with `[skip ci]`, so they do not trigger a rebuild.

**As plain files**, for other static hosts:

```bash
npm run build
npm run export
```

This writes the whole site to `out/`. It must sit at the root of its domain. Without `GITHUB_REPOSITORY` set, the admin panel is not part of `out/`: edit on your computer, then export again.

## Where things are

| Folder | Contents |
| --- | --- |
| `data/` | the content, pictures and résumé |
| `src/shared/` | templates, settings and the rules for the content, used by the server and the browser |
| `src/site/` | the site; `gl/` draws the rows and the glass |
| `src/admin/` | the admin panel |
| `src/playground/` | the playground, used by the admin panel and by `src/lab/` |
| `server/` | the server, the password and export commands, and the tests |

`npm test` runs the tests. `npm run build` also checks the types.

## Fonts

All fonts are free under the SIL Open Font License. Names and authors are in `public/fonts/OFL.txt`.
