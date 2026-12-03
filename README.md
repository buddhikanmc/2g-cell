# 2G VMSC Cell Assistant

A static GitHub Pages site that extracts 2G cell data from pasted email bodies and generates text-only VMSC LAIGCI commands from verified records. It only prepares text and never connects to a VMSC.

## Files
- `index.html` — page and UI.
- `js/snow.js` — optional Christmas snow effect with an On/Off button (remove the `<script src="js/snow.js">` line in `index.html` to delete it).
- `css/style.css` — SLT-MOBITEL-style blue/green theme (colours are variables at the top of the file).
- `assets/` — `slt-mobitel-logo.png` (header logo), favicon (`favicon.svg`, `favicon.ico`: "2G" mark in the SLT-MOBITEL icon style), `apple-touch-icon.png`, `icon-512.png`.
- `js/parser.js` — extraction and validation logic.
- `js/templates.js` — approved LAIGCI command format, VMSC/VLR values and BSC-to-BSC PC mapping.
- `tests/parser.test.js` — parser tests.
- `AGENTS.md` — requirements for an AI coding assistant.
- `README.md` — this file.

## Run locally
Open `index.html` in a modern browser. No server or build step is needed. Pasted text is processed in the browser and is not uploaded.

## Run the tests
```
node tests/parser.test.js
```

## How it works
**Section 1 — Data Extraction**
1. Paste one or more complete email bodies into the text area and select *Extract cell data*. Separate body-only emails with a clear line such as `----- EMAIL 2 -----`.
2. Review the table. Every value is editable; *Source → Email n · Line n* highlights the matching line in your pasted text.
3. Fix any red errors. Tick *Reviewed* on rows with amber warnings (for example a CGI mismatch).
4. Tick *I compared every row with the original email*, then select *Confirm verified records*.

Output columns: **LAC** (decimal), **Cell ID** (decimal), **Cell Name** (7 characters), **BSC No** (2 digits). `CELL NAME` and `Cell_Name` both fill Cell Name.

**Section 2 — Command Making**
After confirmation, the page first displays a confirmed-values table showing LAC (decimal and hexadecimal), Cell ID (decimal and hexadecimal), Cell Name, BSC No (decimal) and mapped BSC PC (hexadecimal). It then generates up to 20 commands for each of three independent node sets: VMSC08, VMSC09 and VMSC10. Each node has its own preview, **Copy All** button and `.txt` download. The combined maximum is 60 commands per batch. A command is not generated for a row if its BSC is not in the supplied mapping or a required numeric/name field is invalid.

## Rules in force
- Maximum 20 cell records combined across all pasted emails. If more than 20 are found, confirmation and command generation are blocked. All detected rows remain visible so exact duplicate rows can be removed; if the real batch still exceeds 20, split it into batches of 20 or fewer cells. The app never silently truncates the records.
- Missing values are left blank and flagged, never guessed.
- BSC prefix removed (`BSC38` → `38`, `MBSC37` → `37`); leading zeros kept; exactly 2 digits required.
- Commas removed from numbers (`53,706` → `53706`).
- Plain digits are decimal. Hex is converted only when explicitly marked (`0x…` or `…H`) and is flagged for review.
- `CELL BROADCAST CGI` (`MCC-MNC-LAC-CI`) is only a cross-check; mismatches are flagged, never auto-corrected.
- A repeated `Cell_Name` / `CELL NAME` header with the same cell-name list is merged into the existing table group and shown as a green informational OK note; it does not create duplicate cells or require a review acknowledgement.
- Duplicate Cell Names or LAC + Cell ID pairs in a batch are flagged.

## Multiple email bodies
Paste several email bodies into the same text area and extract them together. The parser recognizes common Outlook `From:` header blocks and Original/Forwarded Message separators, as well as explicit separators such as `----- EMAIL 2 -----`. If you paste only the email bodies without headers, insert a clear separator line between them. A single pasted body may contain both a tab/Markdown header-row table and transposed tables (field labels in the first column); both are parsed. Each email section is parsed separately, and the combined result is subject to the 20-cell maximum.

## Supported email layouts
Vertical label/value (Outlook), 2-column Markdown tables, header-row tables (Markdown, tab-delimited), tables with labels in the first column, `Label: value` lines, and single-column stacked Outlook/Markdown tables where the headings (LAC, Cell ID, BSC / RNC, Cell Name) appear vertically before the repeated cell values.

## Limitations
- Test with several anonymized real emails before operational use, and add each new layout to `tests/`.
- Always compare extracted values with the original email and validate any commands against approved procedures.

## Publish on GitHub Pages
Upload these files to a repository (keep the `js/` folder), then enable *Settings → Pages → Deploy from branch → main / root*.


### Copy table format
- **Copy table** copies plain-text TSV (tab-separated values), not a Markdown or pipe-formatted table.
- The first line contains the headers: `LAC`, `Cell ID`, `Cell Name`, `BSC No`.
- Each subsequent line contains one cell record, with a real tab character between the four columns.
- Paste directly into Excel to populate four separate columns. **Download CSV** remains available as an alternative.


## Command generation rules
- GCI is constructed as `41301` + four-character uppercase hexadecimal LAC + four-character uppercase hexadecimal Cell ID. Decimal input is converted to hex; values shorter than four hex digits are left-padded with `0`. For the supplied example, LAC `63710` becomes `F8DE`, Cell ID `1576` becomes `0628`, and GCI becomes `41301F8DE0628`.
- VMSC08 uses MSCN/VLRN `947100180`; VMSC09 uses `947100490`; VMSC10 uses `947100410`.
- The `BSCDPC1` value is selected from the exact BSC mapping supplied by the project owner. An unmapped BSC blocks command generation for that row; no BSC PC is guessed.
- The generated command follows the supplied `ADD LAIGCI` example. Review the output against approved operational procedures before use.
- The supplied BSC mapping's `MSC No` column is 9 for every listed BSC; the example command syntax has no separate `MSC No` field, so the generated command uses the supplied `BSC PC` in `BSCDPC1` and the node-specific VLR value in `MSCN`/`VLRN`.

## Security notes

- **Right-click menu:** disabled by `js/security.js` (no popup, no message). Selecting text and Ctrl+C still work.
- **BSC table:** the BSC No → BSC PC mapping is stored **encoded** in `js/templates.js` (obfuscated and integrity-checked), is kept private inside the script and is not exposed as a readable table anywhere in the project. To change it, put the pairs in a *private* file (one `BSC=PC` per line, kept outside the website folder) and run `node tools/encode-bsc.js <file>`, then paste the printed `ENCODED_BSC` array into `js/templates.js` and the printed SHA-256 into `tests/parser.test.js`.
- **Limits (important):** this website runs entirely in the visitor's browser, so the browser must be able to decode the table. Encoding and blocking right-click stop casual copying only; a determined person can still use developer tools, view-source, or read the BSC PC values the tool displays. For real secrecy the table would have to stay on a server behind a login.
