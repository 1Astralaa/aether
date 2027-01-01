//! Tells the page about things it didn't ask for, such as a file dragged over the window. The page waits for the next one,
//! because it has no permission to listen for Tauri's own events.

use std::sync::{Mutex, PoisonError};

use tauri::async_runtime::{Receiver, Sender, channel};

/// The page waiting to hear, and the last thing nobody was there to hear.
pub struct Next<T>(Mutex<(Option<Sender<T>>, Option<T>)>);

impl<T> Default for Next<T> {
    fn default() -> Self {
        Self(Mutex::new((None, None)))
    }
}

impl<T> Next<T> {
    pub fn say(&self, news: T) {
        let mut inner = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (waiting, missed) = &mut *inner;
        *missed = match waiting.take() {
            Some(page) => page.try_send(news).err().map(|error| error.into_inner()),
            None => Some(news),
        };
    }

    /// Hears the next one. Only one can wait, so if the page loads again, the one before hears nothing more.
    pub fn next(&self) -> Receiver<T> {
        let mut inner = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (page, news) = channel(1);
        match inner.1.take() {
            Some(missed) => {
                let _ = page.try_send(missed);
                inner.0 = None;
            }
            None => inner.0 = Some(page),
        }
        news
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_the_page_about_each_thing_once() {
        let drags = Next::default();
        let mut first = drags.next();
        drags.say("over");
        assert_eq!(first.blocking_recv(), Some("over"));
        // Said before the page asked again.
        drags.say("left");
        assert_eq!(drags.next().blocking_recv(), Some("left"));
        let mut before = drags.next();
        let mut now = drags.next();
        assert_eq!(before.blocking_recv(), None, "the page loaded again");
        drags.say("over");
        assert_eq!(now.blocking_recv(), Some("over"));
    }
}
