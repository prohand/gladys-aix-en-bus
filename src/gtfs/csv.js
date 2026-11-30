// -----------------------------------------------------------------------------
// CSV reader for the GTFS files (RFC 4180: quoted fields, doubled quotes,
// CRLF or LF line ends, optional UTF-8 BOM).
// -----------------------------------------------------------------------------

/**
 * Split one CSV text into rows of fields.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsvRows(text) {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  // Fast path: stop_times.txt weighs megabytes and never quotes a field in
  // practice. Without a single quote, a plain split is exact.
  if (!body.includes('"')) {
    return body
      .split(/\r?\n|\r/)
      .filter((line) => line !== '')
      .map((line) => line.split(','));
  }
  return parseQuoted(body);
}

function parseQuoted(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

/**
 * Parse a CSV text with a header line into objects keyed by column name.
 * @param {string | Buffer | undefined} input
 * @returns {Record<string, string>[]}
 */
export function parseCsv(input) {
  if (input === undefined) {
    return [];
  }
  const [header, ...rows] = parseCsvRows(input.toString('utf8'));
  if (!header) {
    return [];
  }
  const columns = header.map((name) => name.trim());
  return rows.map((row) => {
    const record = {};
    columns.forEach((column, index) => {
      record[column] = (row[index] ?? '').trim();
    });
    return record;
  });
}
