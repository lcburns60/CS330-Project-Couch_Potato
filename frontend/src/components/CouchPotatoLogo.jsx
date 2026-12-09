/*
 * A simple SVG logo for the Couch Potato application.
 * @param {Object} props React props.
 */    

export default function CouchPotatoLogo({className}) {
    return (
        <svg
            className={className}
            viewBox="0 0 140 110"
            fill="none"
            stroke="#000"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            role="img"
            aria-label="Couch Potato"
        >
            {/* Television */}
            <rect x="30" y="6" width="104" height="66" rx="5" />
            <line x1="62" y1="86" x2="102" y2="86" />
            <line x1="82" y1="72" x2="82" y2="86" />

            {/* Remote control */}
            <rect x="4" y="32" width="26" height="72" rx="3" fill="#fff" />

            <circle cx="11" cy="40" r="1.5" fill="#000" />
            <circle cx="23" cy="40" r="1.5" fill="#000" />

            <line x1="17" y1="49" x2="17" y2="59" />
            <line x1="12" y1="54" x2="22" y2="54" />

            {/* Remote buttons */}
            <g fill="#000" stroke="none">
                {[68, 76, 84, 92].map((y) =>
                    [10, 17, 24].map((x) => (
                        <circle
                            key={`${x}-${y}`}
                            cx={x}
                            cy={y}
                            r="1.6"
                        />
                    ))
                )}
            </g>
        </svg>
    );
}