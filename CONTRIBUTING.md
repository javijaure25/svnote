# Contributing to SVNote

Thanks for your interest! SVNote is a personal project, so replies may take a while.

**Issues and pull requests are in English.**

## Set up

You need Node.js 20 or newer.

```bash
npm install
npm start          # data server + app at http://localhost:5173
```

Your local data go to `datos/`, which is never committed.

## Before opening a pull request

```bash
node scripts/test-todo.mjs --rapido   # fast tests (no browser)
node scripts/test-todo.mjs            # all tests (needs Chrome or Edge)
npm run lint                          # must report 0 errors
```

- Tests use temporary data folders: they never touch `datos/`.
- Keep pull requests small and focused, and describe what changes and why.
- Do not add new dependencies or external services without discussing it first in an issue.
- Never commit real lab data, `config.json` or `.env` files.
