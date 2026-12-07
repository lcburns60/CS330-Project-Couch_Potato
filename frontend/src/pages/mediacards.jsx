import { Link, useLocation } from 'react-router-dom';
import Icon from '../components/Icon';

const IMG_BASE_URL = 'https://image.tmdb.org/t/p/w780';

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
            <Icon className="icon library-icon" name="bookmark" title="Saved" />
        </>}
    </li>;
}

// Existing landing rows remain limited to five with placeholders. Filtered
// results can render every returned item in successive rows of five.
export default function MediaCards({ sections = [], sectionTitle, items = [], showAll = false }) {
    const definitions = sections.length ? sections : [{ title: sectionTitle, items }];
    return <>{definitions.map(section => {
        const list = section.items ?? items;
        const rows = showAll ? Array.from({ length: Math.ceil(list.length / 5) }, (_, i) => list.slice(i * 5, i * 5 + 5)) : [list.slice(0, 5)];
        return <section className="row" key={section.title}>
            <h2 className="row__title">{section.title}</h2>
            {rows.map((row, i) => <ul className="card-row" key={i}>
                {row.map(item => <MediaCard key={`${item.media_type ?? (item.title ? 'movie' : 'tv')}:${item.id}`} item={item} />)}
                {!showAll && Array.from({ length: Math.max(0, 5 - row.length) }, (_, index) => <li className="card" key={`placeholder-${index}`} />)}
            </ul>)}
        </section>;
    })}</>;
}
