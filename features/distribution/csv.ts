// ─────────────────────────────────────────────────────────────
// Inventory import: CSV text, or cells pasted straight from Excel
// (tab-separated). Same row shape is used by the API sync payload.
// ─────────────────────────────────────────────────────────────
import { UNIT_STATUSES, type UnitStatus } from "./types";

export interface InventoryRow {
  code: string;
  tower: string;
  floor: number;
  unitType: string;
  bedrooms: number;
  areaSqm: number;
  priceUsd: number;
  view: string;
  status: UnitStatus;
  externalRef: string | null;
}

export interface ParsedImport {
  rows: InventoryRow[];
  errors: Array<{ line: number; message: string }>;
  totalLines: number;
}

export const CSV_TEMPLATE_HEADER = "unit_code,tower,floor,unit_type,bedrooms,area_sqm,price_usd,view,status,external_ref";

const HEADER_ALIASES: Record<string, keyof InventoryRow> = {
  unit_code: "code", code: "code", unit: "code", unit_no: "code", unit_number: "code",
  tower: "tower", block: "tower", building: "tower",
  floor: "floor", level: "floor",
  unit_type: "unitType", type: "unitType",
  bedrooms: "bedrooms", beds: "bedrooms", br: "bedrooms",
  area_sqm: "areaSqm", area: "areaSqm", size_sqm: "areaSqm", sqm: "areaSqm",
  price_usd: "priceUsd", price: "priceUsd", usd: "priceUsd",
  view: "view",
  status: "status", availability: "status",
  external_ref: "externalRef", ref: "externalRef", erp_id: "externalRef",
};

const STATUS_ALIASES: Record<string, UnitStatus> = {
  available: "available", open: "available", free: "available",
  blocked: "blocked", hold: "blocked", on_hold: "blocked",
  reserved: "reserved", booked: "reserved",
  sold: "sold", closed: "sold",
};

function detectDelimiter(headerLine: string) {
  const candidates = ["\t", ",", ";"];
  return candidates.reduce((best, d) => (headerLine.split(d).length > headerLine.split(best).length ? d : best), ",");
}

/** Splits one line, honouring double-quoted fields. */
function splitLine(line: string, delimiter: string) {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

function toNumber(raw: string | undefined) {
  if (raw === undefined || raw === "") return NaN;
  return Number(raw.replace(/[$,\s]/g, ""));
}

export function parseInventory(text: string): ParsedImport {
  const lines = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  const errors: ParsedImport["errors"] = [];
  if (lines.length === 0) return { rows: [], errors: [{ line: 0, message: "Nothing to import." }], totalLines: 0 };

  const delimiter = detectDelimiter(lines[0]);
  const header = splitLine(lines[0], delimiter).map((h) => h.toLowerCase().replace(/[\s-]+/g, "_"));
  const columns = header.map((h) => HEADER_ALIASES[h]);

  for (const required of ["code", "priceUsd"] as const) {
    if (!columns.includes(required)) {
      errors.push({ line: 1, message: `Missing required column "${required === "code" ? "unit_code" : "price_usd"}".` });
    }
  }
  if (errors.length) return { rows: [], errors, totalLines: lines.length - 1 };

  const rows: InventoryRow[] = [];
  const seen = new Set<string>();

  lines.slice(1).forEach((line, index) => {
    const lineNo = index + 2;
    const cells = splitLine(line, delimiter);
    const get = (key: keyof InventoryRow) => {
      const col = columns.indexOf(key);
      return col >= 0 ? cells[col] : undefined;
    };

    const code = (get("code") ?? "").toUpperCase();
    if (!code) return errors.push({ line: lineNo, message: "Unit code is empty." });
    if (seen.has(code)) return errors.push({ line: lineNo, message: `Duplicate unit code ${code}.` });

    const price = toNumber(get("priceUsd"));
    if (!Number.isFinite(price) || price <= 0) return errors.push({ line: lineNo, message: `${code}: price_usd must be a positive number.` });

    const rawStatus = (get("status") ?? "available").toLowerCase().replace(/\s+/g, "_") || "available";
    const status = STATUS_ALIASES[rawStatus];
    if (!status) {
      return errors.push({ line: lineNo, message: `${code}: status "${rawStatus}" must be one of ${UNIT_STATUSES.join(", ")}.` });
    }

    const floor = toNumber(get("floor"));
    const bedrooms = toNumber(get("bedrooms"));
    const area = toNumber(get("areaSqm"));

    seen.add(code);
    rows.push({
      code,
      tower: get("tower") || "—",
      floor: Number.isFinite(floor) ? floor : 0,
      unitType: get("unitType") || "Unit",
      bedrooms: Number.isFinite(bedrooms) ? bedrooms : 0,
      areaSqm: Number.isFinite(area) ? area : 0,
      priceUsd: Math.round(price),
      view: get("view") || "",
      status,
      externalRef: get("externalRef") || null,
    });
    return undefined;
  });

  return { rows, errors, totalLines: lines.length - 1 };
}

export function unitsToCsv(
  units: Array<{ code: string; tower: string; floor: number; unitType: string; bedrooms: number; areaSqm: number; priceUsd: number; view: string; status: UnitStatus; externalRef: string | null }>,
) {
  const escape = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    CSV_TEMPLATE_HEADER,
    ...units.map((u) =>
      [u.code, u.tower, u.floor, u.unitType, u.bedrooms, u.areaSqm, u.priceUsd, u.view, u.status, u.externalRef].map(escape).join(","),
    ),
  ].join("\n");
}
