# Casebook

Scan the murder mystery grid puzzles in your book with your phone and solve them there.

**Open it:** https://vinczedani.github.io/casebook/ Everything runs in the browser: no server, no account, no build step. Photos and progress stay on the device.

## Disclaimer

This is a free, unofficial, fan-made tool for personal, non-commercial use with a book you own.

- It is not affiliated with, endorsed by or sponsored by the author or publishers of Murdoku. "Murdoku" is used only to say which books the tool works with, and all rights in the name, puzzles and artwork belong to their owners.
- It contains no puzzles, solutions, clues or artwork from the books, and it does not create new ones.
- Scans stay on your own device. Please do not publish or share scans of the book, including backup files, which contain them.
- If you enjoy the puzzles, buy the books: this tool is no use without them.
- It is provided as is, without warranty.

If you hold rights in Murdoku and have a concern, please open an issue.

## Host it on GitHub Pages

Push the repository, then in **Settings → Pages** choose *Deploy from a branch*, `main`, `/ (root)`. All paths are relative, so a project page such as `user.github.io/casebook/` works. The camera needs HTTPS, which Pages provides.

`.gitignore` keeps photos out of the repository, because the book is copyrighted.

## Run it locally

    python3 -m http.server 8765

Then open http://localhost:8765. A phone on the same network can load it over plain HTTP, but browsers only allow the live camera on HTTPS or localhost.

## How scanning works

`js/detect.js` finds the illustrated scene and the small plan below it, works out the grid size, straightens perspective and page curl, then reads the plan: outline, walls, blocked squares and seats. It is plain JavaScript running in a worker.

## Languages

English and Hungarian, in `js/i18n.js`. The English text is the key. The choice is made on first start and kept in localStorage.

## Tests

    node test/rules.mjs
    node test/i18n.mjs
    node test/golden.mjs

`golden.mjs` needs ImageMagick and book photos in the project root; it compares each reading with `test/golden.json`. Neither is in the repository: add your own photos, run `node test/golden.mjs --update`, and check the printed readings by eye.
