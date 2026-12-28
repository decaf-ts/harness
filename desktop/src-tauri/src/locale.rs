//! Interface language of the system: the language the opening window and the
//! web view see before any page is loaded. It follows the message locale
//! (`LANGUAGE`, `LC_ALL`, `LC_MESSAGES`, `LANG`), never the regional format
//! (`LC_CTYPE`, `LC_TIME`, ...), and falls back to English when the language is
//! not one the application has.

use std::env;

/// Message locale categories, in the order that decides the interface language.
const MESSAGE_KEYS: [&str; 3] = ["LC_ALL", "LC_MESSAGES", "LANG"];

/// Whether the value names the C or POSIX locale, which has no translation.
fn is_c_locale(value: &str) -> bool {
    let base = value.trim().split(['.', '@']).next().unwrap_or("");
    base.eq_ignore_ascii_case("C") || base.eq_ignore_ascii_case("POSIX")
}

/// One language tag with the codeset and modifier removed (`pt_BR.UTF-8` -> `pt-BR`).
fn normalize_tag(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let base = trimmed.split(['.', '@']).next().unwrap_or(trimmed).trim();
    if base.is_empty() || is_c_locale(base) {
        return None;
    }
    Some(base.replace('_', "-"))
}

/// Interface language computed from an environment lookup.
///
/// `LC_ALL`, `LC_MESSAGES` and `LANG` choose the message locale; a C or POSIX
/// locale disables translation. Otherwise `LANGUAGE` (a colon-separated list)
/// chooses the interface language first, as GNU gettext does, and the message
/// locale follows. Anything unreadable or unknown falls back to `en`.
pub fn interface_language_of(lookup: &dyn Fn(&str) -> Option<String>) -> String {
    let category = MESSAGE_KEYS.iter().find_map(|key| {
        lookup(key)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    });
    let Some(category) = category else {
        return "en".to_string();
    };
    if is_c_locale(&category) {
        return "en".to_string();
    }
    if let Some(list) = lookup("LANGUAGE") {
        if let Some(tag) = list.split(':').find_map(normalize_tag) {
            return tag;
        }
    }
    normalize_tag(&category).unwrap_or_else(|| "en".to_string())
}

/// Interface language of the running process.
pub fn interface_language() -> String {
    interface_language_of(&|key| env::var(key).ok())
}

/// Preferred languages handed to the web view before its page loads: the
/// primary interface language only, so a language the application does not
/// have falls back to English instead of a later preference.
pub fn preferred_languages() -> Vec<String> {
    vec![interface_language()]
}

/// Whether a language tag is Portuguese.
pub fn is_portuguese(tag: &str) -> bool {
    let lower = tag.to_ascii_lowercase();
    lower == "pt" || lower.starts_with("pt-")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn language(env: &[(&str, &str)]) -> String {
        let map: HashMap<String, String> = env
            .iter()
            .map(|(key, value)| ((*key).to_string(), (*value).to_string()))
            .collect();
        interface_language_of(&|key| map.get(key).cloned())
    }

    #[test]
    fn follows_the_interface_language_and_ignores_the_regional_format() {
        assert_eq!(
            language(&[("LC_CTYPE", "pt_BR.UTF-8"), ("LC_MESSAGES", "en_US.UTF-8"), ("LANG", "pt_BR.UTF-8")]),
            "en-US"
        );
        assert_eq!(
            language(&[("LC_CTYPE", "en_US.UTF-8"), ("LC_MESSAGES", "pt_BR.UTF-8"), ("LANG", "en_US.UTF-8")]),
            "pt-BR"
        );
        assert_eq!(language(&[("LANG", "pt_BR.UTF-8")]), "pt-BR");
        assert_eq!(language(&[]), "en");
    }

    #[test]
    fn prefers_the_language_list_and_respects_a_c_locale() {
        assert_eq!(
            language(&[("LANGUAGE", "pt_BR:en"), ("LANG", "en_US.UTF-8")]),
            "pt-BR"
        );
        assert_eq!(
            language(&[("LANGUAGE", "pt_BR:en"), ("LC_ALL", "en_US.UTF-8")]),
            "pt-BR"
        );
        assert_eq!(language(&[("LANGUAGE", "pt_BR"), ("LC_ALL", "C")]), "en");
        assert_eq!(language(&[("LANGUAGE", "pt_BR"), ("LANG", "C.UTF-8")]), "en");
        assert_eq!(language(&[("LANG", "POSIX")]), "en");
    }

    #[test]
    fn keeps_unknown_languages_for_the_page_to_fall_back_to_english() {
        assert_eq!(language(&[("LANG", "de_DE.UTF-8")]), "de-DE");
        assert_eq!(language(&[("LANG", "sr_RS@latin")]), "sr-RS");
        assert!(!is_portuguese(&language(&[("LANG", "de_DE.UTF-8")])));
        assert!(is_portuguese(&language(&[("LANG", "pt_BR.UTF-8")])));
        assert!(is_portuguese("pt"));
        assert_no_preference_beyond_primary();
    }

    fn assert_no_preference_beyond_primary() {
        let map = HashMap::from([
            ("LANGUAGE".to_string(), "de_DE:pt_BR".to_string()),
            ("LANG".to_string(), "de_DE.UTF-8".to_string()),
        ]);
        let language = interface_language_of(&|key| map.get(key).cloned());
        assert_eq!(language, "de-DE");
    }
}
