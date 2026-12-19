// Converts documents the page cannot read itself (Word, Excel, PowerPoint, Publisher, Visio, OpenDocument, TIFF, EPS/AI)
// using software already on this PC: Microsoft Office first, then LibreOffice; Ghostscript for PostScript files.
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const KINDS = {
  word: ['doc', 'docx', 'docm', 'dot', 'dotx', 'rtf', 'odt', 'wpd', 'wps'],
  excel: ['xls', 'xlsx', 'xlsm', 'xlsb', 'ods'],
  ppt: ['ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'odp'],
  pub: ['pub'],
  visio: ['vsd', 'vsdx'],
  image: ['tif', 'tiff'],
  gs: ['eps', 'ps', 'ai'],
};
const kindOf = ext => Object.keys(KINDS).find(k => KINDS[k].includes(ext));

function run(file, args, timeout = 180000) {
  return new Promise((ok, no) => execFile(file, args, { timeout, windowsHide: true }, (err, so, se) => err ? no(new Error((se || err.message || '').toString().trim().split('\n').slice(-2).join(' '))) : ok()));
}
function firstExisting(list) { for (const p of list) { try { if (p && fs.statSync(p).isFile()) return p; } catch (e) {} } return null; }
function libreOffice() {
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  return firstExisting(pf.map(p => path.join(p, 'LibreOffice', 'program', 'soffice.exe')));
}
function ghostscript() {
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
    const gs = path.join(base, 'gs'); let vers = [];
    try { vers = fs.readdirSync(gs).sort().reverse(); } catch (e) { continue; }
    for (const v of vers) { const exe = firstExisting(['gswin64c.exe', 'gswin32c.exe'].map(n => path.join(gs, v, 'bin', n))); if (exe) return exe; }
  }
  return null;
}

async function convert(inPath, scriptPath) {
  if (typeof inPath !== 'string' || !path.isAbsolute(inPath)) return { ok: false, error: 'no file path' };
  let stat; try { stat = fs.statSync(inPath); } catch (e) { return { ok: false, error: 'the file was not found' }; }
  if (!stat.isFile()) return { ok: false, error: 'not a file' };
  const ext = path.extname(inPath).slice(1).toLowerCase(), kind = kindOf(ext);
  if (!kind) return { ok: false, error: `.${ext} files cannot be converted. Save it as PDF first` };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p3i-'));
  const out = path.join(dir, kind === 'image' ? 'out.png' : 'out.pdf');
  const tried = [];
  try {
    if (kind === 'gs') {
      const gs = ghostscript();
      if (!gs) return { ok: false, error: 'EPS, PS and AI files need Ghostscript (ghostscript.com) on this computer, or save the file as PDF' };
      await run(gs, ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-sDEVICE=pdfwrite', `-sOutputFile=${out}`, inPath]);
      return { ok: true, pdf: fs.readFileSync(out), via: 'Ghostscript' };
    }
    if (process.platform === 'win32') {
      try {
        await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-In', inPath, '-Out', out, '-Kind', kind]);
        if (fs.existsSync(out)) { const b = fs.readFileSync(out); return kind === 'image' ? { ok: true, png: b, via: 'Windows' } : { ok: true, pdf: b, via: 'Microsoft Office' }; }
      } catch (e) { tried.push(kind === 'image' ? 'Windows imaging: ' + e.message : 'Microsoft Office: ' + e.message); }
    }
    if (kind !== 'image') {
      const so = libreOffice();
      if (so) {
        try { await run(so, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', dir, inPath]);
          const pdf = path.join(dir, path.basename(inPath, path.extname(inPath)) + '.pdf');
          if (fs.existsSync(pdf)) return { ok: true, pdf: fs.readFileSync(pdf), via: 'LibreOffice' };
        } catch (e) { tried.push('LibreOffice: ' + e.message); }
      }
    }
    return { ok: false, error: tried.length ? `could not convert it (${tried.join('; ')})` : 'Microsoft Office or LibreOffice is needed on this computer to use this file' };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
// a spreadsheet's first sheet as CSV text (UTF-8): Excel first, then LibreOffice
async function toCSV(inPath, scriptPath) {
  if (typeof inPath !== 'string' || !path.isAbsolute(inPath)) return { ok: false, error: 'no file path' };
  try { if (!fs.statSync(inPath).isFile()) return { ok: false, error: 'not a file' }; } catch (e) { return { ok: false, error: 'the file was not found' }; }
  if (!/\.(xls|xlsx|xlsm|xlsb|ods)$/i.test(inPath)) return { ok: false, error: 'not a spreadsheet' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p3i-')), out = path.join(dir, 'out.csv'), tried = [];
  try {
    if (process.platform === 'win32') {
      try { await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-In', inPath, '-Out', out, '-Kind', 'excelcsv']);
        if (fs.existsSync(out)) return { ok: true, csv: fs.readFileSync(out, 'utf8').replace(/^\ufeff/, ''), via: 'Excel' };
      } catch (e) { tried.push('Excel: ' + e.message); }
    }
    const so = libreOffice();
    if (so) {
      try { await run(so, ['--headless', '--norestore', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76', '--outdir', dir, inPath]);
        const f = path.join(dir, path.basename(inPath, path.extname(inPath)) + '.csv');
        if (fs.existsSync(f)) return { ok: true, csv: fs.readFileSync(f, 'utf8').replace(/^\ufeff/, ''), via: 'LibreOffice' };
      } catch (e) { tried.push('LibreOffice: ' + e.message); }
    }
    return { ok: false, error: tried.length ? `could not convert it (${tried.join('; ')})` : 'Excel or LibreOffice is needed on this computer to read .xls files, or save the sheet as .xlsx or CSV' };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
module.exports = { convert, toCSV, kindOf };
