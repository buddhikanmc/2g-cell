/* Approved command templates supplied by the project owner.
 * BSC numbers and PCs are NOT stored here; they are loaded from the user's own text file.
 * Text generation only: this page never connects to or executes commands on a VMSC.
 */
(function (root) {
  "use strict";

  const NODES = [
    { name: "VMSC08", vlr: "947100180" },
    { name: "VMSC09", vlr: "947100490" },
    { name: "VMSC10", vlr: "947100410" }
  ];

  // No BSC data is built into the website. The user loads it from a text file at run time.
  let bscTable = Object.create(null);

  // One "BSC_NO=BSC_PC" per line (comma or tab also accepted). Blank lines and # comments are ignored.
  // All-or-nothing: any bad or conflicting line rejects the whole file and leaves no table loaded.
  function loadBscText(text) {
    bscTable = Object.create(null);
    const table = Object.create(null);
    String(text).split(/\r\n|\r|\n/).forEach(function (raw, i) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) return;
      const m = line.match(/^(?:M?BSC)?\s*(\d{1,2})\s*[=,\t]\s*([0-9A-Fa-f]{1,4})$/i);
      if (!m) throw new Error("Line " + (i + 1) + " is not in the BSC_NO=BSC_PC format.");
      const no = String(Number(m[1])), pc = m[2].toUpperCase();
      if (table[no] && table[no] !== pc) throw new Error("Line " + (i + 1) + ": BSC " + no + " is listed twice with different PCs.");
      table[no] = pc;
    });
    const count = Object.keys(table).length;
    if (!count) throw new Error("No BSC entries found in the file.");
    bscTable = table;
    return count;
  }

  function clearBsc() { bscTable = Object.create(null); }
  function hasBsc() { return Object.keys(bscTable).length > 0; }

  function hex4(value, field) {
    const n = Number(String(value).replace(/,/g, ""));
    if (!Number.isSafeInteger(n) || n < 0 || n > 0xFFFF) {
      throw new Error(field + " must be a decimal integer from 0 to 65535.");
    }
    return n.toString(16).toUpperCase().padStart(4, "0");
  }

  function getCellValues(record) {
    const lacHex = hex4(record.lac, "LAC");
    const ciHex = hex4(record.ci, "Cell ID");
    const bscNo = String(record.bsc || "").trim().replace(/^0+(?=\d)/, "");
    return { lacHex, ciHex, bscPc: bscTable[bscNo] || "" };
  }

  function buildCommand(record, node) {
    try {
      const values = getCellValues(record);
      const { lacHex, ciHex, bscPc } = values;
      const cellName = String(record.cell || "").trim();
      if (!/^[A-Za-z0-9_-]{7}$/.test(cellName)) {
        throw new Error("Cell Name must contain exactly 7 letters, digits, underscores or hyphens.");
      }
      const bscNo = String(record.bsc || "").trim().replace(/^0+(?=\d)/, "");
      if (!bscTable[bscNo]) throw new Error("BSC " + record.bsc + (hasBsc() ? " is not present in the loaded BSC file." : ": load your BSC file first (top right)."));
      const gci = "41301" + lacHex + ciHex;
      const vlr = node.vlr;
      return {
        command: `ADD LAIGCI: GCI="${gci}", LAIGCINAME="${cellName}", MSCVLRTYPE=MSCVLRNUM, MSCN="${vlr}", VLRN="${vlr}", MSAREANAME="${node.name}", NONBCLAI=NO, LAICAT=GCI, LAIT=HVLR, LOCNONAME="INVALID", BSCDPC1="${bscPc}", CSNAME="ACCESS";`,
        gci,
        lacHex,
        ciHex,
        bscPc
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  const api = { approved: true, nodes: NODES, getCellValues, buildCommand, loadBscText, clearBsc, hasBsc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.COMMAND_TEMPLATES = api;
})(typeof window !== "undefined" ? window : globalThis);
