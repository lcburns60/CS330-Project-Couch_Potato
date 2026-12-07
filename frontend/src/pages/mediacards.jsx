import { Link, useLocation } from 'react-router-dom';
import Icon from '../components/Icon';
import LoadMoreButton from "../components/LoadMoreButton";

const IMG_BASE_URL = 'https://image.tmdb.org/t/p/w780';
const CARDS_PER_ROW = 5;

function MediaCard({ item }) {
    const location = useLocation();
    const from = location.pathname + location.search + location.hash;
    const isPerson = item.media_type === 'person';
    const isTv = item.media_type === 'tv' || (!item.media_type && !item.title && item.name);
    const name = item.title || item.name || '';
    const image = item.backdrop_path || item.poster_path || item.profile_path;

    const body = <>
        {image && (
            <img
                src={`${IMG_BASE_URL}${image}`}
                alt={name}
                loading="lazy"
            />
        )}
        <span className="card-title">
            {name}{isPerson ? ' (Person)' : ''}
        </span>
    </>;

    return <li className="card">
        {isPerson ? (
            <div className="discovery-person-card">{body}</div>
        ) : <>
            <Link
                to={`/${isTv ? 'shows' : 'movies'}/${item.id}`}
                state={{ discoveryReturn: from }}
                aria-label={name}
            >
                {body}
            </Link>
            <Icon
                className="icon library-icon"
                name="bookmark"
                title="Saved"
            />
        </>}
    </li>;
}

// Standard landing sections default to five cards.
// Individual sections may specify their own display limit.
// Filtered results can still display all returned items.
export default function MediaCards({
    sections = [],
    sectionTitle,
    items = [],
    showAll = false
}) {
    const definitions = sections.length
        ? sections
        : [{ title: sectionTitle, items }];

    return <>{definitions.map(section => {
        const list = section.items ?? items;

        const displayCount = section.displayCount ??
            (showAll ? list.length : CARDS_PER_ROW);

        const visibleItems = list.slice(0, displayCount);

        const rows = Array.from(
            {
                length: Math.max(
                    showAll ? 0 : 1,
                    Math.ceil(visibleItems.length / CARDS_PER_ROW)
                )
            },
            (_, i) => visibleItems.slice(
                i * CARDS_PER_ROW,
                (i + 1) * CARDS_PER_ROW
            )
        );

        const showPlaceholders =
            section.showPlaceholders ?? !showAll;

        return <section className="row" key={section.title}>
            <h2 className="row__title">{section.title}</h2>

            {rows.map((row, i) => (
                <ul className="card-row" key={i}>
                    {row.map(item => (
                        <MediaCard
                            key={`${item.media_type ?? (item.title ? 'movie' : 'tv')}:${item.id}`}
                            item={item}
                        />
                    ))}

                    {showPlaceholders && Array.from(
                        {
                            length: Math.max(
                                0,
                                CARDS_PER_ROW - row.length
                            )
                        },
                        (_, index) => (
                            <li
                                className="card"
                                key={`placeholder-${index}`}
                            />
                        )
                    )}
                </ul>
            ))}

            {section.onLoadMore &&
                visibleItems.length < list.length && (
                    <LoadMoreButton onClick={section.onLoadMore} />
                )
            }
        </section>;
    })}</>;
}