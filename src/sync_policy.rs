//! Limites do transporte da conta, compartilhados pelo Hub e pelo Studio.
use serde_json::Value;

pub fn shared(key: &str) -> bool {
    matches!(
        key,
        "convOrder" | "projects" | "pauseAutomations" | "prompts" | "tags"
    ) || key.starts_with("c-")
        || key
            .strip_prefix("port-")
            .is_some_and(|id| id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit()))
}

const LOCAL: &[&str] = &["approval", "autoApprove", "trustComputer", "confirmChanges"];

pub fn localize(chat: &mut Value, original: &Value) {
    let Some(obj) = chat.as_object_mut() else {
        return;
    };
    for &field in LOCAL {
        if let Some(v) = original.get(field) {
            obj.insert(field.into(), v.clone());
        } else {
            obj.remove(field);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn portable_boundaries() {
        for k in [
            "settings",
            "bots",
            "memory",
            "sel",
            "personas",
            "schedules",
            "port-other-123",
            "unknown",
        ] {
            assert!(!shared(k));
        }
        assert!(shared("port-0123456789abcdef0123456789abcdef"));
        let mut chat = json!({"approval":"never","autoApprove":true,"messages":[]});
        localize(&mut chat, &json!({"approval":"all"}));
        assert_eq!(chat, json!({"approval":"all","messages":[]}));
    }
}
