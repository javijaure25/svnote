# SVNote

Electronic lab notebook (ELN) for organic chemistry: reaction schemes with Ketcher, stoichiometry
tables and runs, characterization, spectra, scope tables and reports.

SVNote runs on your own computer. A small Node server stores everything as plain **JSON files in a
`datos/` folder**: there is no database to install and no external service (except optional name
look-ups in PubChem).

## Two ways to use SVNote

| | **USB / external drive (portable)** | **Lab server** |
|---|---|---|
| Who uses it | One person, or one person moving between computers | The whole lab, at the same time, from their own computers |
| What is installed | Nothing: app, Node and data all live on the drive | Nothing with the Windows download; Node.js if you run it from source |
| How you open it | Double-click `SVNote.exe` on the drive | Browser on any lab computer: `http://<server-name-or-IP>:3001` |
| Where the data is | `SVNote\datos` on the drive | `SVNote\datos` (or `datos/`) on the server computer |
| Backups | `SVNote\copias` on the drive, plus a copy of the drive somewhere else | `copias` on the server, plus a regular copy to another disk |
| Updates | Download the new version and replace `app`, `node` and `SVNote.exe` (never `datos`) | The same |
| Closing | User menu → **Close SVNote**, or it closes itself 5 min after the last tab | Stays on; an administrator can close it from the user menu |

**Use the portable version** when you work alone, want your notebook with you, or cannot install
software on the lab computers. **Use the lab server** when several people need to see each other's
reactions, and one computer can stay on during working hours.

Documentation:

- **[docs/INSTALL.md](docs/INSTALL.md)**: installation, step by step (English).
- **[docs/GUIDE.md](docs/GUIDE.md)**: user guide for first-time users (English).
- **[docs/GUIA.md](docs/GUIA.md)**: guía de uso para quien empieza (español).

## Quick start (Windows)

> **The download is for Windows 10 or 11 (64-bit) only.** On Mac or Linux, run SVNote from the source code with Node.js 20 or newer (see [Build from source](#build-from-source-developers)).

1. Download `SVNote-vX.Y.Z-windows-x64-portable.zip` from the [Releases page](https://github.com/javijaure25/svnote/releases/latest).
2. Right-click the zip → **Properties** → tick **Unblock** (if it is there) → **OK**.
3. Right-click it → **Extract All…** and extract it to your drive, for example `E:\`.
4. Open the new `SVNote` folder and double-click **`SVNote.exe`**.
5. The first time, create your lab and your administrator account.

For a lab server, Mac or Linux, updates, or if Windows or an antivirus blocks `SVNote.exe`, see
[docs/INSTALL.md](docs/INSTALL.md).

## Build from source (developers)

Portable package (Windows): `npm install`, then `npm run empaquetar` (creates `portable/SVNote/`).

Run from source (any OS with Node.js 20 or newer):

```bash
npm install
npm run build
npm run server              # http://localhost:3001 (this computer only)
npm run server -- --host 0.0.0.0   # also from other computers in the lab network
```

- Development: `npm run dev` + `npm run server`.
- Tests: `node scripts/test-todo.mjs` (`--rapido` skips the browser tests).

## Your data

- Everything is in `datos/`: one JSON file per page (`datos/paginas/*.svnote.json`), plus users,
  inventory, compounds and attached files. The format is described in [docs/data-format.md](docs/data-format.md).
- Every write is atomic (written to a `.tmp` file, then renamed), so a page is never left half saved.
- To back up, copy the whole `datos` folder while SVNote is closed, or use
  **Preferences → Make a backup** while it is open.

## Feedback and suggestions

- **Bugs and ideas:** open an [issue](../../issues). There are templates for bug reports and
  feature requests.
- **Questions:** use [Discussions](../../discussions).
- Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

SVNote is a personal project: replies may take a while.

## License

GNU AGPL v3 (or later): see [LICENSE](LICENSE). If you modify SVNote and offer it on a server that other people use over a network, you must also offer them the source code of your version. Third-party dependencies are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
