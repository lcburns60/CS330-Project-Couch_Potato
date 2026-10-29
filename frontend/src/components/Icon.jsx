const symbols = {
    home: <path d="M12 2 1 12h3v10h6v-6h4v6h6V12h3z" />,
    person: (
        <>
            <circle cx="12" cy="7" r="5" />
            <path d="M2 23c0-6 4.5-9 10-9s10 3 10 9z" />
        </>
    ),
    bookmark: (
        <>
            <circle cx="12" cy="12" r="12" />
            <path
                d="M8 5.5h8v13l-4-3.4-4 3.4z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
            />
        </>
    ),
    search: (
        <>
            <circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" strokeWidth="2.4" />
            <path
                d="M15 15l7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
            />
        </>
    ),
    sliders: (
        <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M2 5h20M2 12h20M2 19h20" />
            <circle cx="7" cy="5" r="2.2" fill="#fff" />
            <circle cx="17" cy="12" r="2.2" fill="#fff" />
            <circle cx="10" cy="19" r="2.2" fill="#fff" />
        </g>
    )
};

export function IconSprite() {
    return (
        <svg aria-hidden="true" className="icon-sprite">
            <defs>
                {Object.entries(symbols).map(([name, content]) => (
                    <symbol key={name} id={`icon-${name}`} viewBox="0 0 24 24">
                        {content}
                    </symbol>
                ))}
            </defs>
        </svg>
    );
}

export default function Icon({name, title, className = "icon"}) {
    return (
        <svg className={className} aria-hidden={!title} role={title ? "img" : undefined}>
            <use href={`#icon-${name}`} />
            {title && <title>{title}</title>}
        </svg>
    );
}
