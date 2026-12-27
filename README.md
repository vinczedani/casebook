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

## Development

There is no build step and the app has no dependencies: the files here are what the phone runs.

    npm start         # http://localhost:8765, always serving the files as they are
    npm test          # rules, moves, page reading, backups, translations
    npm run test:e2e  # whole games in a browser; run `npm ci` once first
    npm run stamp     # after changing the app: lets phones notice it, and copies the version from package.json

GitHub Actions runs the tests on every push to `main` and every pull request, in Chromium and in WebKit, the engine of iPhones. A push to `main` is published only if they all pass.

A phone on the same network can open the development server, but browsers only allow the live camera on HTTPS or localhost.

### Where things are

| Files in `js/` | What they do |
| --- | --- |
| `app`, `offline` | The case list, menu, backups and start-up; switching to a new version |
| `scan`, `camera`, `corners`, `review` | From photo to case, one file per screen |
| `reader`, `worker`, `grid`, `plan`, `image` | Find the scene and the small plan, straighten them, read outline, walls, blocked squares and seats |
| `play`, `picker`, `clues`, `people`, `board`, `accuse`, `session` | The game screen and its parts; `session` saves the case and runs the clock |
| `game`, `rules` | Every move, undo, and the rules of the puzzle. No DOM, so easy to test |
| `store`, `backup`, `settings` | What is kept on the device |
| `i18n` | English and Hungarian. The English text is the key |

### Checking against real pages

The book is copyrighted, so its photos are not in the repository, and `.gitignore` keeps them out. The tests draw a made-up page instead. To check real pages, put your photos in the project root (this needs ImageMagick), run `npm run test:photos -- --update` once, compare the printed readings with the book, and from then on `npm run test:photos`.

### Releasing

A push to `main` goes live once its tests pass (in a fork, set **Settings → Pages → Source** to *GitHub Actions*). Change the version in `package.json` (the only place it is set), run `npm run stamp`, push, and tag the commit. Installed apps download a new version whole in the background and switch to it on the case list, never during a game.
