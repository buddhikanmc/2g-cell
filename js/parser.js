/* parser.js — email text → cell records. No DOM access, no command syntax.
 * Works in the browser (window.CellParser) and in Node (module.exports) for tests. */
(function (root) {
  "use strict";

  const MAX_RECORDS = 20;

  // Labels that carry data we extract.
  const FIELD_LABELS = {
    "CELL NAME": "cell",
    "CELLNAME": "cell",
    "CELL ID": "ci",
    "CI": "ci",
    "LAC": "lac",
    "LAC ID": "lac",
    "MCC": "mcc",
    "MNC": "mnc",
    "BSC": "bsc",
    "MBSC": "bsc",
    "BSC NO": "bsc",
    "BSC ID": "bsc",
    "BSC RNC": "bsc",
    "BSC RNC NO": "bsc",
    "CELL BROADCAST CGI": "cgi",
    "CGI": "cgi"
  };

  // Known labels that are ignored, but still end a value lookup.
  const OTHER_LABELS = new Set([
    "SITE ID", "SITE NAME", "BAND TYPE", "NUMBER OF CELLS IN ONE BBU",
    "BTS TYPE", "RXU TYPE", "SECTOR", "SECTOR CONFIGURATION", "FREQ BAND",
    "BCCH", "BCCH POWER W", "BSIC", "FREQUENCY BAND"
  ]);

  const FIELD_TITLES = { cell: "Cell Name", ci: "Cell ID", lac: "LAC", bsc: "BSC No", cgi: "CGI", mcc: "MCC", mnc: "MNC" };

  function normalizeLabel(s) {
    return String(s == null ? "" : s)
      .replace(/^\uFEFF/, "").replace(/\*\*/g, "")
      .replace(/[_\s]+/g, " ").replace(/[^A-Za-z0-9 ]/g, "")
      .replace(/\s+/g, " ").trim().toUpperCase();
  }

  function classify(text) {
    const n = normalizeLabel(text);
    if (Object.prototype.hasOwnProperty.call(FIELD_LABELS, n)) return { key: FIELD_LABELS[n] };
    if (OTHER_LABELS.has(n)) return { key: null };
    return null;
  }

  function cleanValue(s) {
    return String(s == null ? "" : s)
      .replace(/&#x20;|&nbsp;/gi, " ").replace(/[\u00a0\u200b]/g, " ")
      .replace(/\*\*/g, "").replace(/^["'`]+|["'`]+$/g, "").trim();
  }

  // Split a line into cells: tab-delimited, pipe-delimited, "Label: value" or a single cell.
  function splitCells(line) {
    let t = String(line).replace(/\r/g, "");
    let cells;
    if (t.includes("\t")) {
      cells = t.split("\t");
    } else if (t.includes("|")) {
      t = t.trim().replace(/^\|/, "").replace(/\|$/, "");
      cells = t.split("|");
    } else if (t.includes(":") && classify(t.slice(0, t.indexOf(":")))) {
      const i = t.indexOf(":");
      cells = [t.slice(0, i), t.slice(i + 1)];
    } else {
      cells = [t];
    }
    return cells.map(cleanValue);
  }

  function isNoise(line) {
    return String(line).replace(/&#x20;|&nbsp;|\u00a0|\*\*/gi, " ").replace(/[|\-:\s]/g, "") === "";
  }

  // If the line starts with a recognised label, return {info, values} (values = non-empty cells after label).
  function getRowLabel(line) {
    // Preserve empty cells in the middle of tab/pipe rows so a missing value
    // does not shift the following cell's data into the wrong column.
    const cells = splitCells(line);
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    const first = cells.findIndex(Boolean);
    if (first < 0) return null;
    const label = cells[first];
    const info = classify(label);
    return info ? { info, label, values: cells.slice(first + 1) } : null;
  }

  // ---- value normalisation (never guesses hex; plain digits are decimal) ----
  function normNumber(raw, title) {
    const v = String(raw).replace(/[\s,]/g, "");
    if (!v) return { value: "" };
    if (/^0x[0-9a-f]+$/i.test(v)) {
      return { value: BigInt(v).toString(), note: `${title} "${raw}" was explicitly hexadecimal and was converted to decimal` };
    }
    if (/^[0-9a-f]+h$/i.test(v)) {
      return { value: BigInt("0x" + v.slice(0, -1)).toString(), note: `${title} "${raw}" has an explicit H suffix and was converted from hexadecimal to decimal` };
    }
    if (/^\d+$/.test(v)) return { value: v.replace(/^0+(?=\d)/, "") };
    return { value: String(raw).trim() }; // keep as-is; validation flags it
  }

  function normBsc(raw) {
    const v = String(raw).trim();
    const m = v.match(/^M?BSC\s*[-_]?\s*(\d+)$/i) || v.match(/^(\d+)$/);
    return { value: m ? m[1] : v }; // leading zeros preserved; no padding
  }

  function newRecord() {
    return { cell: "", lac: "", ci: "", bsc: "", cgi: "", mcc: "", mnc: "", line: 0, notes: [], infoNotes: [], reviewed: false };
  }

  function addField(rec, key, raw, lineNo) {
    if (!rec.line) rec.line = lineNo;
    let r;
    if (key === "lac" || key === "ci") r = normNumber(raw, FIELD_TITLES[key]);
    else if (key === "bsc") r = normBsc(raw);
    else r = { value: String(raw).trim() };
    if (!r.value) return;
    if (rec[key] !== "") {
      if (rec[key] !== r.value) rec.notes.push(`${FIELD_TITLES[key]} appears more than once (kept "${rec[key]}", ignored "${r.value}")`);
      return;
    }
    rec[key] = r.value;
    if (r.note) rec.notes.push(r.note);
  }

  // ---- layouts ----
  // Layout A: header row with several labels, data rows underneath (tab, pipe/Markdown).
  function parseHeaderTables(lines) {
    const recs = [];
    for (let i = 0; i < lines.length; i++) {
      const headers = splitCells(lines[i]);
      if (headers.length < 2) continue;
      const cols = headers.map(h => { const c = classify(h); return c && c.key ? c.key : null; });
      if (new Set(cols.filter(Boolean)).size < 2) continue;
      let last = i;
      for (let j = i + 1; j < lines.length; j++) {
        if (isNoise(lines[j])) continue;
        const row = splitCells(lines[j]);
        if (row.length < headers.length) break;
        const rowKeys = row.map(h => { const c = classify(h); return c && c.key ? c.key : null; });
        if (new Set(rowKeys.filter(Boolean)).size >= 2) break; // next header
        const rec = newRecord();
        cols.forEach((key, c) => { if (key) addField(rec, key, row[c] || "", j + 1); });
        if (!rec.line) rec.line = j + 1;
        recs.push(rec);
        last = j;
      }
      i = last;
    }
    return recs;
  }

  // Layout B: one field label in the first column and one value per cell across.
  // A single email may contain several consecutive tables of this form. Each
  // CELL NAME / Cell_Name row starts a new group; repeated aliases with the
  // exact same cell-name vector (e.g. Cell_Name followed by CELL NAME) belong
  // to the same group and must not create duplicate records.
  function parseTransposed(lines) {
    const groups = [];
    let current = null;

    for (let i = 0; i < lines.length; i++) {
      const lab = getRowLabel(lines[i]);
      if (!lab) continue;

      if (lab.info.key === "cell") {
        // Transposed tables have at least two cell columns. Single-value
        // label/value emails are handled by parseVertical instead. A normal
        // header-row table can also begin with CELL NAME; reject it here when
        // the following cells are field labels such as BSC / CELL ID / LAC.
        if (lab.values.length < 2 || lab.values.some(v => classify(v))) continue;
        const names = lab.values.map(v => String(v).trim());
        const sameAsCurrent = current && current.names.length === names.length &&
          current.names.every((v, n) => v.toUpperCase() === names[n].toUpperCase());
        if (sameAsCurrent) {
          current.infoNotes.push(`Repeated Cell Name header at line ${i + 1} was merged with the same cell group.`);
          continue;
        }
        current = { names, rows: {}, line: i + 1, notes: [], infoNotes: [] };
        groups.push(current);
        continue;
      }

      if (!current || !lab.info.key) continue;
      const key = lab.info.key;
      // Keep the first occurrence of each field in a table group. A repeated
      // field is retained as a review note rather than silently overwriting it.
      if (current.rows[key]) {
        const old = current.rows[key].values.join("|");
        const incoming = lab.values.join("|");
        if (old !== incoming) current.notes.push(`${FIELD_TITLES[key]} row repeated at line ${i + 1}; the first row was kept`);
      } else {
        current.rows[key] = { values: lab.values, line: i + 1 };
      }
    }

    const recs = [];
    for (const group of groups) {
      for (let c = 0; c < group.names.length; c++) {
        const rec = newRecord();
        addField(rec, "cell", group.names[c], group.line);
        for (const [key, row] of Object.entries(group.rows)) {
          if (row.values[c] !== undefined) addField(rec, key, row.values[c], row.line);
        }
        rec.notes.push(...group.notes);
        rec.infoNotes.push(...group.infoNotes);
        recs.push(rec);
      }
    }
    return recs;
  }

  // Layout C: single-column Outlook/Markdown table where field headings are
  // listed vertically first, followed by one scalar value per table row.
  // Example headings: LAC, Cell ID, BSC / RNC, Cell Name; then values repeat
  // in that same order for each cell.
  function parseStackedColumnTable(lines) {
    const headerKeys = [];
    let headerEnd = -1;
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
      if (isNoise(lines[i])) continue;
      const cells = splitCells(lines[i]).filter(v => v !== "");
      if (cells.length !== 1) {
        if (!headerKeys.length) continue;
        break;
      }
      const info = classify(cells[0]);
      if (info && ["lac", "ci", "bsc", "cell"].includes(info.key)) {
        if (!headerKeys.length) start = i;
        if (headerKeys.includes(info.key)) {
          // A repeated field means this is not one clean heading block.
          headerKeys.length = 0;
          start = -1;
          continue;
        }
        headerKeys.push(info.key);
        headerEnd = i;
        if (headerKeys.length === 4 && ["lac", "ci", "bsc", "cell"].every(k => headerKeys.includes(k))) break;
      } else if (headerKeys.length) {
        headerKeys.length = 0;
        start = -1;
      }
    }
    if (headerKeys.length !== 4 || !["lac", "ci", "bsc", "cell"].every(k => headerKeys.includes(k))) return [];

    const values = [];
    for (let i = headerEnd + 1; i < lines.length; i++) {
      if (isNoise(lines[i])) continue;
      const cells = splitCells(lines[i]).filter(v => v !== "");
      if (!cells.length) continue;
      if (cells.length !== 1) break;
      const info = classify(cells[0]);
      if (info) break;
      values.push({ value: cells[0], line: i + 1 });
    }

    const recs = [];
    for (let offset = 0; offset < values.length; offset += headerKeys.length) {
      const rec = newRecord();
      for (let col = 0; col < headerKeys.length; col++) {
        const item = values[offset + col];
        if (item) addField(rec, headerKeys[col], item.value, item.line);
      }
      if (rec.cell || rec.lac || rec.ci || rec.bsc) recs.push(rec);
    }
    return recs;
  }

  // Layout D: label, then its value on the same line or on the next non-blank line (Outlook vertical).
  function parseVertical(lines) {
    const recs = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const lab = getRowLabel(lines[i]);
      if (!lab || !lab.info.key) continue;
      const key = lab.info.key;
      let raw = "", valueLine = i + 1;
      if (lab.values.length) {
        raw = lab.values[0];
      } else {
        for (let j = i + 1; j < lines.length; j++) {
          if (isNoise(lines[j])) continue;
          if (getRowLabel(lines[j])) break; // next label reached: value is missing
          raw = splitCells(lines[j]).filter(Boolean)[0] || "";
          valueLine = j + 1;
          break;
        }
      }
      if (key === "cell" && cur && cur.touched) {
        // Same Cell Name repeated while the record has no LAC/Cell ID/BSC yet: it is the
        // same cell listed in a second table, so merge instead of creating a partial record.
        const same = cur.cell && raw && cur.cell.toUpperCase() === String(raw).trim().toUpperCase();
        if (same && !cur.lac && !cur.ci && !cur.bsc) {
          cur.notes.push(`Cell Name ${cur.cell} appeared twice in the email; the two blocks were merged into one record`);
        } else {
          recs.push(cur); cur = null;
        }
      }
      if (!cur) { cur = newRecord(); cur.touched = false; }
      cur.touched = true;
      if (!cur.line) cur.line = i + 1;
      addField(cur, key, raw, valueLine);
    }
    if (cur && cur.touched) recs.push(cur);
    recs.forEach(r => delete r.touched);
    return recs;
  }

  // Split a combined paste into separate email bodies when a clear boundary is present.
  // Supported boundaries: explicit EMAIL separators, Outlook Original/Forwarded Message
  // separators, and a From: header followed by other mail-header fields.
  function splitEmailBodies(text) {
    const lines = String(text).split(/\r?\n/);
    const chunks = [];
    let start = 0;
    const explicitBoundary = /^\s*(?:[-_=]{2,}\s*(?:EMAIL(?:\s+\d+)?|END OF EMAIL|ORIGINAL MESSAGE|FORWARDED MESSAGE)\s*[-_=]{2,})\s*$/i;
    const isFromHeader = i => {
      if (!/^\s*From\s*:\s*.+/i.test(lines[i] || "")) return false;
      const lookahead = lines.slice(i + 1, i + 7).join("\n");
      return /(?:^|\n)\s*(?:Sent|Date|To|Cc|Subject)\s*:/im.test(lookahead);
    };
    for (let i = 0; i < lines.length; i++) {
      const boundary = explicitBoundary.test(lines[i]) || isFromHeader(i);
      if (!boundary) continue;
      if (i > start && lines.slice(start, i).some(line => line.trim())) {
        chunks.push({ lines: lines.slice(start, i), startLine: start + 1 });
      }
      // Keep the From: header with the email that follows; omit explicit separator lines.
      start = explicitBoundary.test(lines[i]) ? i + 1 : i;
      if (isFromHeader(i)) {
        // The previous chunk ends immediately before this From: header.
        // The current chunk starts at the header line.
      }
    }
    if (lines.slice(start).some(line => line.trim())) chunks.push({ lines: lines.slice(start), startLine: start + 1 });
    return chunks.length ? chunks : [{ lines, startLine: 1 }];
  }

  function parseChunk(lines) {
    // A single pasted body can contain several different table layouts. Do not
    // stop after the first successful parser: collect both horizontal
    // header-row tables and transposed (field labels down the first column)
    // tables from the same body. These layouts do not overlap structurally.
    const headerRecords = parseHeaderTables(lines);
    const transposedRecords = parseTransposed(lines);
    const records = headerRecords.concat(transposedRecords);
    if (records.length) {
      const methods = [];
      if (headerRecords.length) methods.push("table with header row");
      if (transposedRecords.length) methods.push("table with labels in first column");
      return { records, method: methods.length > 1 ? "multiple layouts" : methods[0] };
    }

    // The remaining two layouts are alternatives to the structured tables.
    // Keep them as fallbacks to avoid interpreting transposed rows as scalar
    // label/value records.
    const stackedRecords = parseStackedColumnTable(lines);
    if (stackedRecords.length) return { records: stackedRecords, method: "single-column stacked Outlook table" };
    const verticalRecords = parseVertical(lines);
    if (verticalRecords.length) return { records: verticalRecords, method: "vertical label/value" };
    return { records: [], method: "" };
  }

  function parseEmail(text) {
    const chunks = splitEmailBodies(text);
    const records = [];
    const methods = new Set();
    chunks.forEach((chunk, index) => {
      const parsed = parseChunk(chunk.lines);
      parsed.records.forEach(r => {
        r.line += chunk.startLine - 1;
        r.emailNo = index + 1;
        records.push(r);
      });
      if (parsed.method) methods.add(parsed.method);
    });
    return {
      records,
      method: methods.size > 1 ? "multiple layouts" : (Array.from(methods)[0] || ""),
      emailCount: chunks.length,
      count: records.length,
      tooMany: records.length > MAX_RECORDS
    };
  }

  // ---- validation ----
  const stripZeros = s => String(s).replace(/^0+(?=\d)/, "");
  const isDigits = s => /^\d+$/.test(String(s == null ? "" : s).trim());

  function parseCgi(cgi) {
    const m = String(cgi || "").trim().match(/^(\d{3})\s*-\s*(\d{2,3})\s*-\s*(\d+)\s*-\s*(\d+)$/);
    return m ? { mcc: m[1], mnc: m[2], lac: m[3], ci: m[4] } : null;
  }

  // level "error" blocks confirmation; level "review" must be acknowledged by the user.
  function validateRecord(r, all) {
    const issues = [];
    const err = m => issues.push({ level: "error", msg: m });
    const rev = m => issues.push({ level: "review", msg: m });

    if (!String(r.lac || "").trim()) err("LAC is missing");
    else if (!isDigits(r.lac)) err("LAC must be a decimal number");
    if (!String(r.ci || "").trim()) err("Cell ID is missing");
    else if (!isDigits(r.ci)) err("Cell ID must be a decimal number");

    const cell = String(r.cell || "").trim();
    if (!cell) err("Cell Name is missing");
    else if (cell.length !== 7) err(`Cell Name must be exactly 7 characters (has ${cell.length})`);

    const bsc = String(r.bsc || "").trim();
    if (!bsc) err("BSC No is missing");
    else if (!/^\d{2}$/.test(bsc)) err("BSC No must be exactly 2 digits");

    (r.notes || []).forEach(rev);

    // Commands always use MCC-MNC 413-01 (GCI prefix 41301).
    const mcc = String(r.mcc || "").trim(), mnc = String(r.mnc || "").trim();
    if (mcc && mcc !== "413") rev(`Email says MCC ${mcc}, but commands use 413`);
    if (mnc && !/^0?1$/.test(mnc)) rev(`Email says MNC ${mnc}, but commands use 01`);

    if (r.cgi) {
      const g = parseCgi(r.cgi);
      if (!g) {
        rev(`CGI "${r.cgi}" is not in MCC-MNC-LAC-CI form, so it was not cross-checked`);
      } else {
        if (isDigits(r.lac) && stripZeros(g.lac) !== stripZeros(r.lac.trim())) rev(`CGI says LAC ${stripZeros(g.lac)} but LAC field is ${r.lac}`);
        if (isDigits(r.ci) && stripZeros(g.ci) !== stripZeros(r.ci.trim())) rev(`CGI says Cell ID ${stripZeros(g.ci)} but Cell ID field is ${r.ci}`);
      }
    }

    if (all) {
      const others = all.filter(o => o !== r);
      if (cell && others.some(o => String(o.cell || "").trim().toUpperCase() === cell.toUpperCase())) rev("Cell Name is duplicated in this batch");
      if (isDigits(r.lac) && isDigits(r.ci) &&
          others.some(o => isDigits(o.lac) && isDigits(o.ci) && stripZeros(o.lac.trim()) === stripZeros(r.lac.trim()) && stripZeros(o.ci.trim()) === stripZeros(r.ci.trim()))) {
        rev("LAC + Cell ID combination is duplicated in this batch");
      }
    }
    return issues;
  }

  const api = { MAX_RECORDS, parseEmail, validateRecord, parseCgi, normalizeLabel, splitCells };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CellParser = api;
})(typeof window !== "undefined" ? window : globalThis);
