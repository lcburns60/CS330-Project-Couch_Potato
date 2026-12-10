/**
 * Icon.jsx
 *
 * Provides a centralized collection of reusable SVG icons for the
 * application's navigation, search controls, and user interactions.
 *
 * IconSprite defines the SVG symbols, allowing individual Icon
 * components to reference them without duplicating their definitions.
 *
 * Icons inherit the surrounding text color through currentColor and
 * support optional titles for accessibility.
 *
 * Public components:
 *   IconSprite - Defines the reusable SVG symbols.
 *   Icon       - Renders an individual icon by name.
 */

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
            <path
                d="M8 5.5h8v13l-4-3.4-4 3.4z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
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
        </g>
    ),
    reviews: (
        <path
            d="M12 2.5L14.9 8.4L21.5 9.4L16.75 14L17.85 20.6L12 17.5L6.15 20.6L7.25 14L2.5 9.4L9.1 8.4Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
        />
    ),
    trash: (
        <>
            <polyline points="3 6 5 6 21 6" fill="none" stroke="currentColor"></polyline>
            <path
                d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
                fill="none"
                stroke="currentColor"
            ></path>
            <line x1="10" y1="11" x2="10" y2="17" fill="none" stroke="currentColor"></line>
            <line x1="14" y1="11" x2="14" y2="17" fill="none" stroke="currentColor"></line>
        </>
    )
};

/**
 * Defines the shared SVG symbols used by individual Icon components.
 *
 * Each symbol is assigned a unique ID derived from its name and uses
 * a standardized 24-by-24 viewBox.
 *
 * Accepts no parameters.
 *
 * @returns {JSX.Element} An SVG containing the icon symbol definitions.
 */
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


/**
 * Renders an individual SVG icon from the shared icon sprite.
 *
 * @param {Object} props 
 * @param {string} props.name 
 * @param {string} [props.title] - Accessible description of the icon.
 * @param {string} [props.className="icon"] - CSS classes applied to the SVG.
 * @returns {JSX.Element} The requested SVG icon.
 */
export default function Icon({name, title, className = "icon"}) {
    return (
        <svg
            className={className}
            aria-hidden={!title}
            role={title ? "img" : undefined}
            width="2rem"
            height="2rem"
            fill="currentColor"
        >
            <use href={`#icon-${name}`} />
            {title && <title>{title}</title>}
        </svg>
    );
}
