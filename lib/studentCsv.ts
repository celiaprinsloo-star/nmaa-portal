export const studentCsvHeaders = ["School", "First name", "Last name", "Date of birth", "Gender", "Race", "Rank", "Status"];

export function parseStudentCsv(source: string) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;

  for (let index = 0; index <= text.length; index += 1) {
    const character = text[index] ?? "\n";
    if (quoted) {
      if (character !== '"') cell += character;
      else if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (character === "," || character === "\n") {
      row.push(cell.trim());
      cell = "";
      closedQuote = false;
      if (character === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (character === '"' && !cell && !closedQuote) {
      quoted = true;
    } else if (closedQuote || character === '"') {
      throw new Error("The CSV contains an invalid quoted field.");
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  const [headers, ...records] = rows;
  if (!headers || headers.length !== studentCsvHeaders.length ||
    studentCsvHeaders.some((header, index) => header.toLowerCase() !== headers[index].toLowerCase())) {
    throw new Error("Use the columns in the sample student CSV.");
  }
  return records;
}
