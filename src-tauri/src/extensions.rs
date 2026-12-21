//! Open-Core build boundary for optional private extensions.
//!
//! Public MIT builds compile with default features (`edition() == "oss"`).
//! Official commercial/freemium builds enable `--features pro` with private
//! modules mounted outside the public repository (`/pro/tauri`).

pub const fn current_edition() -> &'static str {
    if cfg!(feature = "pro") {
        "pro"
    } else {
        "oss"
    }
}

pub const fn has_pro_extensions() -> bool {
    cfg!(feature = "pro")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edition_matches_compile_time_feature_flag() {
        #[cfg(not(feature = "pro"))]
        {
            assert_eq!(current_edition(), "oss");
            assert!(!has_pro_extensions());
        }

        #[cfg(feature = "pro")]
        {
            assert_eq!(current_edition(), "pro");
            assert!(has_pro_extensions());
        }
    }
}
