//! Made-up files in each store's layout. None of this comes from a real PC.

use std::fs;
use std::path::Path;

pub fn write(folder: &Path, name: &str, contents: impl AsRef<[u8]>) {
    let file = folder.join(name);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, contents).unwrap();
}

fn escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

pub fn library_list(folders: &[&str]) -> String {
    let entries: String =
        folders.iter().enumerate().map(|(i, folder)| format!("\"{i}\"\n{{\n\"path\"\t\t\"{}\"\n\"apps\"\n{{\n\"10\"\t\t\"1\"\n}}\n}}\n", escape(folder))).collect();
    format!("\"libraryfolders\"\n{{\n{entries}}}\n")
}

/// A Steam record of a game, with some of its values changed.
pub fn manifest(app_id: u32, name: &str, over: &[(&str, &str)]) -> String {
    let id = app_id.to_string();
    let mut values = vec![("appid", id.as_str()), ("name", name), ("StateFlags", "4"), ("LastPlayed", "0"), ("SizeOnDisk", "1048576")];
    for change in over {
        values.retain(|(key, _)| key != &change.0);
        values.push(*change);
    }
    let lines: String = values.iter().map(|(key, value)| format!("\t\"{key}\"\t\t\"{}\"\n", escape(value))).collect();
    format!("\"AppState\"\n{{\n{lines}\t\"UserConfig\"\n\t{{\n\t}}\n}}\n")
}

/// Steam's settings for one person, with the values for each app id.
pub fn local_config(apps: &[(&str, &[(&str, &str)])]) -> String {
    let apps: String = apps
        .iter()
        .map(|(id, values)| {
            let values: String = values.iter().map(|(key, value)| format!("\"{key}\" \"{value}\" ")).collect();
            format!("\"{id}\" {{ {values}}}\n")
        })
        .collect();
    format!("\"UserLocalConfigStore\"\n{{\n\"Software\" {{ \"Valve\" {{ \"Steam\" {{ \"apps\" {{\n{apps}}} }} }} }}\n}}\n")
}

/// A file in the layout described in app_types.rs.
pub fn app_info_file(apps: &[(u32, &str)]) -> Vec<u8> {
    let numbers = |values: &[u32]| -> Vec<u8> { values.iter().flat_map(|value| value.to_le_bytes()).collect() };
    let names = b"appinfo\0appid\0common\0name\0type\0";
    let data: Vec<Vec<u8>> = apps
        .iter()
        .map(|(id, kind)| {
            [
                vec![0; 20],
                vec![0],
                numbers(&[0]),
                vec![2],
                numbers(&[1, *id]),
                vec![0],
                numbers(&[2]),
                vec![1],
                numbers(&[3]),
                b"Made up\0".to_vec(),
                vec![1],
                numbers(&[4]),
                kind.as_bytes().to_vec(),
                vec![0, 8, 8, 8],
            ]
            .concat()
        })
        .collect();
    let mut offset = 0;
    let records: Vec<u8> = apps
        .iter()
        .zip(&data)
        .flat_map(|((id, _), data)| {
            let record = [numbers(&[*id, offset, data.len() as u32, 64]), vec![0; 64]].concat();
            offset += data.len() as u32;
            record
        })
        .collect();
    let count = apps.len() as u32;
    let header = [numbers(&[0x0756_442a, 1, 0, 256, count, count * 80, 5, names.len() as u32, offset]), vec![0; 8]].concat();
    [header, records, names.to_vec(), data.concat()].concat()
}

/// Writes that file under the name Steam would use.
pub fn write_app_info(steam: &Path, app_id: u32, kind: &str) {
    write(steam, &app_info_name(app_id), app_info_file(&[(app_id, kind)]));
}

pub fn app_info_name(app_id: u32) -> String {
    format!("appcache/appinfo/appinfo_{:02x}.vdf", crate::stores::steam::file_number(app_id))
}
