//! Node addon bindings (napi). Each call runs on a blocking thread, so Electron's
//! main thread stays free while a large PDF is worked on.

use napi::bindgen_prelude::{Buffer, Error, Result, Status};
use napi_derive::napi;

fn fail(e: String) -> Error {
    Error::new(Status::GenericFailure, e)
}

async fn blocking<T: Send + 'static>(job: impl FnOnce() -> std::result::Result<T, String> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(job)
        .await
        .map_err(|e| Error::new(Status::GenericFailure, e.to_string()))?
        .map_err(fail)
}

fn as_pages(groups: Vec<Vec<u32>>) -> Vec<Vec<usize>> {
    groups.into_iter().map(|g| g.into_iter().map(|p| p as usize).collect()).collect()
}

/// Join the pages of every input buffer, in order.
#[napi]
pub async fn merge(inputs: Vec<Buffer>) -> Result<Buffer> {
    let inputs: Vec<Vec<u8>> = inputs.into_iter().map(|b| b.to_vec()).collect();
    blocking(move || crate::merge(&inputs)).await.map(Buffer::from)
}

/// One PDF per group of 0-based page numbers, each group in the order given.
#[napi]
pub async fn split(input: Buffer, groups: Vec<Vec<u32>>) -> Result<Vec<Buffer>> {
    let bytes = input.to_vec();
    let groups = as_pages(groups);
    let outs = blocking(move || crate::split(&bytes, &groups)).await?;
    Ok(outs.into_iter().map(Buffer::from).collect())
}

/// A new PDF made of the 0-based pages in `order`.
#[napi]
pub async fn reorder(input: Buffer, order: Vec<u32>) -> Result<Buffer> {
    let bytes = input.to_vec();
    let order: Vec<usize> = order.into_iter().map(|p| p as usize).collect();
    blocking(move || crate::reorder(&bytes, &order)).await.map(Buffer::from)
}

/// Shrink with a preset: "standard" or "mobile".
#[napi]
pub async fn compress(input: Buffer, preset: String) -> Result<Buffer> {
    let bytes = input.to_vec();
    blocking(move || crate::compress(&bytes, &preset)).await.map(Buffer::from)
}

/// Number of pages in the file. Fails with a message if the file cannot be read.
#[napi]
pub fn page_count(input: Buffer) -> Result<u32> {
    crate::page_count_of(&input).map(|n| n as u32).map_err(fail)
}
