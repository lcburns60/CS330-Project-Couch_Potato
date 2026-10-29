export default function MediaCards({sections = [], sectionTitle, items = []}) {
    const definitions = sections.length ? sections : [{title: sectionTitle}];
    return (
        <>
            {definitions.map((section) => (
                <section className="row" key={section.title}>
                    <h2 className="row__title">{section.title}</h2>
                    <ul className="card-row">
                        {(section.items || items).slice(0, 5).map((item, index) => (
                            <li className="card" key={item.id || index}>
                                {item.image && <img src={item.image} alt={item.title || ""} />}
                            </li>
                        ))}
                        {Array.from(
                            {length: Math.max(0, 5 - (section.items || items).length)},
                            (_, index) => (
                                <li className="card" key={`placeholder-${index}`} />
                            )
                        )}
                    </ul>
                </section>
            ))}
        </>
    );
}
