//! Reads from the Windows registry and never changes it.

use std::collections::HashMap;

/// One key, with its text values by lower-case name.
#[derive(Debug, Clone, Default)]
pub struct RegistryKey {
    pub name: String,
    pub values: HashMap<String, String>,
}

impl RegistryKey {
    /// None if it isn't there or is blank.
    pub fn text(&self, name: &str) -> Option<&str> {
        self.values.get(name).map(|value| value.trim()).filter(|value| !value.is_empty())
    }
}

#[derive(Debug, Clone, Copy)]
pub enum Root {
    CurrentUser,
    ThisPc,
}

/// One text value, or None if it isn't there.
#[cfg(windows)]
pub fn value(root: Root, key: &str, name: &str) -> Option<String> {
    open(root, key)?.get_string(name).ok().filter(|value| !value.trim().is_empty())
}

/// Every key directly inside this one. None if this one isn't there.
#[cfg(windows)]
pub fn keys_in(root: Root, key: &str) -> Option<Vec<RegistryKey>> {
    let parent = open(root, key)?;
    let names = parent.keys().ok()?;
    Some(
        names
            .filter_map(|name| {
                let values = parent.open(&name).ok()?.values().ok()?.filter_map(|(name, value)| Some((name.to_lowercase(), String::try_from(value).ok()?))).collect();
                Some(RegistryKey { name, values })
            })
            .collect(),
    )
}

#[cfg(windows)]
fn open(root: Root, key: &str) -> Option<windows_registry::Key> {
    match root {
        Root::CurrentUser => windows_registry::CURRENT_USER,
        Root::ThisPc => windows_registry::LOCAL_MACHINE,
    }
    .open(key)
    .ok()
}

#[cfg(not(windows))]
pub fn value(_root: Root, _key: &str, _name: &str) -> Option<String> {
    None
}

#[cfg(not(windows))]
pub fn keys_in(_root: Root, _key: &str) -> Option<Vec<RegistryKey>> {
    None
}
