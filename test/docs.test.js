const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const docs = require('../docs');

function tmpFile(name, buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-test-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, buf);
  return { dir, file };
}
const para = text => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

function docxBuf() {
  return docs.zip(new Map([
    ['word/document.xml', Buffer.from(`<w:document><w:body>${para('Body text')}<w:sectPr/></w:body></w:document>`)],
    ['word/header1.xml', Buffer.from(`<w:hdr>${para('Secret header')}</w:hdr>`)],
    ['word/footer1.xml', Buffer.from(`<w:ftr>${para('Page footer')}</w:ftr>`)]
  ]));
}

test('docx text shows headers and footers, labelled', async () => {
  const { dir, file } = tmpFile('a.docx', docxBuf());
  try {
    const doc = await docs.read(file);
    assert.match(doc.text, /Body text/);
    assert.match(doc.text, /\[Header: header1\.xml\]\nSecret header/);
    assert.match(doc.text, /\[Footer: footer1\.xml\]\nPage footer/);
    // and since they are shown, editing them is fair game
    const saved = docs.save(doc, [{ find: 'Secret header', replace: 'New header' }]);
    const out = docs.unzip(fs.readFileSync(saved.file));
    assert.match(out.get('word/header1.xml').toString(), /New header/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

function xlsxBuf() {
  return docs.zip(new Map([
    ['[Content_Types].xml', Buffer.from('<Types/>')],
    ['xl/workbook.xml', Buffer.from('<workbook><calcPr calcId="1"/><sheets><sheet name="Sheet1" r:id="rId1"/></sheets><definedNames><definedName name="X">Sheet1!$A$1</definedName></definedNames></workbook>')],
    ['xl/_rels/workbook.xml.rels', Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')],
    ['xl/worksheets/sheet1.xml', Buffer.from('<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c><c r="B1"><f t="shared" si="0"/><v>2</v></c></row></sheetData></worksheet>')]
  ]));
}

test('xlsx edits enforce Excel cell limits and protect shared-formula followers', () => {
  assert.equal(docs.validCell('XFD1048576'), true);
  for (const ref of ['XFE1', 'A1048577', 'ZZZ999999', 'A0', '1A']) assert.equal(docs.validCell(ref), false, ref);
  const { dir, file } = tmpFile('a.xlsx', xlsxBuf());
  try {
    const saved = docs.save({ kind: 'xlsx', path: file, name: 'a.xlsx' }, [
      { sheet: 'Sheet1', cell: 'XFD1048576', value: 7 },
      { sheet: 'Sheet1', cell: 'XFE1', value: 7 },
      { sheet: 'Sheet1', cell: 'A1048577', value: 7 },
      { sheet: 'Sheet1', cell: 'B1', value: 9 } // shared-formula follower
    ]);
    assert.match(saved.message, /Sheet1 XFD1048576 = 7/);
    assert.match(saved.message, /SKIPPED: Sheet1 XFE1/);
    assert.match(saved.message, /SKIPPED: Sheet1 A1048577/);
    assert.match(saved.message, /SKIPPED: B1 holds a formula shared/);
    const out = docs.unzip(fs.readFileSync(saved.file));
    const sheet = out.get('xl/worksheets/sheet1.xml').toString();
    assert.match(sheet, /<c r="XFD1048576"><v>7<\/v><\/c>/);
    assert.match(sheet, /t="shared"/); // follower untouched
    // calcPr moved after definedNames, keeping calcId, with fullCalcOnLoad set
    const book = out.get('xl/workbook.xml').toString();
    assert.ok(book.indexOf('<calcPr') > book.indexOf('</definedNames>'), book);
    assert.match(book, /<calcPr calcId="1" fullCalcOnLoad="1"\/>/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('unzip gives friendly errors for truncated and unsupported files', () => {
  assert.throws(() => docs.unzip(Buffer.from('not a zip')), /damaged or password protected/);
  assert.throws(() => docs.unzip(docxBuf().subarray(0, 40)), /damaged or password protected/);
  const buf = Buffer.from(docxBuf());
  buf.writeUInt16LE(12, 8); // local header: bzip2
  const central = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  buf.writeUInt16LE(12, central + 10); // central directory method
  assert.throws(() => docs.unzip(buf), /compression type Code Helper cannot open/);
});
