import {Link} from "react-router-dom";
import Icon from "../components/Icon";

const IMG_BASE_URL = "https://image.tmdb.org/t/p/w780";

// MediaCards component renders a list of media items in sections, with each section having a title
export default function MediaCards({sections = [], sectionTitle, items = []}) {
    const definitions = sections.length ? sections : [{title: sectionTitle, items}];
    return (
        <>
            {definitions.map((section) => {
                // Determine the items to display for this section, limiting to 5 items.
                const sectionItems = (section.items || items).slice(0, 5);
                
                // Render the section with its title and items.
                return (
                <section className="row" key={section.title}>
                    <h2 className="row__title">{section.title}</h2>
                    <ul className="card-row">
                        {/* Render each media item as a card within the section */}
                        {sectionItems.map((item)  => {
                            // Determine if the item is a TV show or a movie based on its media type or presence of a title.
                            const isTv = item.media_type === "tv" || (!item.title && item.name);
                            const path = `/${isTv ? "shows" : "movies"}/${item.id}`;
                            const name = item.title || item.name || "";
                            const image = item.backdrop_path || item.poster_path;

                            return (
                                // Render the media item as a card within the section.
                                <li className="card" key={item.id}>
                                    <Link to={path} aria-label={name}>
                                        {image && (
                                            <img
                                                src={`${IMG_BASE_URL}${image}`}
                                                alt={name}
                                            />
                                        )}
                                        <span className="card-title">{name}</span>
                                    </Link>
                                    {/* Render the bookmark icon for the media item */}
                                    <Icon
                                        className="icon library-icon"
                                        name="bookmark"
                                        title="Saved"
                                    />
                                </li>
                            );
                        })}
                        
                        {/* Render placeholder cards to maintain a consistent row length of 5 items */}
                        {Array.from(
                            {length: Math.max(0, 5 - sectionItems.length)},
                            (_, index) => (
                                <li className="card" key={`placeholder-${index}`}></li>
                            )
                        )}
                    </ul>
                </section>
                );
            })}
        </>
    );
}