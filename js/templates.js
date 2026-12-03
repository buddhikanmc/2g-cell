/* Approved command templates supplied by the project owner.
 * The BSC table is stored encoded (see tools/encode-bsc.js).
 * Text generation only: this page never connects to or executes commands on a VMSC.
 */
(function (root) {
  "use strict";

  const NODES = [
    { name: "VMSC08", vlr: "947100180" },
    { name: "VMSC09", vlr: "947100490" },
    { name: "VMSC10", vlr: "947100410" }
  ];

  // BSC No -> BSC PC table. Stored encoded (not readable in the source) and decoded once at load.
  // It stays private inside this closure and is not exposed on the public API.
  // To change it, run: node tools/encode-bsc.js <private-mapping-file>
  const ENCODED_BSC = ["o=","DTz0mxWQyO","CWJyUPbcSi","Ap2mZRYCQp","XTI4+6hJAO","2tdkPuS1JA","iCdRSEhTTC","KFDGiXoRRB","2ubWy5Heys","jdjlq3Z39r","Qkuqj3LLXG","4YnwaBHpBB","8RKZpkuQqR","NqvBkRN1dN","ptrcaUmJOa","3vPBxYiVQZ","9NKbZo02zz","hK/oQCkyaD","/pDDTKPvhY","2FfIZdhIsB","bbCfReL9Vr","NRqUwZ90If","i+1VKSruEj","pVfadi3JTf","mFr9uO21xB","ygCr+nxz+e","IXi5encEtZ","LZNuZMzJIg"];

  const KEY = ["VMSC-2G-LAIGCI", "cell-assistant", "v1"].join("::");

  function fnv(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  function loadBscTable(parts) {
    const table = Object.create(null);
    try {
      const bin = atob(parts.slice().reverse().join(""));
      let s = fnv(KEY), prev = 0, plain = "";
      for (let i = 0; i < bin.length; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const c = bin.charCodeAt(i);
        plain += String.fromCharCode(c ^ (s >>> 24) ^ prev);
        prev = c;
      }
      const cut = plain.indexOf("|");
      const body = plain.slice(cut + 1);
      if (cut !== 8 || plain.slice(0, 8) !== fnv(body).toString(16).padStart(8, "0")) return table; // tampered: fail closed
      body.split(";").forEach(function (pair) {
        const kv = pair.split(":");
        if (/^\d{1,2}$/.test(kv[0]) && /^[0-9A-F]{1,4}$/.test(kv[1])) table[kv[0]] = kv[1];
      });
    } catch (e) { /* leave table empty: every BSC is then reported as not mapped */ }
    return table;
  }

  const BSC_TABLE = loadBscTable(ENCODED_BSC);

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
    return { lacHex, ciHex, bscPc: BSC_TABLE[bscNo] || "" };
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
      if (!BSC_TABLE[bscNo]) throw new Error("BSC " + record.bsc + " is not present in the supplied BSC mapping table.");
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

  const api = { approved: true, nodes: NODES, getCellValues, buildCommand };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.COMMAND_TEMPLATES = api;
})(typeof window !== "undefined" ? window : globalThis);
