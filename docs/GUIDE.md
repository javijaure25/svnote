# SVNote user guide

SVNote is a lab notebook for organic chemistry. This guide is for someone opening it for the first
time. To install it, see [INSTALL.md](INSTALL.md). Versión en español: [GUIA.md](GUIA.md).

> Screenshots will go where it says **[Screenshot: …]**.

---

## 1. Open SVNote

- Double-click **`SVNote.exe`** (the black «SVN» icon), inside the `SVNote` folder (on the USB drive
  or on the computer). It is the only icon you need. It works even if the drive gets another letter
  (E:, F:…).
- If your company antivirus blocks `SVNote.exe`, open **`app\SVNote.bat`** instead: it does the
  same, but a black window shows for a moment.
- Your browser opens with SVNote. If it was already open, it only opens another tab.
- If SVNote runs on the lab server, there is nothing to open: type the address you were given in
  your browser, for example `http://lab-computer:3001`.

**[Screenshot: SVNote folder with the SVNote.exe icon]**

## 2. Create the lab and invite people

1. The first time, SVNote asks you to create the **administrator** account: your name, your email
   and a password. The lab is created with that account.
2. To invite someone: user menu (your initial, top right) → **Administration** → **Users** →
   **Invite**.
3. Type their email, then choose their role and language:
   - **Admin:** everything, plus inviting and managing people.
   - **Member:** creates and edits their own reactions; sees and comments on everyone's.
   - **Guest:** can only see and comment.
4. Click **Open my email program**: your email opens with the message and the link already
   written. You can also **Copy link** and send it any way you like.
5. The link works once and expires after 7 days. The new person chooses their name and password.

**[Screenshot: Administration → Users → Invite]**

## 3. Create a folder and a reaction

- In the sidebar, **New folder** creates a folder (a project). Give it a name.
- Inside the folder, **New reaction** creates a reaction page. Type its title at the top.
- Folders can go inside folders, and you can drag pages to reorder them.
- Each reaction gets a **batch** number with your prefix, for example `AL-012`. It never repeats.

**[Screenshot: sidebar with a folder and a reaction]**

## 4. Draw the structure in Ketcher

1. In the reaction, click **Edit structure (Ketcher)**.
2. Draw the reactants, the arrow and the products. You can also paste a SMILES or open a .mol file.
3. When you close Ketcher, the scheme stays on the page. Click any molecule to see its tabs
   (characterization, NMR…).

**[Screenshot: Ketcher with a reaction drawn]**

## 5. Record reagents and amounts

- In the **Reaction data** tab, each molecule of the drawing has its row. Add the missing ones
  (catalyst, base, solvent…).
- For each row, enter:
  - the name and the molecular weight;
  - the amount and its unit (mg, g, mL, µL or mmol);
  - its role (reagent, catalyst, solvent, product…).
- Mark the **limiting reagent**: SVNote calculates mmol and equivalents.
- For the product, enter the **obtained** amount: SVNote calculates the yield.
- Temperature, time and other conditions go under **Conditions**.

**[Screenshot: reagent table with the limiting reagent marked]**

## 6. Add runs with their batch

- Each time you run the reaction again, create a new **run** with **Repeat reaction (new run)**.
  It copies the table and gives it a **new batch number**.
- Change what changed (amounts, solvent, temperature) and the obtained amount.
- Runs can be compared: what changes is highlighted, and the best yield gets a ★.
- When a run is finished, you can **Close and sign** it: after that, nobody can change it.

**[Screenshot: list of runs with their batch numbers]**

## 7. Paste the characterization

- Click the product in the scheme and open the **Characterization** tab.
- Fill in Rf, melting point, [α]D, appearance…
- For HRMS, choose the ion: SVNote calculates the formula and the mass. You enter the mass found.
- In the **NMR** tab, paste the chemical shifts exactly as they appear in your report.

**[Screenshot: Characterization tab with HRMS]**

## 8. Upload files and open them with your usual program

- Upload the file, or the whole folder, that the instrument gives you. Use the tab of each
  technique (NMR, IR, HPLC, MS…) or **Attachments and spectra**.
- SVNote recognizes the type and keeps the file with the reaction.
- **Open with…** opens it in the program you always use (MestReNova, TopSpin…). If you change it
  and save, SVNote keeps the new version.

**[Screenshot: attached file with the Open with… button]**

## 9. Search by name and by structure

- **Ctrl+K** opens quick search: pages, actions and molecules.
- The **Molecule finder** searches the whole lab:
  - by name or formula (case and accents do not matter);
  - by structure: draw it and choose **Substructure**, **Exact structure** or **Similarity**.
- **Inventory → Synthesized compounds** lists every product with the same search. Each one shows
  its batch, formula, molecular weight, author and reaction.

**[Screenshot: Molecule finder with a substructure search]**

## 10. See other people's reactions

- In the sidebar, the **Lab** section shows each person and their reactions.
- You can see other people's pages in full, but not change them. You can **comment** on them.
- **Use as base** copies someone else's reaction into your own pages, as a starting point.

**[Screenshot: Lab section of the sidebar]**

## 11. Close the program properly

- User menu (top right) → **Close SVNote**.
- SVNote saves what is pending, waits until everything is written, and shuts down. At the end you
  will see "You can close this tab".
- If someone else in the lab has it open, SVNote warns you first.
- If you just close the browser, the USB version shuts itself down after 5 minutes. Wait that long
  before unplugging the drive, or use **Close SVNote**.

**[Screenshot: Close SVNote confirmation]**

---

## Your data

- Everything is saved in the `datos` folder, as JSON files. There is no database and no external
  service.
- To back up:
  - **Preferences → Make a backup**;
  - or copy the whole `datos` folder while SVNote is closed.
- **Close SVNote** (user menu) also makes a backup in `copias` every time. The last 10 are kept;
  the ones you make with **Make a backup** are never deleted. If a backup fails, the reason is
  written to `errores-copias.txt`, next to the `copias` folder.
