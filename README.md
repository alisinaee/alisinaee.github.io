# Résumé site

Rows of moving text, with real refracting glass on top. The rows are the menu too: tap **Menu**, pick a row, and it flips into that section. The switch **Simple** turns it all into a quiet page without motion, and back again, and **PDF** downloads it on A4 paper. All three come from one file, `data/content.json`, and can be edited in the browser.

## Run it

```bash
npm install
npm run dev
```

| Address | What it is |
| --- | --- |
| http://localhost:5173 | the site |
| http://localhost:5173/simple/ | the simple mode, light or dark |
| http://localhost:5173/Ali-Sinaee-Resume.pdf | the PDF, made anew each time |
| http://localhost:5173/admin | the admin panel, with the playground |
| http://localhost:5173/lab | the playground by itself, without a password |

`/lab` exists only while you work on your own computer. It is not part of the published site.

## Playground

Open **Playground** in the admin panel. It has the settings on the left and a large preview of your site on the right. You can click through the preview, and pull its boxes and buttons. **Save** puts the look on the site. This works on the published site too.

| Part | What you can set |
| --- | --- |
| **Glass** | warp, edge, rainbow, light, blur and colour |
| **Boxes** | width and height in % of the screen, for computers and phones |
| **Text** | fonts, sizes, boldness and opacity, separately for your name, the titles in the boxes, the text, the small text and the words in Skills |
| **Rows** | big rows, small rows and menu rows, each with its own font. The menu has its own black and white, and you set how big the row under the pointer gets |
| **Motion** | how boxes and text come in, how rows change and run |
| **Simple** | colours, fonts, size and width of the simple page |
| **PDF** | your data or your own file, fonts, size, margins and photo |

| Button | What it does |
| --- | --- |
| **Saved** | brings back what your site uses now, for this part only |
| the names next to it | ready looks, for this part only |
| **Random** | makes up one look and keeps it |
| **Dynamic**, under Motion | your site picks a new motion each time |
| **Keep this one** | keeps all settings together as a look for later, on all your devices |
| **Compare** | shows the saved look while you hold it |
| **Play again** | plays the motion once more. It is also what visitors see when they open the site |
| **Show it**, under Rows | lets the rows of the menu get big, one after the other |
| **Copy values** | copies all settings as text |

## The PDF

It is made from your data by Chrome, Edge or Chromium, whichever is installed. `CHROME_PATH` names another one. GitHub has Chrome, so there it needs nothing. Without a browser the site gives the file that you uploaded under **Profile**.

The same browser takes `share.jpg` every time the site is published: a wide picture of the first page, in the look that you saved. LinkedIn, WhatsApp, Telegram and others show it with a link to your site. Without a browser they show the photo.

## Edit the content

Choose the admin password once, in the terminal:

```bash
npm run password
```

Then sign in at `/admin`. The same command sets a new password if you lose the old one. Without a password, the server also prints a one-time setup link when it starts.

Every save keeps a backup; the last 20 are in `data/backups`.

### Links make themselves

You never set these by hand. They follow from the content:

| What | Where it leads |
| --- | --- |
| a store and its number of installs | your apps in that store, or the page of the app |
| a skill | the work you used it in. A package leads to its page on pub.dev |
| the name of an app or project, in any text | its page |
| a place | the map |
| a text on the moving rows | the same place as in the boxes. The row waits while the mouse is on it |

A skill finds its work through **Made with**: use the same word there as under **Skills**.

### Downloads of a package

Write the name of a package from pub.dev into its project, under **Package on pub.dev**. Its row and its page then show how often it was downloaded in the last 30 days. The browser of each visitor asks pub.dev for the newest number. Where pub.dev cannot be reached, the number of the last build stays, and the site is built once a day.

## See who visits

Open **Visitors** in the admin panel. It shows how many people came each day, which pages they opened, what they clicked, and where they came from. [GoatCounter](https://www.goatcounter.com) counts them. It is free and uses no cookies.

1. Make an account there. Its account name is the name of your counter. Write it into the panel.
2. In the settings there, tick **Allow adding visitor counts on your website**.

That is all. The site asks GoatCounter while it is built, on GitHub Pages every three hours, and brings the numbers along for the panel. So they show up in every browser, also in one that blocks counters. Everybody can read how many people opened a page then, but not who they are.

For live numbers, countries, devices and where people come from, make a token there that may only read statistics, and put it into the panel. On GitHub Pages the token goes online too, locked with your password for the panel, so every browser where you sign in is connected by itself. That is no strong lock, so the token must not be able to do more than read statistics. On your own server it stays in your browser.

Without a name the site counts nothing. Your own visits, previews and copies of the site on your computer are never counted. To see if one company opened your site, send them a link like `https://your-site/?ref=acme`.

**Search** in the panel has the way to Google Search Console: what people searched for before they found you.

## Put it online

**With Node** (22.18 or newer), so the admin panel works online:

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
| `CHROME_PATH` | the browser that makes the PDF and the picture for shared links, if it is not in its usual place |

Use HTTPS online, or the admin password travels unprotected.

**On GitHub Pages**, with the admin panel working online and no server:

This repository includes `.github/workflows/deploy.yml`, so both the site and the admin panel run on GitHub Pages.

1. Use a public repository named `<your name>.github.io` with the branch `main`.
2. In GitHub, open **Settings → Pages** and set the source to **GitHub Actions**.
3. Push to `main`. The workflow runs the tests, builds the site, exports it (including `/admin`) and deploys it automatically.

To edit the site online, open `/admin` and sign in with your username and password. In browser mode, changes save in your browser so you can edit and preview everything right away. To publish them for everyone, press **Put it online** next to them. The first time it asks for a fine-grained GitHub personal access token for that one repository with **Contents: Read and write**, with a prepared link to make it. After that each **Save** makes one commit to `main` and updates the live site in about a minute. Kept looks are saved to `data/looks.json` with `[skip ci]`, so they do not trigger a rebuild.

What you save in your browser is safe when the site gets an update. Your changes stay on top of the new version, and changes in the playground that you did not save yet are there again when you come back.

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
| `src/paper/` | the simple mode, and the paper that the PDF is made of |
| `src/admin/` | the admin panel |
| `src/playground/` | the playground, used by the admin panel and by `src/lab/` |
| `server/` | the server, the password and export commands, and the tests |

`npm test` runs the tests. `npm run build` also checks the types.

## Fonts

All fonts are free under the SIL Open Font License. Names and authors are in `public/fonts/OFL.txt`.
