# Installing SVNote

SVNote can be used in two ways. Both use the same program and the same data format. You can start
with one and move to the other later: you only move the `datos` folder.

> **The download is for Windows 10 or 11 (64-bit) only.** On Mac or Linux, run SVNote from the source code with Node.js 20 or newer: see
> [option B of the lab server](#install-it-on-the-server-computer) (for one person, run `npm run server`
> without `-- --host 0.0.0.0`).

1. **[USB / external drive (portable)](#1-usb--external-drive-portable)**: for one person.
2. **[Lab server](#2-lab-server)**: for the whole lab.

| | Portable (USB) | Lab server |
|---|---|---|
| Users | One at a time, on the computer where the drive is plugged in | Everyone in the lab, at the same time |
| Runs on | Windows 10 or 11 (64-bit) | Windows (same download), or any system with Node.js 20+ (from source) |
| Installed on the computer | Nothing | Nothing with the Windows download; Node.js if you run it from source |
| Backups | `SVNote\copias` on the drive, plus your own copy of the drive | `copias` on the server, plus a copy to another disk |
| Updates | Download the new version and replace two folders and one file | The same |

You also need a recent web browser: SVNote is tested with Chrome and Edge.

In both cases the data are **plain JSON files in the `datos` folder**. There is no database and no
external service. The only optional outside connection is PubChem, to look up compound names.

All downloads are on the **[Releases page](https://github.com/javijaure25/svnote/releases/latest)**.

---

## 1. USB / external drive (portable)

Everything lives on the drive: the app, Node (`node.exe`) and your data. Nothing is installed on the
computer, and nothing is left behind on it. Use it if you work alone, move between computers, or
cannot install software.

### Install it

1. On the **[Releases page](https://github.com/javijaure25/svnote/releases/latest)**, download
   `SVNote-vX.Y.Z-windows-x64-portable.zip`. X.Y.Z is the version number, for example 0.1.0.
2. Right-click the zip → **Properties**. If there is an **Unblock** box at the bottom, tick it and
   click **OK**. Windows marks files that come from the Internet; this removes the mark, so Windows
   does not warn you about every file.
3. Right-click the zip → **Extract All…**. As the destination, type the drive itself, for example
   `E:\`, and click **Extract**. You now have the folder `E:\SVNote`.
   - If you leave the destination Windows suggests (it ends in `SVNote-vX.Y.Z-windows-x64-portable`),
     SVNote also works, but it is one folder deeper and harder to find.
4. Open `E:\SVNote` and double-click **`SVNote.exe`**. Your browser opens with SVNote.
5. The first time, SVNote asks for the name of your lab, your name, your email and a password. You
   become the lab's administrator.

If Windows shows **"Windows protected your PC"**, click **More info** → **Run anyway**. It appears
because `SVNote.exe` is not signed by a company. Step 2 (Unblock) usually prevents it.

### What is on the drive

```
E:\SVNote\
  SVNote.exe   ← the only thing you click (SVNote icon, no console window)
  app\         the program (replaced on every update); also SVNote.bat, the alternative
  node\        node.exe (replaced on every update)
  datos\       YOUR DATA (never touched by updates)
  copias\      backups (never touched by updates; created the first time a backup is made)
```

### Use it

- **Open:** double-click `E:\SVNote\SVNote.exe`. The browser opens with SVNote. If SVNote is already
  running, it only opens a new tab: it never starts a second copy.
- **Close:** user menu (top right) → **Close SVNote**. It saves everything, makes a backup, and
  shuts down. Then you can close the tab and unplug the drive.
- If you just close the browser, SVNote shuts itself down cleanly **5 minutes** after the last tab
  was closed. Wait those minutes before unplugging the drive, or use **Close SVNote**.
- There is no black window. If SVNote does not start, a small window shows the error. The full log
  is in `app\registro.txt`.
- **If an antivirus blocks `SVNote.exe`** (some company antivirus programs block unsigned `.exe`
  files): open `E:\SVNote\app\SVNote.bat` instead. It does exactly the same; you only see a black
  window for a moment.
- `SVNote.exe` finds the `app` and `node` folders next to it, so it works whatever letter the drive
  gets (E:, F:…). Do not make a Windows shortcut (.lnk) to it: a shortcut remembers the drive letter.

### Update it

Your data are never inside the download, so an update does not touch them.

1. Download the new zip from the
   **[Releases page](https://github.com/javijaure25/svnote/releases/latest)**, unblock it (step 2
   above) and extract it **somewhere else**, for example to your Desktop. You get a new `SVNote`
   folder.
2. Close SVNote on the drive: user menu → **Close SVNote**.
3. To be safe, copy the `datos` folder of the drive (`E:\SVNote\datos`) to another disk.
4. From the new `SVNote` folder, copy **`app`**, **`node`** and **`SVNote.exe`** into `E:\SVNote`.
   When Windows asks, choose **Replace the files in the destination**.
   Do **not** copy the new `datos` folder: it is empty.
5. Double-click `E:\SVNote\SVNote.exe`. All your pages are still there.

Never delete or replace `datos` or `copias`.

### Back it up

- Inside the app: **Preferences → Make a backup** copies `datos` to `copias`.
- Every time you use **Close SVNote** (user menu), SVNote makes a backup in `copias` first. The
  last 10 of these are kept; backups made with **Make a backup** are never deleted. If a backup
  fails, the reason is added to `E:\SVNote\errores-copias.txt` (it is never emptied).
- `copias` is on the same drive. If you lose the drive, you lose both. Copy the whole `E:\SVNote\datos`
  folder to another disk regularly, with SVNote closed.

### Build it yourself (developers)

You only need this if you want to make the package from the source code instead of downloading it.
You need the source code and Node.js 20 or newer, and you type the commands in a terminal.

**Make the package:**

```bash
npm install
npm run empaquetar        # creates portable/SVNote (about 115 MB)
```

Copy the whole `portable\SVNote` folder to the drive, for example to `E:\SVNote`.
`SVNote.exe` is compiled during `npm run empaquetar` with the C# compiler that already comes with
Windows (.NET Framework 4); nothing is installed.

**Update a drive from the source code**, with SVNote **closed** on the drive:

```bash
git pull
npm install
npm run empaquetar
npm run actualizar-usb -- E:
```

`actualizar-usb`:

1. refuses to run if SVNote on the drive is open;
2. copies `datos` to `copias\antes-de-actualizar-<date>` and checks the copy;
3. replaces only `app` and `node`, and puts the new `SVNote.exe` in place. Old launchers that were
   next to it (`SVNote.bat`, `Iniciar SVNote.bat`, `Cerrar SVNote.bat`) are moved to
   `copias\lanzadores-antiguos-<date>`, not deleted.

It never changes `datos` or the existing backups.

---

## 2. Lab server

SVNote runs on one computer that stays on (the "server"). Everyone else opens it in their browser:
nothing is installed on their computers. Everybody sees the whole lab's notebook. Each person can
edit only their own pages.

On Windows, use the same download as the portable version (option A). On Mac or Linux, use option B.

### Install it on the server computer

**Option A: the Windows download (no installation).**

1. Download the zip from the **[Releases page](https://github.com/javijaure25/svnote/releases/latest)**,
   unblock it and extract it to a disk of the server, as in [section 1](#install-it), but on a local
   disk, for example `D:\`. You get `D:\SVNote`.
2. Double-click **`D:\SVNote\app\SVNote (network).bat`**. A window opens, and your browser opens
   SVNote. This variant:
   - accepts connections from other computers;
   - never shuts itself down;
   - keeps the window open with the log. Do not close that window.
3. The first time, Windows may ask whether `node.exe` can use the network: allow it on **private**
   networks only.
4. Continue with [Create the lab and invite people](#create-the-lab-and-invite-people).

To start SVNote automatically when the server computer starts: right-click
`SVNote (network).bat` → **Create shortcut**. Press `Win+R`, type `shell:startup` and press Enter,
then move the shortcut into the folder that opens.

**Option B: from the source code (developers, Mac, Linux).** Install Node.js 20 or newer, download
the source code (on GitHub: **Code → Download ZIP**, or `git clone`), and in a terminal, in that
folder, run:

```bash
npm install
npm run build
npm run server -- --host 0.0.0.0
```

### Port and firewall

- SVNote uses TCP port **3001**. You only need to change it if another program already uses that
  port (SVNote then says so when it starts). To change it on Windows: open **Settings**, search for
  **environment variables**, choose **Edit environment variables for your account**, click
  **New**, and add the name `SVNOTE_PORT` with the new number (for example `3002`). Then start
  SVNote again. With option B you can also use `npm run server -- --host 0.0.0.0 --port 3002`.
- If you did not allow `node.exe` when Windows asked, or nobody can connect, the port can be opened
  by hand. In an **administrator** command prompt, run:

  ```
  netsh advfirewall firewall add rule name="SVNote" dir=in action=allow protocol=TCP localport=3001 profile=private
  ```

  If you changed the port, put the new number instead of 3001 in this command. Ask your IT
  department if you are not sure.
- You do not need to look up the server's address: the invitation links SVNote makes already
  contain it. If you want it anyway, on the server open **Settings → Network & internet**, open your
  connection's properties and look for the **IPv4 address**. Other computers then open
  `http://<that-address>:3001`.
- Use it only inside the lab network. Never expose the port to the Internet.

### Create the lab and invite people

1. On the server computer, open `http://localhost:3001`. The first account you create becomes the
   **administrator**, and the lab is created with it. For safety, this first step only works in a
   browser on the server computer itself. If the server has no screen or desktop (for example a
   Linux server), connect from another computer with an SSH tunnel
   (`ssh -L 3001:localhost:3001 <user>@<server>`) and open `http://localhost:3001` there.
2. Invite people from **Administration → Users → Invite**. Give their email, role and language.
3. SVNote creates a personal link and opens your own email program with the message ready to send
   (**Open my email program**). You can also **Copy link**. SVNote does not send email itself: no mail
   server is needed.
4. The link works once and expires after 7 days. The new person chooses a name and a password.

### Roles

| Role | Can do |
|---|---|
| **Admin** | Everything a member can do, plus invite people, change roles, deactivate accounts (nothing is deleted) and hand their pages to someone else |
| **Member** | Create reactions and projects, and edit their own pages; see and comment on everyone's pages |
| **Guest** | See the lab's pages and comment on them, but not create or change anything |

### Closing and updating

- The lab server stays on. An administrator can stop it from the user menu → **Close SVNote**.
  Before closing, SVNote warns if other people still have it open.
- From another computer, only an administrator can close it. On the server itself, Ctrl+C in its
  window does the same clean shutdown.
- **To update (option A, the Windows download):**
  1. Download the new zip, unblock it and extract it somewhere else, for example to the Desktop.
  2. Close SVNote (user menu → **Close SVNote**).
  3. To be safe, copy `D:\SVNote\datos` to another disk.
  4. From the new `SVNote` folder, copy **`app`**, **`node`** and **`SVNote.exe`** into
     `D:\SVNote` and choose **Replace the files in the destination**. Do not copy the new, empty
     `datos` folder.
  5. Start `SVNote (network).bat` again (or restart the computer, if it starts automatically).
- **To update (option B, from source):** close SVNote, then run `git pull`, `npm install` and
  `npm run build`, and start it again. Developers can also update an option A folder with
  `npm run actualizar-usb -- D:\SVNote` (see [Build it yourself](#build-it-yourself-developers)).
- `datos` is never replaced.

### Where the data are, and backups

- **Option A (Windows download):** data in `D:\SVNote\datos`, backups in `D:\SVNote\copias`.
- **Option B (from source):** data in `datos/` and backups in `datos_copias/`, both in the program
  folder. To keep the data elsewhere, create a `config.json` next to `package.json` with
  `{ "datos": "D:/SVNoteData/datos" }`.
- **Backups:**
  - **Preferences → Make a backup** copies `datos` to the backups folder at any moment.
  - **Close SVNote** (user menu) makes one too, every time; the last 10 are kept.
  - Also copy the whole `datos` folder regularly to **another disk or computer**. For an exact copy,
    do it while SVNote is closed. Restoring is copying that folder back.
- What is in `datos`:
  - `paginas/`: one `.svnote.json` file per page;
  - `adjuntos/`: attached files;
  - `usuarios.json`, `inventario.json`, `compounds.json`… (described in [data-format.md](data-format.md)).

  Every file is written atomically (to a `.tmp` file, then renamed), so a power cut never leaves a
  page half written.

---

## Moving between the two

The `datos` folder is the same in both modes:

1. Close SVNote.
2. Copy `datos` from the drive to the server (or the other way round).
3. Start SVNote.

All users, pages and attachments come with it.
