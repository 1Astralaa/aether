import { STORE_NAMES, type StoreId, type StoreNews } from '../../shared/home';
import { ChangeList } from '../components/ChangeList';
import { Cover } from '../components/Cover';
import { GameRow } from '../components/GameRow';
import { LATEST_UPDATE, versionDate } from '../lib/changelog';
import { money, timeLine } from '../lib/home';
import { emptyLine, endDay, newsCheckedAt, percentOff, saleNote, saleTitle } from '../lib/news';

interface Props {
  news: StoreNews[];
  now: Date;
  online: boolean;
  /** Whether an answer from the stores is on its way. */
  asking: boolean;
  refresh: () => void;
  openChangelog: () => void;
  /** Starts Nimbus showing the newest update again. */
  showMe: () => void;
  openSale: (store: StoreId) => void;
  openGame: (store: StoreId, gameId: string) => void;
}

/** Aether's own newest update. It comes with the app, so it changes with each update and needs no connection. */
function LatestUpdate({ openChangelog, showMe }: Pick<Props, 'openChangelog' | 'showMe'>) {
  const { version, date, summary } = LATEST_UPDATE;
  const full = 'changes' in LATEST_UPDATE ? LATEST_UPDATE : null;
  const changes = 'changes' in LATEST_UPDATE ? LATEST_UPDATE.changes : { [LATEST_UPDATE.kind]: [summary] };
  return (
    <section className="latest-update" aria-labelledby="latest-update">
      {full && <img src={full.screenshot.src} alt="" draggable={false} />}
      <div>
        <div className="row-head">
          <h2 id="latest-update">
            Aether {version}
            {full && `: ${full.name}`}
          </h2>
          <p>
            Latest update, <time dateTime={date}>{versionDate(date)}</time>
          </p>
          <div className="row-actions">
            <button type="button" className="button" data-show="show-me" onClick={showMe}>
              Show me
            </button>
            <button type="button" className="button" onClick={openChangelog}>
              See all updates
            </button>
          </div>
        </div>
        {full && <p>{summary}</p>}
        <ChangeList changes={changes} />
      </div>
    </section>
  );
}

/** Aether's newest update, then the sales on at each store now. */
export function News({ news, now, online, asking, refresh, openChangelog, showMe, openSale, openGame }: Props) {
  const checkedAt = newsCheckedAt(news);

  const sale = (one: StoreNews) => (
    <div key={one.store} className="sale" data-banner={one.banner !== null}>
      {/* The store's name for the sale is the heading beside it. */}
      {one.banner && <img className="sale-banner" src={one.banner} alt="" draggable={false} />}
      <GameRow title={saleTitle(one)} note={saleNote(one)} link={{ label: `See all on ${STORE_NAMES[one.store]}`, go: () => openSale(one.store) }} empty={<p>{emptyLine(one, online, asking)}</p>}>
        {one.games.map((game) => (
          <li key={game.id}>
            <button type="button" className="store-card" onClick={() => openGame(one.store, game.id)}>
              <Cover src={game.cover} name={game.name} />
              <span className="card-text">
                <span className="card-name">{game.name}</span>
                <span className="card-badge sale-percent">
                  <span aria-hidden="true">−</span>
                  {percentOff(game)}%<span className="unseen"> off</span>
                </span>
                <span className="sale-price">
                  <span className="unseen">Now </span>
                  {money(game.pence)} <span className="unseen">was </span>
                  <s>{money(game.was)}</s>
                </span>
                {game.ends && <span className="card-quiet">Ends {endDay(game.ends, now)}</span>}
              </span>
            </button>
          </li>
        ))}
      </GameRow>
    </div>
  );

  return (
    <main className="wide news">
      <h1>News</h1>
      <LatestUpdate openChangelog={openChangelog} showMe={showMe} />
      <div className="store-head">
        <div>
          <h2>Store sales</h2>
          <p>Sales on at the stores now, in UK prices.{checkedAt && ` Checked ${timeLine(checkedAt, now)}.`} Choosing a game opens its store page in your browser.</p>
        </div>
        {online && (
          <button type="button" className="button" aria-disabled={asking} onClick={() => !asking && refresh()}>
            Refresh
          </button>
        )}
      </div>
      {!online && <p className="store-note">Aether is Offline. {checkedAt ? 'These are the sales it saved last time.' : 'Switch it to Online at the top to see sales.'}</p>}
      <p role="status" className="unseen">
        {asking ? 'Checking the stores for sales' : ''}
      </p>
      {news.map(sale)}
    </main>
  );
}
