//! Native browser panel: a child webview placed over the right panel.
//!
//! The React side owns layout. It reports the rectangle of its placeholder
//! and this module moves a real webview there, so any page loads (an iframe
//! cannot show sites that forbid framing).
//!
//! Isolation: pages get their own data store, may only use http(s), and can
//! never navigate to the app's own origin, which is the only origin allowed to
//! call Tauri commands.

use serde::Serialize;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::time::Duration;
use tauri::webview::{PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl};

const EVENT: &str = "sandwalk://browser-panel";
/// Fixed id of the panel's own cookie and storage jar (macOS 14+).
const DATA_STORE_ID: [u8; 16] = *b"sandwalk-browser";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PanelEvent {
    id: String,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

fn panel_label(window_label: &str, id: &str) -> String {
    let clean: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(64)
        .collect();
    format!("browser-{window_label}-{clean}")
}

fn parse_page_url(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw.trim()).map_err(|_| "Enter a valid web address.".to_string())?;
    match url.scheme() {
        "http" | "https" => Ok(url),
        _ => Err("Only http and https pages can be opened.".to_string()),
    }
}

fn is_loopback(host: Option<&str>) -> bool {
    matches!(host, Some("localhost" | "127.0.0.1" | "[::1]" | "::1"))
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.scheme() == b.scheme()
        && a.port_or_known_default() == b.port_or_known_default()
        && (a.host_str() == b.host_str()
            || (is_loopback(a.host_str()) && is_loopback(b.host_str())))
}

fn navigation_allowed(url: &Url, app_origin: Option<&Url>) -> bool {
    match url.scheme() {
        "http" | "https" => app_origin.map_or(true, |origin| !same_origin(url, origin)),
        // Frames inside a page use these; none of them can reach the app.
        "about" | "blob" | "data" => true,
        _ => false,
    }
}

/// A dev server that is not running fails without a trace in the webview,
/// which just keeps the previous page. Check the port first so the user is
/// told. Only for this computer; other hosts are left to the webview.
fn local_server_answers(url: &Url) -> bool {
    if !is_loopback(url.host_str()) {
        return true;
    }
    let Some(port) = url.port_or_known_default() else {
        return true;
    };
    let host = url.host_str().unwrap_or("localhost").trim_matches(|c| c == '[' || c == ']');
    let addresses: Vec<SocketAddr> = match (host, port).to_socket_addrs() {
        Ok(found) => found.collect(),
        Err(_) => return false,
    };
    addresses
        .iter()
        .any(|address| TcpStream::connect_timeout(address, Duration::from_millis(700)).is_ok())
}

fn emit(app: &AppHandle, target: &str, event: PanelEvent) {
    let _ = app.emit_to(target, EVENT, event);
}

fn find_panel(window: &tauri::Window, id: &str) -> Option<tauri::Webview> {
    window
        .app_handle()
        .get_webview(&panel_label(window.label(), id))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn browser_panel_open(
    window: tauri::Window,
    webview: tauri::Webview,
    id: String,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let target = parse_page_url(&url)?;
    let app_origin = webview.url().ok();
    if !navigation_allowed(&target, app_origin.as_ref()) {
        return Err("This address belongs to Sandwalk itself and cannot be opened here.".into());
    }
    if !local_server_answers(&target) {
        let port = target.port_or_known_default().unwrap_or(80);
        return Err(format!(
            "Nothing is answering on port {port} of this computer. Is the server running?"
        ));
    }
    let position = LogicalPosition::new(x, y);
    let size = LogicalSize::new(width.max(1.0), height.max(1.0));

    if let Some(existing) = find_panel(&window, &id) {
        existing.set_position(position).map_err(|e| e.to_string())?;
        existing.set_size(size).map_err(|e| e.to_string())?;
        existing.navigate(target).map_err(|e| e.to_string())?;
        return existing.show().map_err(|e| e.to_string());
    }

    let app = window.app_handle().clone();
    let owner = webview.label().to_string();
    let label = panel_label(window.label(), &id);

    let nav_app = app.clone();
    let nav_owner = owner.clone();
    let nav_id = id.clone();
    let load_owner = owner.clone();
    let load_id = id.clone();
    let title_owner = owner;
    let title_id = id;

    let builder = WebviewBuilder::new(label, WebviewUrl::External(target))
        .data_store_identifier(DATA_STORE_ID)
        .on_navigation(move |next| {
            let allowed = navigation_allowed(next, app_origin.as_ref());
            if !allowed && matches!(next.scheme(), "http" | "https") {
                emit(
                    &nav_app,
                    &nav_owner,
                    PanelEvent {
                        id: nav_id.clone(),
                        kind: "blocked",
                        url: Some(next.to_string()),
                        title: None,
                    },
                );
            }
            allowed
        })
        .on_page_load(move |panel, payload| {
            let kind = match payload.event() {
                PageLoadEvent::Started => "loading",
                PageLoadEvent::Finished => "loaded",
            };
            emit(
                panel.app_handle(),
                &load_owner,
                PanelEvent {
                    id: load_id.clone(),
                    kind,
                    url: Some(payload.url().to_string()),
                    title: None,
                },
            );
        })
        .on_document_title_changed(move |panel, title| {
            emit(
                panel.app_handle(),
                &title_owner,
                PanelEvent {
                    id: title_id.clone(),
                    kind: "title",
                    url: None,
                    title: Some(title),
                },
            );
        });

    window
        .add_child(builder, position, size)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_panel_set_bounds(
    window: tauri::Window,
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let Some(panel) = find_panel(&window, &id) else {
        return Ok(());
    };
    panel
        .set_position(LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    panel
        .set_size(LogicalSize::new(width.max(1.0), height.max(1.0)))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_panel_set_visible(
    window: tauri::Window,
    id: String,
    visible: bool,
) -> Result<(), String> {
    let Some(panel) = find_panel(&window, &id) else {
        return Ok(());
    };
    if visible {
        panel.show().map_err(|e| e.to_string())
    } else {
        panel.hide().map_err(|e| e.to_string())
    }
}

/// `action` is one of `back`, `forward`, `reload`, `pick`.
#[tauri::command]
pub async fn browser_panel_action(
    window: tauri::Window,
    id: String,
    action: String,
) -> Result<(), String> {
    let Some(panel) = find_panel(&window, &id) else {
        return Ok(());
    };
    match action.as_str() {
        "back" => panel.eval("history.back()").map_err(|e| e.to_string()),
        "forward" => panel.eval("history.forward()").map_err(|e| e.to_string()),
        "reload" => panel.reload().map_err(|e| e.to_string()),
        "pick" => panel
            .eval(
                "document.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();var t=e.target;if(!t)return;var text=(t.innerText||'').trim().slice(0,80);var sel=t.id?('#'+t.id):t.tagName.toLowerCase();document.title='SANDWALK_PICK:'+JSON.stringify({tag:t.tagName,text:text,selector:sel});},{once:true,capture:true});",
            )
            .map_err(|e| e.to_string()),
        _ => Err(format!("Unknown browser action: {action}")),
    }
}

#[tauri::command]
pub async fn browser_panel_close(window: tauri::Window, id: String) -> Result<(), String> {
    match find_panel(&window, &id) {
        Some(panel) => panel.close().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(raw: &str) -> Url {
        Url::parse(raw).unwrap()
    }

    #[test]
    fn only_web_pages_can_be_opened() {
        assert!(parse_page_url("https://example.com").is_ok());
        assert!(parse_page_url("http://127.0.0.1:5173/").is_ok());
        assert!(parse_page_url("file:///etc/passwd").is_err());
        assert!(parse_page_url("tauri://localhost").is_err());
        assert!(parse_page_url("not a url").is_err());
    }

    #[test]
    fn the_app_origin_is_never_reachable() {
        let dev = url("http://127.0.0.1:1420/index.html");
        assert!(!navigation_allowed(&url("http://127.0.0.1:1420/x"), Some(&dev)));
        assert!(!navigation_allowed(&url("http://localhost:1420/"), Some(&dev)));
        assert!(navigation_allowed(&url("http://localhost:5173/"), Some(&dev)));
        assert!(navigation_allowed(&url("https://example.com/"), Some(&dev)));

        let packaged = url("tauri://localhost/index.html");
        assert!(!navigation_allowed(&url("tauri://localhost/"), Some(&packaged)));
        assert!(navigation_allowed(&url("http://localhost:3000/"), Some(&packaged)));
    }

    #[test]
    fn other_schemes_are_refused() {
        assert!(!navigation_allowed(&url("file:///tmp/a.html"), None));
        assert!(!navigation_allowed(&url("javascript:alert(1)"), None));
        assert!(navigation_allowed(&url("about:blank"), None));
    }

    #[test]
    fn a_stopped_local_server_is_noticed() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        assert!(local_server_answers(&url(&format!("http://127.0.0.1:{port}/"))));
        drop(listener);
        assert!(!local_server_answers(&url(&format!("http://127.0.0.1:{port}/"))));
        // Other hosts are never probed.
        assert!(local_server_answers(&url("https://example.invalid/")));
    }

    #[test]
    fn labels_keep_only_safe_characters() {
        assert_eq!(panel_label("main", "ab/c:1-2_3"), "browser-main-abc1-2_3");
    }
}
