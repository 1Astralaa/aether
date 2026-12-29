import { type GameNews, type GamePost, type HomeData, type LibraryGame, type RunningGame, type StoreGame } from '../../shared/home';
import { GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { PostCard } from '../components/PostCard';
import { StoreCard } from '../components/StoreCard';
import { priceLine } from '../lib/store';
import { cheapest, checkedLine, greeting, libraryRow, storeRow, weekLine } from '../lib/home';
import { gameNewsEmpty, gameNewsNote, postsToShow } from '../lib/game-news';
import type { NamedPerson } from '../lib/people';
import type { PageId } from './pages';

interface Props {
  data: HomeData;
  now: Date;
  people: NamedPerson[];
  running: RunningGame[];
  /** Missing in the older version, which has none. */
  news?: { found: GameNews; online: boolean; asking: boolean; refresh: () => void; open: (post: GamePost) => void };
  go: (page: PageId) => void;
  open: (game: LibraryGame) => void;
  openInStore: (game: StoreGame) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

export function Home({ data, now, people, running, news, go, open, openInStore, play, install }: Props) {
  const { library, store } = data;
  const gameCount = library.filter((game) => game.kind === 'game').length;
  return (
    <main className="home">
      <div className="greeting">
        <h1>{greeting(now)}</h1>
        <p>{weekLine(library, now)}</p>
      </div>

      <GameRow
        title="From the stores"
        note={store ? checkedLine(store.checkedAt, now) : undefined}
        link={{ label: 'Open Store', go: () => go('store') }}
        empty={
          store
            ? 'Nothing new to show.'
            : 'Games you don’t own appear here once the Store has loaded. Aether needs to be Online for that.'
        }
      >
        {storeRow(store?.games ?? []).map((game) => {
          const best = cheapest(game.prices)!;
          return <StoreCard key={game.id} game={game} pence={best.pence} line={priceLine(game)} open={() => openInStore(game)} />;
        })}
      </GameRow>

      <GameRow
        title="From your library"
        link={{ label: gameCount ? `See all ${gameCount}` : 'Open library', go: () => go('library') }}
        empty="No installed games found. Games you install will appear here."
      >
        {libraryRow(library).map((game) => (
          <GameCard key={game.id} game={game} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h3" open={() => open(game)} play={() => play(game)} install={() => install(game)} />
        ))}
      </GameRow>

      {news && (
        <GameRow
          title="News about your games"
          note={gameNewsNote(news.found, now)}
          link={news.online && !news.asking ? { label: 'Refresh', go: news.refresh } : undefined}
          empty={gameNewsEmpty(news.found, news.online, news.asking)}
        >
          {postsToShow(news.found.posts, library).map(({ post, game }) => (
            <PostCard key={post.id} post={post} game={game} now={now} open={() => news.open(post)} />
          ))}
        </GameRow>
      )}
    </main>
  );
}
