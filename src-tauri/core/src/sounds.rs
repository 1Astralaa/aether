//! The sound an achievement's pop-up makes: one of Aether's own, or one from the owner's file.
//!
//! The page turns the owner's file into plain samples, so nothing here has to understand other formats.
//! Aether keeps its own copy, so the file can be moved or deleted afterwards.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::settings::Settings;
use crate::shared::{ActionResult, Sound, SoundChoice};

/// Samples a second, for each of the two sides.
const RATE: u32 = 44_100;
/// Two sides, of two bytes each.
const FRAME: u32 = 4;
/// As long as a pop-up shows.
const LONGEST: usize = 6 * (RATE * FRAME) as usize;
/// `LONGEST` as the page sends it.
const LONGEST_SENT: usize = LONGEST.div_ceil(3) * 4;
const HEADER: usize = 44;
const LONGEST_NAME: usize = 60;

pub struct Sounds {
    settings: Arc<Settings>,
    /// The copy of the owner's own sound.
    own: PathBuf,
}

impl Sounds {
    /// `folder` is where Aether keeps its own files.
    pub fn new(settings: Arc<Settings>, folder: &Path) -> Self {
        Self { settings, own: folder.join("own-sound.wav") }
    }

    pub fn choose(&self, chosen: Sound) -> ActionResult {
        if chosen == Sound::Own && self.read_own().is_none() {
            return ActionResult::failed("Aether can’t find its copy of your sound. Choose the file again.");
        }
        self.settings.save_sound(SoundChoice { chosen, ..self.settings.sound() })
    }

    /// Keeps the owner's own sound and chooses it. `samples` is base64 of 16-bit stereo at `RATE`.
    pub fn add(&self, name: &str, samples: &str) -> ActionResult {
        let name = tidy(name);
        let samples = if samples.len() <= LONGEST_SENT { STANDARD.decode(samples).unwrap_or_default() } else { Vec::new() };
        if name.is_empty() || !fits(samples.len()) {
            return ActionResult::failed("Aether couldn’t use that sound. Try a different file.");
        }
        // Written beside the old one first, so that a full disk can't leave half a sound.
        let new = self.own.with_extension("new");
        if fs::write(&new, wav(&samples)).and_then(|()| fs::rename(&new, &self.own)).is_err() {
            return ActionResult::failed("Aether couldn’t save that sound. Check that your disk has space, then try again.");
        }
        self.settings.save_sound(SoundChoice { chosen: Sound::Own, own: Some(name), ..self.settings.sound() })
    }

    /// `volume` is out of 100.
    pub fn set_volume(&self, volume: u8) -> ActionResult {
        if volume > 100 {
            return ActionResult::failed("Aether can’t use that volume. Choose one up to 100%.");
        }
        self.settings.save_sound(SoundChoice { volume, ..self.settings.sound() })
    }

    /// The chosen one at the chosen volume, as a whole .wav file. It is Tap if the owner's own has gone or is damaged.
    pub fn chosen(&self) -> Vec<u8> {
        let choice = self.settings.sound();
        let mut file = match choice.chosen {
            Sound::Own => self.read_own().unwrap_or_else(|| TAP.to_vec()),
            Sound::Tap => TAP.to_vec(),
            Sound::Glass => include_bytes!("../../../assets/sounds/glass.wav").to_vec(),
            Sound::Velvet => include_bytes!("../../../assets/sounds/velvet.wav").to_vec(),
            Sound::Dawn => include_bytes!("../../../assets/sounds/dawn.wav").to_vec(),
        };
        let volume = f32::from(choice.volume.min(100)) / 100.0;
        for sample in file[HEADER..].as_chunks_mut::<2>().0 {
            *sample = ((f32::from(i16::from_le_bytes(*sample)) * volume) as i16).to_le_bytes();
        }
        file
    }

    /// Only if it is just as Aether wrote it, because Windows is given it as it is.
    fn read_own(&self) -> Option<Vec<u8>> {
        let size = usize::try_from(fs::metadata(&self.own).ok()?.len()).ok()?;
        if size > HEADER + LONGEST {
            return None;
        }
        let file = fs::read(&self.own).ok()?;
        let samples = file.get(HEADER..)?;
        (fits(samples.len()) && file[..HEADER] == header(samples.len())).then_some(file)
    }
}

const TAP: &[u8] = include_bytes!("../../../assets/sounds/tap.wav");

fn fits(length: usize) -> bool {
    (1..=LONGEST).contains(&length) && length.is_multiple_of(FRAME as usize)
}

fn tidy(name: &str) -> String {
    let name: String = name.chars().filter(|letter| !letter.is_control()).take(LONGEST_NAME).collect();
    name.trim().to_owned()
}

fn wav(samples: &[u8]) -> Vec<u8> {
    [&header(samples.len()), samples].concat()
}

/// What goes before `length` bytes of samples in a .wav file. `length` is at most `LONGEST`.
fn header(length: usize) -> [u8; HEADER] {
    let length = u32::try_from(length).unwrap_or_default();
    let parts: [&[u8]; 13] = [
        b"RIFF",
        &(length + 36).to_le_bytes(),
        b"WAVE",
        b"fmt ",
        &16_u32.to_le_bytes(),
        // Plain samples, on two sides.
        &1_u16.to_le_bytes(),
        &2_u16.to_le_bytes(),
        &RATE.to_le_bytes(),
        &(RATE * FRAME).to_le_bytes(),
        &(FRAME as u16).to_le_bytes(),
        &16_u16.to_le_bytes(),
        b"data",
        &length.to_le_bytes(),
    ];
    let mut header = [0; HEADER];
    header.copy_from_slice(&parts.concat());
    header
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Database;

    fn sounds(folder: &Path) -> Sounds {
        let db = Database::open(&folder.join("test.db")).unwrap();
        Sounds::new(Arc::new(Settings::new(db)), folder)
    }

    /// So that a test can compare whole files.
    fn full(sounds: Sounds) -> Sounds {
        assert!(sounds.set_volume(100).ok);
        sounds
    }

    #[test]
    fn changes_the_volume_and_starts_it_low() {
        let folder = tempfile::tempdir().unwrap();
        let sounds = sounds(folder.path());
        assert!(sounds.add("Horn", &STANDARD.encode([0xe8, 0x03, 0x18, 0xfc])).ok);
        // 1000 and -1000.
        for (volume, left, right) in [(40, 400_i16, -400_i16), (100, 1000, -1000), (0, 0, 0)] {
            if volume != 40 {
                assert!(sounds.set_volume(volume).ok);
            }
            assert_eq!(sounds.chosen(), wav(&[left.to_le_bytes(), right.to_le_bytes()].concat()));
        }
        assert!(!sounds.set_volume(101).ok);
        assert_eq!(sounds.settings.sound(), SoundChoice { chosen: Sound::Own, own: Some("Horn".into()), volume: 0 });
    }

    #[test]
    fn starts_with_tap_and_remembers_another() {
        let folder = tempfile::tempdir().unwrap();
        assert_eq!(full(sounds(folder.path())).chosen(), TAP);
        assert!(sounds(folder.path()).choose(Sound::Dawn).ok);
        assert_eq!(sounds(folder.path()).settings.sound(), SoundChoice { chosen: Sound::Dawn, own: None, volume: 100 });
    }

    #[test]
    fn has_a_different_whole_sound_for_each_name() {
        let folder = tempfile::tempdir().unwrap();
        let sounds = sounds(folder.path());
        let mut all = Vec::new();
        for sound in [Sound::Tap, Sound::Glass, Sound::Velvet, Sound::Dawn] {
            assert!(sounds.choose(sound).ok);
            let file = sounds.chosen();
            assert_eq!(file[..HEADER], header(file.len() - HEADER));
            assert!(!all.contains(&file));
            all.push(file);
        }
    }

    #[test]
    fn keeps_the_owners_own_sound() {
        let folder = tempfile::tempdir().unwrap();
        let samples = [1, 2, 3, 4, 5, 6, 7, 8];
        assert!(sounds(folder.path()).add(" Horn\n ", &STANDARD.encode(samples)).ok);
        let again = sounds(folder.path());
        assert_eq!(again.settings.sound(), SoundChoice { chosen: Sound::Own, own: Some("Horn".into()), volume: 40 });
        assert!(again.set_volume(100).ok);
        assert_eq!(again.chosen(), wav(&samples));
        // It is still there after trying one of Aether's.
        assert!(again.choose(Sound::Glass).ok && again.choose(Sound::Own).ok);
        assert_eq!(again.chosen(), wav(&samples));
    }

    #[test]
    fn turns_down_what_is_not_a_sound() {
        let folder = tempfile::tempdir().unwrap();
        let sounds = sounds(folder.path());
        let longest = STANDARD.encode(vec![0; LONGEST]);
        let too_long = STANDARD.encode(vec![0; LONGEST + 4]);
        for (name, samples) in [("Horn", ""), ("Horn", "not base64!"), ("Horn", "AAAA"), ("Horn", &too_long), (" ", &longest)] {
            assert!(!sounds.add(name, samples).ok);
        }
        assert!(!sounds.choose(Sound::Own).ok);
        assert_eq!(sounds.settings.sound(), SoundChoice::default());
        assert!(sounds.add("Horn", &longest).ok);
    }

    #[test]
    fn plays_tap_if_the_owners_own_is_damaged_or_gone() {
        let folder = tempfile::tempdir().unwrap();
        let sounds = full(sounds(folder.path()));
        assert!(sounds.add("Horn", &STANDARD.encode([0; 8])).ok);
        let mut cut_short = wav(&[0; 8]);
        cut_short.truncate(HEADER + 4);
        for damaged in [&b"RIFF"[..], &cut_short, &[]] {
            fs::write(&sounds.own, damaged).unwrap();
            assert_eq!(sounds.chosen(), TAP);
        }
        fs::remove_file(&sounds.own).unwrap();
        assert_eq!(sounds.chosen(), TAP);
    }
}
