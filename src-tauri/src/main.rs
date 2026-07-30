// ResumoSelect is a graphical desktop application. Keep the Windows console
// hidden in both debug/test builds and release builds so launching the app never
// opens an additional Command Prompt window.
#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

fn main() {
    resumoselect_lib::run()
}
