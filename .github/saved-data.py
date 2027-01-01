"""Fills Aether's database with one of everything the owner could have saved, and later checks that all of it is still there.

    python saved-data.py fill <aether.db>            after Aether has closed
    python saved-data.py check <before.db> <aether.db>

`before.db` is a copy from after it was filled. Everything in it is made up."""

import sqlite3
import sys

NOW = 1_798_700_000_000
DATE = '2026-12-30T12:00:00.000Z'

# What can be fetched again or is only a record of connections. Anything else is the owner's, including tables added later.
FETCHED = {'price', 'store_progress', 'about', 'news', 'maker', 'game_news', 'activity', 'store_total', 'sqlite_sequence'}

SAVED = {
    'setting': [
        ('theme', '{"matchWindows":false,"theme":"plum","dark":"plum","light":"rose","own":{"bg":"#101820","panel":"#1c2833","ink":"#f2f4f5","mute":"#a9b4bd","pri":"#f2aa4c"}}'),
        ('seasonal', 'false'), ('zoom', '110'), ('online', 'false'), ('show_accounts', 'false'),
        ('profile', '{"name":"Marlowe","picture":null,"own_added":1798000000000}'), ('showcased', '"v99.0"'),
        ('viewed', '["steam:620","gog:40"]'), ('menu_sounds', 'true'), ('stardust_since', '1798700000000'),
        ('guessing', '{"day":"2026-12-31","game":"steam:10","guesses":["steam:20","steam:10"],"state":"solved","streak":3,"best":5,"solved":"2026-12-31"}'),
        # Every badge, because Aether writes down any it finds have been earned.
        ('badges', '{"days-3":"2026-12-30T20:00:00.000Z","days-30":"2026-12-30T20:00:00.000Z","days-7":"2026-12-30T20:00:00.000Z","early":"2026-12-30T20:00:00.000Z","finished-1":"2026-12-30T20:00:00.000Z","finished-5":"2026-12-30T20:00:00.000Z","games-10":"2026-12-30T20:00:00.000Z","games-25":"2026-12-30T20:00:00.000Z","games-50":"2026-12-30T20:00:00.000Z","hours-100":"2026-12-30T20:00:00.000Z","hours-1000":"2026-12-30T20:00:00.000Z","hours-500":"2026-12-30T20:00:00.000Z","late":"2026-12-30T20:00:00.000Z","one-game-100":"2026-12-30T20:00:00.000Z","stores-3":"2026-12-30T20:00:00.000Z","unlocked-250":"2026-12-30T20:00:00.000Z","unlocked-50":"2026-12-30T20:00:00.000Z"}'),
    ],
    'account': [('steam', '76561197960265738', 'Made up', b'not a real key', DATE)],
    'owned': [('steam', '76561197960265738', '20', 'Not installed', 90, 30, DATE)],
    'session': [('steam:10', NOW, NOW + 3_600_000, 3600, 1, 'steam:10', 'Made-up game 1')],
    'session_day': [('steam:10', NOW, '2026-12-31', 3600)],
    'missed': [('steam:10', 'Made-up game 1', NOW - 90_000_000, NOW - 86_400_000, 45)],
    'recap': [('2026-11', '{}')],
    'favourite': [('steam:10',), ('epic:not-here-now',)],
    'collection': [
        (7, 'Kept through updates', 1, None, 'teal', 'heart'),
        (8, 'Smart one', 2, '{"installed":true,"played":"never","stores":["steam"],"tags":[]}', None, None),
    ],
    'collection_copy': [(7, 'steam:10')],
    'wish': [(3, 'Wanted', 1999, 'price', 1000, 1000, 0, 0)],
    'wish_copy': [(3, 'steam', '620', 'Wanted', 'https://store.steampowered.com/app/620/', None, None, DATE)],
    'hidden_copy': [('steam:30',)],
    'pinned_copy': [('steam:20',)],
    'listed_copy': [('next', 'steam:10', 0), ('next', 'epic:not-here-now', 1), ('top', 'steam:20', 0)],
    'seen_copy': [('steam:10', None), ('steam:20', NOW)],
    'seen_source': [('steam here',)],
    'joined_copy': [('steam:40', 1), ('gog:40', 1)],
    'trophy': [('steam:10', DATE, 40)],
    'stardust': [('steam:10', 'MADE_UP', 40, 12.5, 0), ('steam:10', 'NOT_KNOWN_YET', 400, None, 1)],
    'nimbus_item': [('beanie', 150, 1), ('plant', 150, 0)],
    'review': [(4, 'Made up', 9, 'The first line.\n\nAnd another.', NOW, NOW + 1), (5, 'Only rated', 3, '', NOW, NOW)],
    'review_copy': [('steam:10', 4), ('epic:not-here-now', 5)],
    'hidden_store': [('gog',)],
    'own_file': [
        (1, 'D:\\Games\\Moth\\Moth.exe', 'A file they added', 'game', '-windowed', 'made-up-cover', 0),
        (2, 'D:\\Tools\\Paint.exe', 'One they removed', 'app', '', None, 1),
    ],
}


def tables(db):
    names = [name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")]
    return [name for name in names if name not in FETCHED]


def rows(db, table, columns=None):
    columns = columns or [column[1] for column in db.execute(f'PRAGMA table_info({table})')]
    names = ', '.join(f'"{column}"' for column in columns)
    return columns, set(db.execute(f'SELECT {names} FROM {table}'))


def fill(file):
    db = sqlite3.connect(file)
    there = tables(db)
    for table, saved in SAVED.items():
        # The Aether that is out now may be from before a table was added.
        if table not in there:
            continue
        # It may also be from before a column was added. New columns always go at the end.
        columns = [column[1] for column in db.execute(f'PRAGMA table_info({table})')]
        for row in saved:
            names = ', '.join(f'"{column}"' for column in columns[:len(row)])
            row = row[:len(columns)]
            db.execute(f"INSERT OR REPLACE INTO {table} ({names}) VALUES ({', '.join('?' * len(row))})", row)
    # A new table needs something in it here too, or an update could lose it unnoticed.
    empty = [table for table in tables(db) if not rows(db, table)[1]]
    if empty:
        sys.exit(f"Add something made up to SAVED in saved-data.py for: {', '.join(empty)}")
    db.commit()
    print(f'Saved one of everything, in {len(tables(db))} tables.')


def check(before, after):
    old, new = sqlite3.connect(before), sqlite3.connect(after)
    lost = []
    for table in tables(old):
        columns, was = rows(old, table)
        now = rows(new, table, columns)[1]
        lost += [f'{table}: {row}' for row in was - now]
    version = [db.execute('PRAGMA user_version').fetchone()[0] for db in (old, new)]
    if lost:
        sys.exit('The update lost or changed:\n' + '\n'.join(lost))
    print(f'OK: everything saved is still there. The database went from version {version[0]} to {version[1]}.')


{'fill': fill, 'check': check}[sys.argv[1]](*sys.argv[2:])
