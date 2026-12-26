# Casebook

Scan pages of a Murdoku book with your phone and solve them there. Everything runs in the browser: no server, no account, no build step. Photos and progress stay on the device.

## Host it on GitHub Pages

Push the repository, then in **Settings → Pages** choose *Deploy from a branch*, `main`, `/ (root)`. All paths are relative, so a project page such as `user.github.io/murdoku/` works. The camera needs HTTPS, which Pages provides.

`.gitignore` keeps photos out of the repository, because the book is copyrighted.

## Run it locally

    python3 -m http.server 8765

Then open http://localhost:8765. A phone on the same network can load it over plain HTTP, but browsers only allow the live camera on HTTPS or localhost.

## How scanning works

`js/detect.js` finds the illustrated scene and the small plan below it, works out the grid size, straightens perspective and page curl, then reads the plan: outline, walls, blocked squares and seats. It is plain JavaScript running in a worker.

## Tests

    node test/rules.mjs
    node test/golden.mjs

`golden.mjs` needs ImageMagick and book photos in the project root; it compares each reading with `test/golden.json`. Neither is in the repository: add your own photos, run `node test/golden.mjs --update`, and check the printed readings by eye.
