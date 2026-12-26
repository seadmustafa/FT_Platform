#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{io::Write, net::{IpAddr, SocketAddr, TcpStream}, time::Duration};

/// Printerët termikë të rrjetit presin bajte ESC/POS në portën 9100. Shfletuesi nuk e hap dot një lidhje të tillë, ndaj e hap guaska.
#[tauri::command(async)]
fn print_raw(host: String, bytes: Vec<u8>) -> Result<(), String> {
    let ip: IpAddr = host.trim().parse().map_err(|_| "printer_address".to_string())?;
    // Vetëm brenda rrjetit të filialit.
    if !matches!(ip, IpAddr::V4(v4) if v4.is_private() || v4.is_loopback()) {
        return Err("printer_address".into());
    }
    let wait = Duration::from_secs(4);
    let mut stream = TcpStream::connect_timeout(&SocketAddr::new(ip, 9100), wait).map_err(|_| "printer_offline".to_string())?;
    stream.set_write_timeout(Some(wait)).map_err(|e| e.to_string())?;
    stream.write_all(&bytes).and_then(|_| stream.flush()).map_err(|_| "printer_offline".to_string())
}

fn main() {
    tauri::Builder::default().invoke_handler(tauri::generate_handler![print_raw]).run(tauri::generate_context!()).expect("arka nuk u hap");
}
