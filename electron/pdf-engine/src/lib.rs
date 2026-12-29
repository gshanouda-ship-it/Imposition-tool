//! Merge, split, reorder and compress PDF files.
//! All functions take and return the file bytes; they never touch the disk.
//! Page numbers are 0-based.

pub mod node;

use std::sync::Arc;

use pdfcraft_cos::{Document, SaveOptions, write_full};
use pdfcraft_optimize::{Preset, optimize};
use pdfcraft_organize::{delete_pages, import_pages, page_count};

fn open(bytes: &[u8]) -> Result<Document, String> {
    Document::open_with_password(Arc::new(bytes.to_vec()), None).map_err(|e| format!("cannot open PDF: {e:?}"))
}

fn save(doc: &Document) -> Result<Vec<u8>, String> {
    write_full(doc, &SaveOptions::default()).map_err(|e| format!("cannot save PDF: {e:?}"))
}

fn count(doc: &Document) -> Result<usize, String> {
    page_count(doc).map_err(|e| format!("cannot read page count: {e:?}"))
}

/// Join the pages of every input, in order, into one PDF.
pub fn merge(inputs: &[Vec<u8>]) -> Result<Vec<u8>, String> {
    let (first, rest) = inputs.split_first().ok_or("nothing to merge")?;
    let mut dst = open(first)?;
    for bytes in rest {
        let src = open(bytes)?;
        let n = count(&src)?;
        let at = count(&dst)?;
        let pages: Vec<usize> = (0..n).collect();
        import_pages(&mut dst, &src, &pages, at).map_err(|e| format!("cannot merge: {e:?}"))?;
    }
    save(&dst)
}

/// Keep only the pages of `bytes` listed in `groups`, one output file per group,
/// each group in the order given.
pub fn split(bytes: &[u8], groups: &[Vec<usize>]) -> Result<Vec<Vec<u8>>, String> {
    let total = count(&open(bytes)?)?;
    let mut outputs = Vec::with_capacity(groups.len());
    for group in groups {
        if group.is_empty() {
            return Err("a split group is empty".into());
        }
        if let Some(&bad) = group.iter().find(|&&p| p >= total) {
            return Err(format!("page index {} is outside 0..{}", bad, total - 1));
        }
        // `reorder` keeps only the listed pages, in the listed order.
        outputs.push(reorder(bytes, group)?);
    }
    Ok(outputs)
}

/// A new PDF whose pages are `order` (0-based, may repeat or leave pages out)
/// of `bytes`. The result has `order.len()` pages.
pub fn reorder(bytes: &[u8], order: &[usize]) -> Result<Vec<u8>, String> {
    let src = open(bytes)?;
    let total = count(&src)?;
    if order.is_empty() {
        return Err("the new page order is empty".into());
    }
    if let Some(&bad) = order.iter().find(|&&p| p >= total) {
        return Err(format!("page index {} is outside 0..{}", bad, total - 1));
    }
    // Copy the wanted pages in the new order after the originals, then drop the originals.
    let mut dst = open(bytes)?;
    import_pages(&mut dst, &src, order, total).map_err(|e| format!("cannot reorder: {e:?}"))?;
    let originals: Vec<usize> = (0..total).collect();
    delete_pages(&mut dst, &originals).map_err(|e| format!("cannot reorder: {e:?}"))?;
    save(&dst)
}

/// Shrink `bytes` with a named preset: "standard" or "mobile".
pub fn compress(bytes: &[u8], preset: &str) -> Result<Vec<u8>, String> {
    let preset = Preset::from_name(preset).ok_or_else(|| format!("unknown preset: {preset}"))?;
    let mut doc = open(bytes)?;
    optimize(&mut doc, &preset.settings()).map_err(|e| format!("cannot compress: {e:?}"))?;
    save(&doc)
}

/// Number of pages in `bytes`.
pub fn page_count_of(bytes: &[u8]) -> Result<usize, String> {
    count(&open(bytes)?)
}
