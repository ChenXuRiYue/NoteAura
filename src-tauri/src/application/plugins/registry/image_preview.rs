use std::io::ErrorKind;
use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine};
use na_files::{FileError, FileWorkspace};
use serde_json::{json, Value};

const MAX_IMAGE_BYTES: usize = 12 * 1024 * 1024;

pub(super) fn workspace_image(root: &Path, path: &str) -> Result<Value, String> {
    let Some(mime) = image_mime(Path::new(path)) else {
        return Ok(status("unsupported"));
    };
    match FileWorkspace::open(root)
        .and_then(|workspace| workspace.read_bytes(path, MAX_IMAGE_BYTES))
    {
        Ok(Some(bytes)) => Ok(json!({
            "status": "image",
            "dataUrl": format!("data:{mime};base64,{}", STANDARD.encode(bytes))
        })),
        Ok(None) => Ok(status("too_large")),
        Err(FileError::Io(error)) if error.kind() == ErrorKind::NotFound => Ok(status("missing")),
        Err(error) => Err(error.to_string()),
    }
}

fn image_mime(path: &Path) -> Option<&'static str> {
    Some(
        match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
            "png" => "image/png",
            "jpeg" | "jpg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "svg" => "image/svg+xml",
            "avif" => "image/avif",
            "bmp" => "image/bmp",
            "ico" => "image/x-icon",
            _ => return None,
        },
    )
}

fn status(value: &str) -> Value {
    json!({ "status": value })
}
