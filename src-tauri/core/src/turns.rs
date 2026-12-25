//! Ways for several parts of the interface to ask for the same thing at once.

use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};

/// Takes a lock even if something failed while holding it. Everything kept behind one is replaced whole, so it is still sound.
pub fn lock<T: ?Sized>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn wait<'a, T>(changed: &Condvar, guard: MutexGuard<'a, T>) -> MutexGuard<'a, T> {
    changed.wait(guard).unwrap_or_else(PoisonError::into_inner)
}

/// Work that is shared: anyone who asks while it is running gets the same answer instead of starting it again.
pub struct Shared<T> {
    state: Mutex<State<T>>,
    changed: Condvar,
}

struct State<T> {
    running: bool,
    finished: u64,
    last: Option<T>,
}

impl<T> Default for Shared<T> {
    fn default() -> Self {
        Self { state: Mutex::new(State { running: false, finished: 0, last: None }), changed: Condvar::new() }
    }
}

impl<T: Clone> Shared<T> {
    pub fn run(&self, work: impl FnOnce() -> T) -> T {
        let mut state = lock(&self.state);
        while state.running {
            let before = state.finished;
            state = wait(&self.changed, state);
            if state.finished != before
                && let Some(last) = &state.last
            {
                return last.clone();
            }
        }
        state.running = true;
        drop(state);
        // Lets the others carry on even if the work fails.
        let _ended = Ended(self);
        let answer = work();
        let mut state = lock(&self.state);
        state.finished += 1;
        state.last = Some(answer.clone());
        answer
    }

    /// Waits for work that is already running, if there is any.
    pub fn settle(&self) {
        let mut state = lock(&self.state);
        let before = state.finished;
        while state.running && state.finished == before {
            state = wait(&self.changed, state);
        }
    }
}

struct Ended<'a, T>(&'a Shared<T>);

impl<T> Drop for Ended<'_, T> {
    fn drop(&mut self) {
        lock(&self.0.state).running = false;
        self.0.changed.notify_all();
    }
}

/// Does the same to each item, up to `at_once` at a time, and keeps their order.
pub fn each<T: Sync, R: Send>(items: &[T], at_once: usize, work: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let size = items.len().div_ceil(at_once.max(1)).max(1);
    std::thread::scope(|scope| {
        let work = &work;
        let parts: Vec<_> = items.chunks(size).map(|part| scope.spawn(move || part.iter().map(work).collect::<Vec<_>>())).collect();
        parts.into_iter().flat_map(|part| part.join().unwrap_or_else(|failure| std::panic::resume_unwind(failure))).collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    #[test]
    fn work_asked_for_twice_at_once_is_done_once() {
        let (shared, times) = (Shared::default(), AtomicUsize::new(0));
        let ask = || {
            shared.run(|| {
                std::thread::sleep(Duration::from_millis(100));
                times.fetch_add(1, Ordering::SeqCst) + 1
            })
        };
        std::thread::scope(|scope| {
            let first = scope.spawn(ask);
            std::thread::sleep(Duration::from_millis(30));
            let second = scope.spawn(ask);
            assert_eq!((first.join().unwrap(), second.join().unwrap()), (1, 1));
        });
        assert_eq!(ask(), 2);
    }

    #[test]
    fn keeps_the_order() {
        let numbers: Vec<usize> = (0..50).collect();
        assert_eq!(each(&numbers, 7, |n| n * 2), numbers.iter().map(|n| n * 2).collect::<Vec<_>>());
        assert_eq!(each(&[] as &[usize], 7, |n| n * 2), Vec::<usize>::new());
    }
}
