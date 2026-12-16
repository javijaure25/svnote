# SVNote data folder

SVNote keeps the whole notebook here. They are plain text (JSON) files: you can copy them and open them with any editor.

This page explains what the data folder looks like inside. The folder name is kept in Spanish (`datos`) so that existing installations keep working. Which folder is used is set by `config.json` (field `datos`); the portable version always uses `SVNote\datos`.

**Before changing anything by hand: stop SVNote.** If it is running, it does not see your changes and may write over them.

## Tree

```
datos/
├── _sesiones.json                   ← who is signed in
├── usuarios.json                    ← users, hashed passwords, roles and profile
├── laboratorio.json                 ← lab name and "already done" marks
├── catalogo.json                    ← catalogue of reagents used
├── compounds.json                   ← data stored per compound
├── programas.json                   ← programs for "Open with…"
├── paginas/
│   └── <id>.svnote.json             ← one page: a folder or a reaction
├── historial/
│   └── <id>.jsonl                   ← change history of that page
├── adjuntos/
│   ├── <page id>/<file>             ← files uploaded to the tabs
│   └── inventario/<id>/<file>       ← safety data sheets of the inventory
└── abiertos/
    └── <id>/                        ← temporary copy of an attachment opened with another program
        ├── .svnote-abierto.json
        └── …                        ← the file, or the .zip already extracted
```

These may also appear:

```
├── comentarios/<page id>.json       ← comments on each page
├── inventario.json                  ← inventory containers
├── ubicaciones.json                 ← tree of locations (Lab > Fridge > Shelf)
└── invitaciones.json                ← pending invitations
```

Backups go to another folder, outside this one: the one set in `config.json` as `copias` (in the portable version, `SVNote\copias`).

## What each item is

"Written by" says which part creates or changes the file. **App** = what you do on screen (the server saves it). **Server** = done by the server on its own. **You** = only if you edit it by hand.

| Item | What it is and what it is for | Written by | Can it be deleted without losing anything? |
|---|---|---|---|
| `_sesiones.json` | Open sessions: which browser signed in, with which user, and until when. Backups do not include it. | Server, on sign-in and sign-out | **Yes.** You only have to sign in again. |
| `usuarios.json` | Users: email, role (admin, member, guest), hashed password and profile (name, batch prefix, language…). | App (invitations, Settings, Admin) | **No.** The accounts are lost. |
| `laboratorio.json` | Lab name and marks for things that are done only once. For example, `demo_convertida` records who already got the example project. | Server | **No.** If deleted, the example would be created again. |
| `catalogo.json` | Reagents used at least once, to fill in MW, CAS and density automatically. | App, when reagents are used | Almost: only the autocomplete is lost. |
| `compounds.json` | Data stored per compound (not per page): NMR, IR, characterization… Two reactions with the same product share them. | App | **No.** |
| `programas.json` | Programs on this computer for "Open with…" (Mnova, TopSpin…) and which one is used for each file type. | Server and App (Settings) | Yes, but the programs have to be chosen again. |
| `paginas/` | One page per file, folders included. The tree comes from the `parent_id` field of each page. A page with a date in `deleted_at` is in the Trash. | App | **No.** It is the notebook. |
| `historial/` | One file per page with its change history (for "View history" and restoring versions). | Server, on save | The pages are not lost, but their history is. |
| `adjuntos/` | Files uploaded to the tabs (spectra, photos, PDF, NMR .zip), one folder per page. | App, on upload | **No.** |
| `abiertos/` | Copies used to open an attachment with another program. The original in `adjuntos/` is never touched. They are deleted after 7 days. Backups do not include them. | Server | Yes, **unless** you changed something in Mnova and have not saved it in SVNote yet. |

## The odd Bruker names: do not touch

Inside `adjuntos/` (in the NMR `.zip` files) and `abiertos/` there are folders and files with odd names. For example:

```
<sample>/
└── 1/                    ← experiment number
    ├── fid               ← original measured signal
    ├── acqu, acqus       ← acquisition parameters
    ├── pulseprogram…, uxnmr.par, shimvalues, …
    └── pdata/
        └── 1/            ← processing number
            ├── 1r, 1i    ← processed spectrum (real and imaginary part)
            ├── proc, procs
            └── peaks, intrng, title, …
```

This is the **Bruker** format. **They cannot be renamed or reorganized.** Mnova and TopSpin look for these files with that exact name and in that place. If you change a single one, the spectrum no longer opens.

The same goes for the names in `paginas/` and `historial/`: the name is the page `id`. If you rename it, the page is lost or misplaced.

## Damaged files

- If a main file (`usuarios.json`, `laboratorio.json`, `catalogo.json`, `compounds.json`, `inventario.json`, `ubicaciones.json`, `invitaciones.json`, `programas.json`) or `config.json` exists but cannot be read, SVNote does not start. Nothing is changed, and the message says which file it is, where it is and which backup to restore it from. A file that is simply missing is created as usual.
- A page that cannot be read does not stop SVNote. It is never written over; it shows up marked in the tree, cannot be edited, and a notice on sign-in says where its good copy is.
- Comments or history files that cannot be read are ignored, reported in the log and never written over.

## Other things

- Files are first saved as `file.tmp` and then renamed. That way, if the power goes off, the previous file is left whole. A stray `.tmp` file can be deleted with SVNote stopped.
