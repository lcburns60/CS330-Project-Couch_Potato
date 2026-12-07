import { Link, useLocation } from 'react-router-dom';
import LoadMoreButton from '../components/LoadMoreButton';
import {useAuth} from '../context/AuthContext';
import useMediaLists from '../utils/useMediaLists.js';
import './mediaCardsLists.css';

const IMG_BASE_URL = 'https://image.tmdb.org/t/p/w780';
const CARDS_PER_ROW = 5;

function FavoriteButton({mediaType, mediaId, name}) {
    const {user} = useAuth();
    const {bookmarked, disabled, error, message, toggle} = useMediaLists(user?.id, mediaType, mediaId);
    return <>
        <button type="button"
            className={`media-favorite-button${bookmarked ? ' selected' : ''}`}
            aria-label={`${bookmarked ? 'Remove from' : 'Add to'} favorites: ${name}`}
            aria-pressed={bookmarked}
            title={error || (disabled && message) || (bookmarked ? 'Remove from favorites' : 'Add to favorites')}
            disabled={disabled} onClick={() => toggle('favorite')}>
            <svg
                className="media-bookmark-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
            >
                <path d="M5 3 H19 V21 L12 16 L5 21 Z" />
            </svg>
        </button>
        {error && <span className="media-favorite-error" role="alert">{error}</span>}
    </>;
}

function MediaCard({ item }) {
    const location = useLocation();
    const from = location.pathname + location.search + location.hash;
    const isPerson = item.media_type === 'person';
    const isTv = item.media_type === 'tv' || (!item.media_type && !item.title && item.name);
    const name = item.title || item.name || '';
    const image = item.backdrop_path || item.poster_path || item.profile_path;
    const body = <>{image && <img src={`${IMG_BASE_URL}${image}`} alt={name} loading="lazy" />}<span className="card-title">{name}{isPerson ? ' (Person)' : ''}</span></>;
    return <li className="card">
        {isPerson ? <div className="discovery-person-card">{body}</div> : <>
            <Link to={`/${isTv ? 'shows' : 'movies'}/${item.id}`} state={{ discoveryReturn: from }} aria-label={name}>{body}</Link>
            <FavoriteButton mediaType={isTv ? 'tv' : 'movie'} mediaId={item.id} name={name} />
        </>}
    </li>;
}

// Preserve expandable landing sections and the existing showAll mode.
export default function MediaCards({ sections = [], sectionTitle, items = [], showAll = false }) {
    const definitions = sections.length ? sections : [{ title: sectionTitle, items }];
    return <>{definitions.map(section => {
        const list = section.items ?? items;
        const displayCount = section.displayCount ?? (showAll ? list.length : CARDS_PER_ROW);
        const visibleItems = list.slice(0, displayCount);
        const rows = Array.from({length: Math.max(showAll ? 0 : 1, Math.ceil(visibleItems.length / CARDS_PER_ROW))},
            (_, i) => visibleItems.slice(i * CARDS_PER_ROW, (i + 1) * CARDS_PER_ROW));
        const showPlaceholders = section.showPlaceholders ?? !showAll;
        return <section className="row" key={section.title}>
            <h2 className="row__title">{section.title}</h2>
            {rows.map((row, i) => <ul className="card-row" key={i}>
                {row.map(item => <MediaCard key={`${item.media_type ?? (item.title ? 'movie' : 'tv')}:${item.id}`} item={item} />)}
                {showPlaceholders && Array.from({length: Math.max(0, CARDS_PER_ROW - row.length)}, (_, index) => <li className="card" key={`placeholder-${index}`} />)}
            </ul>)}
            {section.onLoadMore && visibleItems.length < list.length && <LoadMoreButton onClick={section.onLoadMore} />}
        </section>;
    })}</>;
}
