//! Folder creation for the web directory browser. Local customization on
//! the `latest` branch: upstream owns the `/api/filesystem/*` reads in
//! `system.rs`; this module owns the one mutation, so upstream merges never
//! touch it.

use std::sync::Arc;

use axum::{extract::State, http::StatusCode, response::IntoResponse, Json};
use serde::Deserialize;

use super::{api_error, cityhall_block, read_only_block, AppState};

#[derive(Deserialize)]
pub struct CreateDirectoryBody {
    /// Existing folder to create inside; canonicalized and home-checked like
    /// `browse_filesystem`'s path.
    pub parent: String,
    /// One folder segment, not a path: separators are rejected.
    pub name: String,
}

/// A `Message` answers 400 with its text; `Exists` answers 409 so the
/// dashboard can keep the form open for a rename.
enum CreateDirError {
    Message(String),
    Exists,
}

pub async fn create_directory(
    State(state): State<Arc<AppState>>,
    body: Result<Json<CreateDirectoryBody>, axum::extract::rejection::JsonRejection>,
) -> impl IntoResponse {
    if let Some(resp) = read_only_block(&state) {
        return resp;
    }
    // Browsing is closed in CityHall client mode, so creating folders is too.
    if let Some(resp) = cityhall_block(&state) {
        return resp;
    }
    let Json(body) = match body {
        Ok(b) => b,
        Err(rej) => return rej.into_response(),
    };
    let name = body.name.trim().to_string();
    if name.is_empty() || name == "." || name == ".." || name.contains('/') {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation_failed",
            "Folder name must be a single name without '/'",
        );
    }
    let display_name = name.clone();
    let result = tokio::task::spawn_blocking(move || {
        let parent = std::path::Path::new(&body.parent)
            .canonicalize()
            .map_err(|_| CreateDirError::Message("Parent folder does not exist".into()))?;
        // Security: the same home restriction `browse_filesystem` applies.
        if let Some(home) = dirs::home_dir() {
            if !parent.starts_with(&home) {
                return Err(CreateDirError::Message(
                    "Parent folder is outside the home directory".into(),
                ));
            }
        }
        let target = parent.join(&name);
        if target.exists() {
            return Err(CreateDirError::Exists);
        }
        std::fs::create_dir(&target).map_err(|e| CreateDirError::Message(e.to_string()))?;
        Ok(target.to_string_lossy().to_string())
    })
    .await;

    match result {
        Ok(Ok(path)) => {
            tracing::info!(target: "http.api.filesystem", path = %path, "directory created");
            (
                StatusCode::CREATED,
                Json(serde_json::json!({ "path": path })),
            )
                .into_response()
        }
        Ok(Err(CreateDirError::Exists)) => api_error(
            StatusCode::CONFLICT,
            "directory_exists",
            format!("A folder named '{display_name}' already exists there"),
        ),
        Ok(Err(CreateDirError::Message(msg))) => {
            api_error(StatusCode::BAD_REQUEST, "create_failed", msg)
        }
        Err(e) => {
            tracing::error!(target: "http.api.filesystem", "create-directory task panicked: {e}");
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                "Internal server error",
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
        routing::post,
        Router,
    };
    use tower::ServiceExt;

    fn router(state: &Arc<AppState>) -> Router {
        Router::new()
            .route("/api/filesystem/mkdir", post(super::create_directory))
            .with_state(state.clone())
    }

    fn json_body(parent: &std::path::Path, name: &str) -> Body {
        Body::from(
            serde_json::to_vec(&serde_json::json!({
                "parent": parent.to_string_lossy(),
                "name": name,
            }))
            .expect("serialize request body"),
        )
    }

    async fn call(
        router: Router,
        parent: &std::path::Path,
        name: &str,
    ) -> axum::response::Response {
        router
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/filesystem/mkdir")
                    .header("content-type", "application/json")
                    .body(json_body(parent, name))
                    .expect("build request"),
            )
            .await
            .expect("call endpoint")
    }

    async fn body_json(response: axum::response::Response) -> serde_json::Value {
        let bytes = axum::body::to_bytes(response.into_body(), 64 * 1024)
            .await
            .expect("read response body");
        serde_json::from_slice(&bytes).expect("parse response body")
    }

    #[tokio::test]
    async fn creates_the_folder_under_home_and_answers_its_path() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state(Vec::new());

        let response = call(router(&state), home.path(), "new proj").await;

        assert_eq!(response.status(), StatusCode::CREATED);
        assert_eq!(
            body_json(response).await,
            serde_json::json!({ "path": home.path().join("new proj").to_string_lossy() })
        );
        assert!(home.path().join("new proj").is_dir());
        Ok(())
    }

    #[tokio::test]
    async fn rejects_names_that_are_not_one_folder_segment() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state(Vec::new());

        for name in ["", "   ", ".", "..", "a/b", "nested/path/seg"] {
            let response = call(router(&state), home.path(), name).await;
            assert_eq!(response.status(), StatusCode::BAD_REQUEST, "name {name:?}");
            let body = body_json(response).await;
            assert_eq!(body["error"], "validation_failed", "name {name:?}");
        }
        Ok(())
    }

    #[tokio::test]
    async fn answers_conflict_when_the_target_already_exists() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state(Vec::new());
        std::fs::create_dir(home.path().join("taken"))?;

        let response = call(router(&state), home.path(), "taken").await;

        assert_eq!(response.status(), StatusCode::CONFLICT);
        let body = body_json(response).await;
        assert_eq!(body["error"], "directory_exists");
        assert!(body["message"]
            .as_str()
            .unwrap_or_default()
            .contains("taken"));
        Ok(())
    }

    #[tokio::test]
    async fn refuses_parents_outside_home_or_missing() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state(Vec::new());
        let outside = tempfile::tempdir()?;

        let response = call(router(&state), outside.path(), "proj").await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        assert_eq!(body_json(response).await["error"], "create_failed");

        let response = call(router(&state), &home.path().join("missing"), "proj").await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        assert!(!home.path().join("proj").exists());
        Ok(())
    }

    #[tokio::test]
    async fn read_only_mode_refuses_the_create() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state_configured(Vec::new(), |s| {
            s.read_only = true;
        });

        let response = call(router(&state), home.path(), "proj").await;

        assert_eq!(response.status(), StatusCode::FORBIDDEN);
        assert_eq!(body_json(response).await["error"], "read_only");
        assert!(!home.path().join("proj").exists());
        Ok(())
    }

    #[tokio::test]
    async fn cityhall_mode_refuses_the_create() -> anyhow::Result<()> {
        let home = tempfile::tempdir()?;
        let _guard = crate::session::test_support::isolate_app_dir_at(home.path());
        let state = crate::server::test_support::build_test_app_state_cityhall(Vec::new());

        let response = call(router(&state), home.path(), "proj").await;

        assert_eq!(response.status(), StatusCode::FORBIDDEN);
        assert_eq!(body_json(response).await["error"], "cityhall_mode");
        assert!(!home.path().join("proj").exists());
        Ok(())
    }
}
