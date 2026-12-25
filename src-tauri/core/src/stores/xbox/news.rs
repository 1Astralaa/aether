use super::shop::{FEED, PAGE, Products, find_products, pc_sale, xbox_offer};
use crate::news::feed::{AskPage, MOST_GAMES, Reduced, Sale, SaleFeed, end_date, first_few, reduced};
use crate::shared::StoreId;
use crate::shop::feed::Ask;
use crate::{Error, Result};

/// Each page is two requests, so this keeps the number small.
const MOST_PAGES: u32 = 3;

/// The same catalogue as the Store. It can't be asked for reduced games, so this looks through the most popular ones.
pub const NEWS: SaleFeed =
    SaleFeed { id: StoreId::Xbox, page: "https://www.xbox.com/en-GB/promotions/sales/sales-and-specials", page_hosts: FEED.page_hosts, picture_hosts: FEED.picture_hosts, get };

fn get(ask: Ask, _ask_page: AskPage) -> Result<Sale> {
    let mut games: Vec<Reduced> = Vec::new();
    for page in 0..MOST_PAGES {
        let Products { products, more } = find_products(ask, &format!("$skip={}", page * PAGE))?;
        if products.is_empty() && page == 0 {
            return Err(Error::Other("Nothing Aether could read."));
        }
        let new = products.iter().map(|product| {
            let sale = pc_sale(product)?;
            reduced(xbox_offer(product), sale.was, end_date(&sale.ends))
        });
        games = first_few(games.into_iter().map(Some).chain(new));
        if !more || games.len() >= MOST_GAMES {
            break;
        }
    }
    Ok(Sale { name: None, banner: None, count: None, games })
}
