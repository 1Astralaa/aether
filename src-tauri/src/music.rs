//! The song that is playing in Spotify, or in any other program that tells Windows about it. This is what Windows' own
//! media keys use, so it needs no account, and Aether connects to nothing for it. It is only asked while the overlay is open.

#[cfg(not(windows))]
use aether_core::shared::{Song, SongButton};

#[cfg(windows)]
pub use self::windows_only::{playing, press};

#[cfg(not(windows))]
pub fn playing(_: Option<&str>) -> Option<Song> {
    None
}

#[cfg(not(windows))]
pub fn press(_: &str, _: SongButton) -> bool {
    false
}

/// What people call a program, from what Windows calls it.
#[cfg_attr(not(windows), allow(dead_code))]
fn app_name(player: &str) -> Option<String> {
    /// How each one's name starts, in small letters. Firefox gives a number for the folder it's in.
    const KNOWN: [(&str, &str); 12] = [
        ("spotify", "Spotify"),
        ("chrome", "Chrome"),
        ("msedge", "Edge"),
        ("microsoftedge", "Edge"),
        ("firefox", "Firefox"),
        ("308046b0af4a39cb", "Firefox"),
        ("brave", "Brave"),
        ("opera", "Opera"),
        ("vlc", "VLC"),
        ("itunes", "iTunes"),
        ("appleinc.applemusic", "Apple Music"),
        ("microsoft.zunemusic", "Media Player"),
    ];
    let small = player.to_lowercase();
    if let Some((_, name)) = KNOWN.iter().find(|(start, _)| small.starts_with(start)) {
        return Some((*name).into());
    }
    // Anything else is only worth showing if it's a plain file name, such as foobar2000.exe.
    let name = player.get(..small.strip_suffix(".exe")?.len())?;
    (!name.is_empty() && !name.contains(['\\', '/'])).then(|| name.into())
}

/// Which program to show first: the one already shown, then one that is playing, then Spotify, then the one Windows would choose.
#[cfg_attr(not(windows), allow(dead_code))]
fn rank(player: &str, playing: bool, shown: Option<&str>, chosen: Option<&str>) -> [bool; 4] {
    [shown == Some(player), playing, player.to_lowercase().starts_with("spotify"), chosen == Some(player)]
}

/// The kinds of picture a page can draw, from how the file starts.
#[cfg_attr(not(windows), allow(dead_code))]
fn picture_kind(file: &[u8]) -> Option<&'static str> {
    match file {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        [b'B', b'M', ..] => Some("image/bmp"),
        _ => None,
    }
}

#[cfg(windows)]
mod windows_only {
    use std::cmp::Reverse;

    use aether_core::shared::{Song, SongButton};
    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionMediaProperties as About,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::core::Result;

    use super::{app_name, picture_kind, rank};

    /// Far more than a cover needs.
    const LARGEST_PICTURE: u64 = 4 * 1024 * 1024;

    fn name(session: &Session) -> Option<String> {
        session.SourceAppUserModelId().ok().map(|name| name.to_string())
    }

    fn is_playing(session: &Session) -> bool {
        session.GetPlaybackInfo().and_then(|info| info.PlaybackStatus()).is_ok_and(|status| status == Status::Playing)
    }

    /// The song to show, staying with `shown` while that program still has one.
    pub fn playing(shown: Option<&str>) -> Option<Song> {
        let manager = Manager::RequestAsync().ok()?.join().ok()?;
        let chosen = manager.GetCurrentSession().ok().and_then(|session| name(&session));
        let mut players: Vec<_> = manager.GetSessions().ok()?.into_iter().filter_map(|session| Some((name(&session)?, session))).collect();
        players.sort_by_cached_key(|(player, session)| Reverse(rank(player, is_playing(session), shown, chosen.as_deref())));
        // A program can be there with nothing to play, such as Spotify when it has just opened.
        players.into_iter().find_map(|(player, session)| song(player, &session).ok().filter(|song| !song.title.is_empty()))
    }

    fn song(player: String, session: &Session) -> Result<Song> {
        let about = session.TryGetMediaPropertiesAsync()?.join()?;
        let can = session.GetPlaybackInfo()?.Controls()?;
        Ok(Song {
            app: app_name(&player),
            player,
            title: about.Title()?.to_string().trim().into(),
            artist: about.Artist()?.to_string().trim().into(),
            picture: picture(&about),
            playing: is_playing(session),
            can_pause: can.IsPlayPauseToggleEnabled()? || can.IsPauseEnabled()? || can.IsPlayEnabled()?,
            can_skip: can.IsNextEnabled()?,
            can_go_back: can.IsPreviousEnabled()?,
        })
    }

    fn picture(about: &About) -> Option<String> {
        let stream = about.Thumbnail().ok()?.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok().filter(|size| (1..=LARGEST_PICTURE).contains(size))?;
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        let read = reader.LoadAsync(u32::try_from(size).ok()?).ok()?.join().ok()?;
        let mut file = vec![0; read as usize];
        reader.ReadBytes(&mut file).ok()?;
        Some(format!("data:{};base64,{}", picture_kind(&file)?, STANDARD.encode(&file)))
    }

    /// False if the program has closed or didn't listen.
    pub fn press(player: &str, button: SongButton) -> bool {
        let pressed = || {
            let sessions = Manager::RequestAsync()?.join()?.GetSessions()?;
            let Some(session) = sessions.into_iter().find(|session| name(session).as_deref() == Some(player)) else { return Ok(false) };
            match button {
                SongButton::Play => session.TryTogglePlayPauseAsync(),
                SongButton::Skip => session.TrySkipNextAsync(),
                SongButton::Back => session.TrySkipPreviousAsync(),
            }?
            .join()
        };
        pressed().unwrap_or(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn says_which_program_is_playing() {
        for (player, name) in [
            ("Spotify.exe", "Spotify"),
            ("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify"),
            ("Chrome", "Chrome"),
            ("MSEdge", "Edge"),
            ("308046B0AF4A39CB", "Firefox"),
            ("foobar2000.exe", "foobar2000"),
        ] {
            assert_eq!(app_name(player).as_deref(), Some(name));
        }
        for unknown in ["", ".exe", r"C:\Music\player.exe", "Company.Thing_8wekyb3d8bbwe!App"] {
            assert_eq!(app_name(unknown), None);
        }
    }

    #[test]
    fn prefers_what_is_playing_then_spotify_and_stays_with_what_is_shown() {
        let first = |players: &[(&'static str, bool)], shown, chosen| players.iter().max_by_key(|(player, playing)| rank(player, *playing, shown, chosen)).map(|(player, _)| *player);
        assert_eq!(first(&[("Chrome", true), ("Spotify.exe", true)], None, Some("Chrome")), Some("Spotify.exe"));
        assert_eq!(first(&[("Chrome", true), ("Spotify.exe", false)], None, Some("Spotify.exe")), Some("Chrome"));
        assert_eq!(first(&[("Chrome", false), ("Spotify.exe", true)], Some("Chrome"), None), Some("Chrome"));
        assert_eq!(first(&[("vlc.exe", false), ("Chrome", false)], None, Some("vlc.exe")), Some("vlc.exe"));
    }

    #[test]
    fn only_shows_pictures() {
        assert_eq!(picture_kind(&[0xff, 0xd8, 0xff, 0xe0]), Some("image/jpeg"));
        assert_eq!(picture_kind(b"\x89PNG\r\n"), Some("image/png"));
        assert_eq!(picture_kind(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(picture_kind(b"<svg onload=x>"), None);
        assert_eq!(picture_kind(&[]), None);
    }

    /// Plays an invented song the way Spotify tells Windows about one, then finds it and presses its buttons.
    #[cfg(windows)]
    #[test]
    fn finds_a_song_that_windows_knows_about_and_skips_it() {
        use std::sync::mpsc;
        use std::time::Duration;

        use aether_core::shared::SongButton;
        use windows::Foundation::TypedEventHandler;
        use windows::Media::Playback::MediaPlayer;
        use windows::Media::{MediaPlaybackStatus, MediaPlaybackType, SystemMediaTransportControlsButton as Button, SystemMediaTransportControlsButtonPressedEventArgs as Pressed};
        use windows::core::h;

        let player = MediaPlayer::new().unwrap();
        player.CommandManager().unwrap().SetIsEnabled(false).unwrap();
        let controls = player.SystemMediaTransportControls().unwrap();
        let (tell, pressed) = mpsc::channel();
        controls
            .ButtonPressed(&TypedEventHandler::new(move |_, event: windows::core::Ref<Pressed>| {
                let _ = tell.send(event.ok()?.Button()?);
                Ok(())
            }))
            .unwrap();
        controls.SetIsEnabled(true).unwrap();
        controls.SetIsPlayEnabled(true).unwrap();
        controls.SetIsPauseEnabled(true).unwrap();
        controls.SetIsNextEnabled(true).unwrap();
        let about = controls.DisplayUpdater().unwrap();
        about.SetType(MediaPlaybackType::Music).unwrap();
        about.MusicProperties().unwrap().SetTitle(h!("Paper Lanterns")).unwrap();
        about.MusicProperties().unwrap().SetArtist(h!("The Invented Band")).unwrap();
        about.Update().unwrap();
        controls.SetPlaybackStatus(MediaPlaybackStatus::Playing).unwrap();

        // Windows takes a moment to pass it on.
        let song = (0..50)
            .find_map(|_| {
                std::thread::sleep(Duration::from_millis(100));
                playing(None).filter(|song| song.playing && song.can_skip)
            })
            .expect("Windows should say that a song is playing");
        assert_eq!((&*song.title, &*song.artist), ("Paper Lanterns", "The Invented Band"));
        assert!(song.can_pause && !song.can_go_back);
        assert!(press(&song.player, SongButton::Skip));
        assert_eq!(pressed.recv_timeout(Duration::from_secs(5)).unwrap(), Button::Next);
        assert!(press(&song.player, SongButton::Play));
        assert_eq!(pressed.recv_timeout(Duration::from_secs(5)).unwrap(), Button::Pause);
        assert!(!press("not-open.exe", SongButton::Skip));
    }
}
